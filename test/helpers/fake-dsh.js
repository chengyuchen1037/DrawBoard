// A small fake of the parts of a DSH host that the `subagents` option touches: the plugin context
// (tools, skills, agents, events, effects) and agents that carry a scoped context of their own.
//
// It keeps the semantics the option relies on, as the DSH source and declarations describe them
// (it cannot prove them: a real host has to):
//  - registrations are effects; disposing their owner runs the disposers once, and a repeated call
//    of an effect disposer does nothing; an effect on a disposed owner throws;
//  - an agent's context does NOT inherit the plugin's injections (AgentLoop injects no `skills`),
//    so reading `agent.ctx.skills` throws "cannot get property "skills" without inject"; only
//    `agent.ctx.get('skills')` reaches the registry, and it returns the registry traced by that
//    context, so a registration through it lands in that agent's own layer;
//  - the registry has one global layer and one layer per agent; the nearest layer wins a duplicate
//    name outright; a second runtime skill of one name in one layer is ignored (first wins) and
//    gets a no-op disposer;
//  - `agent/created` is a serial dispatch: the listener list is collected before the first listener
//    runs and kept, listeners run in order and are awaited, and a listener that throws fails the
//    creation (here: the rejection of `host.create()`).

const INACTIVE_EFFECT = 'cannot create effect on inactive context'
const noInject = (name) => `cannot get property "${name}" without inject`

/** Owns effects. Disposing runs the disposers in reverse order, each at most once. */
export class FakeOwner {
  disposed = false
  /** Errors thrown by disposers (cordis logs them and goes on). */
  errors = []
  #entries = []

  effect = (execute, label = '') => {
    if (this.disposed) throw new Error(INACTIVE_EFFECT)
    const result = execute()
    const entry = { label, release: typeof result === 'function' ? result : () => {}, done: false }
    this.#entries.push(entry)
    return async () => {
      if (entry.done) return
      entry.done = true
      await entry.release()
    }
  }

  /** Labels of the effects that are still live. */
  get labels() {
    return this.#entries.filter((entry) => !entry.done).map((entry) => entry.label)
  }

  async dispose() {
    if (this.disposed) return
    this.disposed = true
    for (const entry of [...this.#entries].reverse()) {
      if (entry.done) continue
      entry.done = true
      try {
        await entry.release()
      } catch (error) {
        this.errors.push(error)
      }
    }
  }
}

const remove = (list, item) => {
  const at = list.indexOf(item)
  if (at >= 0) list.splice(at, 1)
}

/** A promise settled from outside, to hold a listener or a release open. */
export function deferred() {
  let resolve
  const promise = new Promise((done) => {
    resolve = done
  })
  return { promise, resolve }
}

/** Let pending promise callbacks and timers run. */
export const settle = () => new Promise((done) => setTimeout(done, 0))

/**
 * The skill registry. A registration lands in the layer of the context that called it: the global
 * layer for the plugin's own (unscoped) context, the agent's layer for an agent's context.
 */
class FakeSkillRegistry {
  global = []

