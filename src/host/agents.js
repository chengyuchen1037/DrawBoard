// Which agent is asking, and per-agent registrations, for the `subagents` option. Like the rest
// of the host half this imports nothing from @deepseek-ai/*: agents are read through the small
// shape DSH documents for them (`agent.session.header`, `agent.ctx`, `agent.id`).
//
// The option is cost and noise control, not a security boundary: every question this file cannot
// answer is answered in the way that leaves the tool and the skill where they are.

/**
 * Is `agent` a subagent, that is a child that `subagent`, `subagent_fork` or a team activation
 * started? DSH marks those sessions `header.origin === 'subagent'` (measured in a real host: the
 * main session as `parentSession`, `delegationDepth` 1). Only the origin decides. A conversation
 * the user forks has neither an origin nor a `parentSession` (`delegationDepth` 0, `isSeeded`
 * true), so it is a main agent and keeps the tool and the skill; so would a header that had a
 * `parentSession` but no origin. Never throws: whatever cannot be read is "not a subagent".
 * @param {any} agent
 * @returns {boolean}
 */
export function isSubagent(agent) {
  try {
    return agent?.session?.header?.origin === 'subagent'
  } catch {
    return false
  }
}

/**
 * Tool activation condition for `ctx.tools.register(tool, { when })`: the main agent only. DSH
 * fails the whole step when `when` rejects, so this answers synchronously, never throws, and
 * answers `true` when it cannot tell.
 * @param {{ agent?: any } | undefined} context
 * @returns {boolean}
 */
export function rootAgentOnly(context) {
  try {
    return !isSubagent(context?.agent)
  } catch {
    return true
  }
}

const noop = () => {}

const messageOf = (error) => (error instanceof Error ? error.message : String(error))

/** An agent's identity for bookkeeping: its id when it has one, else the object itself. */
function keyOf(agent) {
  try {
    return agent.id ?? agent
  } catch {
    return agent
  }
}

/**
 * Run `install(agent)` for every subagent that exists now and for every one created later, keep
 * what it returned, and undo it when that agent is disposed or the scope calling this unloads.
 *
 * An agent's own context (`agent.ctx`) is a second owner of what is registered on it: unloading
 * the plugin does not undo that by itself, so every disposer is also held here and released with
 * the scope. Nothing in here throws: a failing agent is logged and skipped, and an
 * `agent/created` listener that threw would fail that agent's creation in DSH.
 *
 * @param {any} scope  plugin scope that has `agents`, `on` and `effect`
 * @param {(agent: any) => (() => unknown) | void} install  registers on the agent; returns the disposer
 * @param {(level: 'warn' | 'info', message: string) => void} log
 * @param {string} label  what `install` does, for the log
 */
export function forEachSubagent(scope, install, log, label) {
  /** @type {Map<unknown, () => unknown>} what to undo, by agent */
  const installed = new Map()
  // Set the moment this scope starts to unload, and never cleared. Cordis builds the callback list of
  // a serial dispatch before it runs the first listener and keeps it, so an `agent/created` dispatch
  // that began earlier still calls our listener after the scope is gone, removed or not. Without
  // this flag that stale call would register on an agent that nobody releases any more.
  let closed = false

  const release = async (dispose) => {
    try {
      await dispose()
    } catch (error) {
      log('warn', `${label}: releasing failed: ${messageOf(error)}`)
    }
  }

  const attach = (agent) => {
    if (closed) return
    try {
      if (!isSubagent(agent)) return
      const key = keyOf(agent)
      if (installed.has(key)) return
      const dispose = install(agent)
      installed.set(key, typeof dispose === 'function' ? dispose : noop)
    } catch (error) {
      log('warn', `${label}: ${messageOf(error)}`)
    }
  }

  const detach = (agent) => {
    try {
      const key = keyOf(agent)
      const dispose = installed.get(key)
      if (dispose === undefined) return
      installed.delete(key)
      void release(dispose) // release() never rejects
    } catch (error) {
      log('warn', `${label}: ${messageOf(error)}`)
    }
  }

  // Cordis starts a scope's disposers together and waits for all of them, so none of them can count
  // on another having run: the listeners below may still be installed while this runs, which is
  // why `closed` is what stops attaching. The promise resolves only after every release has
  // finished, because a reload applies the new configuration after that and the registry keeps the
  // first of two same-name entries.
  scope.effect(
    () => async () => {
      closed = true
      const pending = [...installed.values()]
      installed.clear()
      await Promise.all(pending.map(release))
    },
    'drawboard: sub-agent registrations',
  )
  scope.on('agent/created', (payload) => {
    attach(payload?.agent)
  })
  scope.on('agent/disposed', (payload) => {
    detach(payload?.agent)
  })
  // Listeners first, then the agents that are already there; an agent seen twice is handled once.
  try {
    for (const agent of scope.agents.list()) attach(agent)
  } catch (error) {
    log('warn', `${label}: listing the agents failed: ${messageOf(error)}`)
  }
}