  /** The registry as seen from `caller` (cordis traces a service per calling context). */
  traced(caller) {
    const registry = this
    return {
      register(skill) {
        if (caller.attempts) caller.attempts.register += 1
        if (caller.registerThrows) {
          throw new Error(
            caller.registerThrows === true ? 'register failed' : caller.registerThrows,
          )
        }
        const layer = caller.layer ?? registry.global
        return caller.owner.effect(() => {
          if (layer.some((entry) => entry.name === skill.name)) {
            if (caller.attempts) caller.attempts.duplicates += 1
            return () => {}
          }
          layer.push(skill)
          return async () => {
            if (caller.releaseGate) await caller.releaseGate
            if (caller.releaseThrows) throw new Error('release failed')
            remove(layer, skill)
          }
        }, `skills.register(${skill.name})`)
      },
    }
  }
}

let counter = 0

/**
 * A fake agent. `origin: 'subagent'` makes it a subagent; `header` adds or overrides header fields.
 * `layer` lists the skills registered through its own context; `attempts` counts calls.
 * Failure switches: `registerThrows` (true or a message), `effectThrows`, `releaseThrows`,
 * `releaseGate` (a promise the release waits for), `getThrows` (`ctx.get` throws), `getReturns`
 * (what `ctx.get('skills')` returns instead of the registry), `noSkills` (no registry:
 * `ctx.get('skills')` is undefined), `noCtx` (no context at all), `session` (replaces the session).
 * @param {{ id?: string, origin?: string, header?: object, registerThrows?: boolean | string,
 *   effectThrows?: boolean, releaseThrows?: boolean, releaseGate?: Promise<void>,
 *   getThrows?: boolean, getReturns?: any, noCtx?: boolean, noSkills?: boolean,
 *   session?: any }} [options]
 */
export function fakeAgent({
  id = `agent-${(counter += 1)}`,
  origin,
  header = {},
  registerThrows = false,
  effectThrows = false,
  releaseThrows = false,
  releaseGate,
  getThrows = false,
  getReturns,
  noCtx = false,
  noSkills = false,
  session,
} = {}) {
  const owner = new FakeOwner()
  const layer = []
  const attempts = { register: 0, effect: 0, duplicates: 0 }
  const caller = { owner, layer, attempts, registerThrows, releaseThrows, releaseGate }
  let registry
  const ctx = {
    effect: (execute, label) => {
      attempts.effect += 1
      if (effectThrows) throw new Error('effect failed')
      return owner.effect(execute, label)
    },
    /** Reads a service without the inject requirement, traced by this context. */
    get: (name) => {
      if (getThrows) throw new Error('get failed')
      if (name !== 'skills' || noSkills || registry === undefined) return undefined
      return getReturns !== undefined ? getReturns : registry.traced(caller)
    },
  }
  // A real agent context has no `skills` property: AgentLoop does not inject the skill registry.
  Object.defineProperty(ctx, 'skills', {
    get() {
      throw new Error(noInject('skills'))
    },
  })
  return {
    id,
    session: session ?? {
      id,
      header: {
        version: 1,
        id,
        createdAt: 0,
        isSeeded: false,
        ...(origin ? { origin } : {}),
        ...header,
      },
    },
    ...(noCtx ? {} : { ctx }),
    // test handles
    owner,
    layer,
    attempts,
    /** Called by the host that adopts the agent: the registry its context can reach. */
    adopt(skills) {
      registry = skills
    },
  }
}

/** What the model's skill catalog lists for `agent`: the nearest layer wins a duplicate name. */
export function modelCatalog(host, agent) {
  const byName = new Map(host.globalSkills.map((skill) => [skill.name, skill]))
  for (const skill of agent.layer) byName.set(skill.name, skill)
  return [...byName.values()]
    .filter((skill) => skill.invocation?.modelInvocable !== false)
    .map((skill) => skill.name)
}

/**
 * A fake plugin context plus the host around it.
 * @param {{ skills?: boolean, agents?: boolean, webServer?: boolean, existing?: any[],
 *   listThrows?: boolean }} [options]
 */
export function fakeHost({
  skills = true,
  agents = true,
  webServer = true,
  existing = [],
  listThrows = false,
} = {}) {
  const root = new FakeOwner()
  const live = [...existing]
  const toolCalls = []
  const registry = skills ? new FakeSkillRegistry() : undefined
  const globalSkills = registry ? registry.global : []
  const listeners = []
  const injected = []
  const routes = []
  const logs = { info: [], warn: [] }
  for (const agent of live) agent.adopt?.(registry)

  const agentService = {
    list() {
      if (listThrows) throw new Error('list failed')
      return [...live]
    },
    get: (id) => live.find((agent) => agent.id === id),
  }

  const services = (owner) => ({
    ...(registry ? { skills: registry.traced({ owner }) } : {}),
    ...(agents ? { agents: agentService } : {}),
    ...(webServer
      ? {
          webServer: {
            register: (route) => {
              routes.push(route)
              return () => remove(routes, route)
            },
          },
        }
      : {}),
  })

  const on = (owner) => (event, handler) =>
    owner.effect(() => {
      const entry = { event, handler }
      listeners.push(entry)
      return () => remove(listeners, entry)
    }, `ctx.on(${event})`)

  const ctx = {
    logger: () => ({
      info: (message) => logs.info.push(message),
      warn: (message) => logs.warn.push(message),
    }),
    tools: {
      register: (...args) => {
        toolCalls.push({ args })
        return () => {}
      },
    },
    effect: root.effect,
    on: on(root),
    inject(deps, callback) {
      injected.push([...deps])
      const available = deps.every((dep) =>
        dep === 'skills'
          ? skills
          : dep === 'agents'
            ? agents
            : dep === 'webServer'
              ? webServer
              : true,
      )
      if (!available) return async () => {}
      const owner = new FakeOwner()
      const scope = { ...services(owner), effect: owner.effect, on: on(owner) }
      const stop = root.effect(() => () => owner.dispose(), `inject(${deps.join(',')})`)
      callback(scope)
      return stop
    },
  }

  /**
   * A serial dispatch, as cordis runs it: the callbacks are collected before the first one runs
   * and kept, so a callback whose listener is removed meanwhile is still called; each is awaited
   * in order, and one that throws rejects.
   */
  async function emit(event, payload) {
    const callbacks = listeners
      .filter((entry) => entry.event === event)
      .map((entry) => entry.handler)
    for (const callback of callbacks) await callback(payload)
  }

  return {
    ctx,
    toolCalls,
    globalSkills,
    listeners,
    injected,
    routes,
    logs,
    root,
    /** Agents that exist (the registry's `list()`). */
    live,
    emit,
    /** Give an agent the registry its context can reach (for agents added to `live` by hand). */
    adopt(agent) {
      agent.adopt?.(registry)
    },
    /** A new agent enters the registry and `agent/created` is announced. */
    async create(agent, source = 'startup') {
      agent.adopt?.(registry)
      live.push(agent)
      await emit('agent/created', { agent, source })
      return agent
    },
    /** An agent leaves: its own context unwinds first, then `agent/disposed` is emitted. */
    async dispose(agent) {
      await agent.owner.dispose()
      remove(live, agent)
      await emit('agent/disposed', { agent })
    },
    /** Unload the plugin: everything it registered through `ctx` is released. */
    async unload() {
      await root.dispose()
    },
  }
}
