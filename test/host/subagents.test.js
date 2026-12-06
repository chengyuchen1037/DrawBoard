// The `subagents` option, end to end through apply(): with `subagents: false` the draw_board tool
// and the drawboard skill are hidden from subagents (main agent unchanged); the default registers
// exactly as before. The DSH side is a fake (test/helpers/fake-dsh.js): what it cannot prove, a
// real host has to.
import { describe, expect, it } from 'vitest'
import { apply } from '../../index.js'
import { SKILL_NAME } from '../../src/host/skill.js'
import { deferred, fakeAgent, fakeHost, modelCatalog, settle } from '../helpers/fake-dsh.js'

const SUB = { origin: 'subagent' }
const OFF = { subagents: false }
const signal = new AbortController().signal
const stepFor = (agent) => ({ agent, modelSelection: {}, signal })

/**
 * Reconfigure the plugin the way cordis does: unload the old scope, awaiting every disposer, and
 * only then apply the new configuration (cordis/lib/index.js `update()` -> `restart()` ->
 * `_unload()` -> `_reload()`).
 */
async function reload(oldHost, existing, config) {
  await oldHost.unload()
  const next = fakeHost({ existing })
  apply(next.ctx, config)
  return next
}

describe('subagents: true (the default) registers exactly as before', () => {
  it.each([
    ['no config', undefined],
    ['an empty config', {}],
    ['true', { subagents: true }],
    ['"true"', { subagents: 'true' }],
    ['an unrecognised value ("off")', { subagents: 'off' }],
    ['skill switched off', { skill: false }],
  ])('registers the tool with no options (%s)', (_label, config) => {
    const host = fakeHost()
    apply(host.ctx, config)
    expect(host.toolCalls).toHaveLength(1)
    expect(host.toolCalls[0].args).toHaveLength(1) // the tool and nothing else: no `when`
    expect(host.toolCalls[0].args[0].name).toBe('draw_board')
  })

  it('attaches no listener and does not ask for the agent service', async () => {
    const sub = fakeAgent(SUB)
    const host = fakeHost({ existing: [sub] })
    apply(host.ctx, {})
    expect(host.listeners).toEqual([])
    expect(host.injected.flat()).not.toContain('agents')
    await host.create(fakeAgent(SUB))
    expect(host.listeners).toEqual([])
    expect(sub.layer).toEqual([])
    expect(sub.attempts).toEqual({ register: 0, effect: 0, duplicates: 0 })
  })

  it('leaves the skill visible to every agent, subagents included', async () => {
    const sub = fakeAgent(SUB)
    const root = fakeAgent()
    const host = fakeHost({ existing: [sub, root] })
    apply(host.ctx, {})
    const later = await host.create(fakeAgent(SUB))
    for (const agent of [sub, root, later]) expect(modelCatalog(host, agent)).toEqual([SKILL_NAME])
  })
})

describe('subagents: false hides the tool from subagents', () => {
  it('registers the same tool with a `when` condition and nothing else', () => {
    const on = fakeHost()
    apply(on.ctx, {})
    const off = fakeHost()
    apply(off.ctx, OFF)
    expect(off.toolCalls).toHaveLength(1)
    expect(off.toolCalls[0].args).toHaveLength(2)
    const [tool, options] = off.toolCalls[0].args
    expect(Object.keys(options)).toEqual(['when'])
    expect(typeof options.when).toBe('function')
    expect(tool.name).toBe('draw_board')
    expect(Object.keys(tool)).toEqual(Object.keys(on.toolCalls[0].args[0]))
  })

  it('reads the string "false" too', () => {
    const host = fakeHost()
    apply(host.ctx, { subagents: 'false' })
    expect(host.toolCalls[0].args).toHaveLength(2)
  })

  it('the condition is true for the main agent and false for a subagent', () => {
    const host = fakeHost()
    apply(host.ctx, OFF)
    const { when } = host.toolCalls[0].args[1]
    expect(when(stepFor(fakeAgent()))).toBe(true)
    expect(when(stepFor(fakeAgent(SUB)))).toBe(false)
    // a conversation the user forks has neither an origin nor a parentSession (isSeeded is true,
    // delegationDepth 0): a main agent, so it keeps the tool
    expect(when(stepFor(fakeAgent({ header: { isSeeded: true, delegationDepth: 0 } })))).toBe(true)
    // defensive: a parentSession next to no origin would not make a subagent either
    expect(when(stepFor(fakeAgent({ header: { parentSession: 'p', isSeeded: true } })))).toBe(true)
  })

  it('the condition answers true, and never throws, when it cannot tell', () => {
    const host = fakeHost()
    apply(host.ctx, OFF)
    const { when } = host.toolCalls[0].args[1]
    const broken = {
      id: 'x',
      get session() {
        throw new Error('session unreadable')
      },
    }
    const brokenStep = {
      get agent() {
        throw new Error('agent unreadable')
      },
    }
    expect(when(stepFor(broken))).toBe(true)
    expect(when(brokenStep)).toBe(true)
    expect(when(undefined)).toBe(true)
    expect(when({})).toBe(true)
  })
})

describe('subagents: false hides the skill from subagents', () => {
  it('keeps the global registration exactly as it is with the default', () => {
    const on = fakeHost()
    apply(on.ctx, {})
    const off = fakeHost()
    apply(off.ctx, OFF)
    expect(off.globalSkills).toHaveLength(1)
    expect(off.globalSkills).toEqual(on.globalSkills)
    expect(off.globalSkills[0]).toMatchObject({
      name: SKILL_NAME,
      invocation: { modelInvocable: true, userInvocable: true },
    })
  })

  it('gives every existing subagent a hidden skill of the same name, and the main agent none', () => {
    const root = fakeAgent()
    const a = fakeAgent(SUB)
    const b = fakeAgent(SUB)
    const host = fakeHost({ existing: [root, a, b] })
    apply(host.ctx, OFF)
    for (const agent of [a, b]) {
      expect(agent.layer).toHaveLength(1)
      const [override] = agent.layer
      expect(override.name).toBe(SKILL_NAME)
      expect(override.invocation).toEqual({ modelInvocable: false, userInvocable: false })
      expect(override.description.length).toBeGreaterThan(0)
      expect(override.content.length).toBeGreaterThan(0) // the registry rejects an empty body
      expect(override.source).toBe('plugin')
    }
    expect(root.layer).toEqual([])
    expect(root.attempts).toEqual({ register: 0, effect: 0, duplicates: 0 })
  })

  it('the model catalog still lists the skill for the main agent and not for subagents', () => {
    const root = fakeAgent()
    const sub = fakeAgent(SUB)
    const host = fakeHost({ existing: [root, sub] })
    apply(host.ctx, OFF)
    expect(modelCatalog(host, root)).toEqual([SKILL_NAME])
    expect(modelCatalog(host, sub)).toEqual([])
  })

  it('also hides it from a subagent created later, and not from a main agent created later', async () => {
    const host = fakeHost()
    apply(host.ctx, OFF)
    const later = await host.create(fakeAgent(SUB))
    const laterRoot = await host.create(fakeAgent())
    // a conversation the user forks: no origin, no parentSession, delegationDepth 0
    const fork = await host.create(fakeAgent({ header: { isSeeded: true, delegationDepth: 0 } }))
    expect(later.layer).toHaveLength(1)
    expect(modelCatalog(host, later)).toEqual([])
    for (const agent of [laterRoot, fork]) {
      expect(agent.layer).toEqual([])
      expect(modelCatalog(host, agent)).toEqual([SKILL_NAME])
    }
  })

  it.each(['startup', 'resume', 'clear', 'compaction'])(
    'handles a subagent announced with source "%s"',
    async (source) => {
      const host = fakeHost()
      apply(host.ctx, OFF)
      const agent = fakeAgent(SUB)
      host.adopt(agent)
      host.live.push(agent)
      await host.emit('agent/created', { agent, source })
      expect(agent.layer).toHaveLength(1)
    },
  )

  it('overrides an agent once, even when it is both listed and announced', async () => {
    const sub = fakeAgent(SUB)
    const host = fakeHost({ existing: [sub] })
    apply(host.ctx, OFF)
    await host.emit('agent/created', { agent: sub, source: 'startup' })
    await host.emit('agent/created', { agent: sub, source: 'resume' })
    expect(sub.layer).toHaveLength(1)
    expect(sub.attempts).toEqual({ register: 1, effect: 1, duplicates: 0 })
  })

  it('recognises an agent by its id when the announced object is another handle', async () => {
    const sub = fakeAgent(SUB)
    const host = fakeHost({ existing: [sub] })
    apply(host.ctx, OFF)
    await host.emit('agent/created', { agent: { ...sub }, source: 'startup' })
    expect(sub.attempts.register).toBe(1)
  })

  it('does nothing with skill: false (no override, no global skill, no listener)', async () => {
    const sub = fakeAgent(SUB)
    const host = fakeHost({ existing: [sub] })
    apply(host.ctx, { skill: false, subagents: false })
    await host.create(fakeAgent(SUB))
    expect(host.globalSkills).toEqual([])
    expect(host.listeners).toEqual([])
    expect(host.injected.flat()).not.toContain('agents')
    expect(sub.layer).toEqual([])
    expect(sub.attempts).toEqual({ register: 0, effect: 0, duplicates: 0 })
    // the tool is still kept from subagents
    expect(host.toolCalls[0].args).toHaveLength(2)
  })
})

describe('the overrides are released', () => {
  it('when the agent is disposed, and the plugin goes on for the others', async () => {
    const host = fakeHost()
    apply(host.ctx, OFF)
    const first = await host.create(fakeAgent(SUB))
    const second = await host.create(fakeAgent(SUB))
    expect(first.layer).toHaveLength(1)
    await host.dispose(first)
    expect(first.layer).toEqual([])
    expect(second.layer).toHaveLength(1)
    const third = await host.create(fakeAgent(SUB))
    expect(third.layer).toHaveLength(1)
  })

  it('when the plugin scope unloads, for existing and later agents alike', async () => {
    const existing = fakeAgent(SUB)
    const host = fakeHost({ existing: [existing] })
    apply(host.ctx, OFF)
    const later = await host.create(fakeAgent(SUB))
    expect(existing.layer).toHaveLength(1)
    expect(later.layer).toHaveLength(1)
    await host.unload()
    expect(existing.layer).toEqual([])
    expect(later.layer).toEqual([])
    expect(host.listeners).toEqual([])
    expect(host.globalSkills).toEqual([])
    expect(host.root.errors).toEqual([])
  })

  it('and releasing twice is harmless: agent disposed, then plugin unloaded', async () => {
    const host = fakeHost()
    apply(host.ctx, OFF)
    const a = await host.create(fakeAgent(SUB))
    const b = await host.create(fakeAgent(SUB))
    await host.dispose(a)
    await expect(host.unload()).resolves.toBeUndefined()
    expect(a.layer).toEqual([])
    expect(b.layer).toEqual([])
    expect(host.root.errors).toEqual([])
    expect(host.logs.warn).toEqual([])
  })

  it('and releasing twice is harmless: plugin unloaded, then the agent disposed', async () => {
    const host = fakeHost()
    apply(host.ctx, OFF)
    const a = await host.create(fakeAgent(SUB))
    await host.unload()
    await expect(host.dispose(a)).resolves.toBeUndefined()
    expect(a.layer).toEqual([])
    expect(host.logs.warn).toEqual([])
  })

  it('and an agent that appears after the unload is left alone', async () => {
    const host = fakeHost()
    apply(host.ctx, OFF)
    await host.unload()
    const late = await host.create(fakeAgent(SUB))
    expect(late.layer).toEqual([])
    expect(late.attempts.register).toBe(0)
  })

  it('a hot reload leaves exactly one override per subagent, and none when switched back', async () => {
    const sub = fakeAgent(SUB)
    const first = fakeHost({ existing: [sub] })
    apply(first.ctx, OFF)
    expect(sub.layer).toHaveLength(1)
    const second = await reload(first, [sub], OFF)
    expect(sub.layer).toHaveLength(1)
    expect(sub.attempts.duplicates).toBe(0)
    const third = await reload(second, [sub], { subagents: true })
    expect(sub.layer).toEqual([])
    expect(modelCatalog(third, sub)).toEqual([SKILL_NAME])
    const fourth = await reload(third, [sub], OFF)
    expect(sub.layer).toHaveLength(1)
    expect(modelCatalog(fourth, sub)).toEqual([])
  })

  it('a hot reload waits for a slow release: the new generation registers only after the old entry is gone', async () => {
    // The registry keeps the first of two same-name entries in a layer and hands the second a
    // no-op disposer. A new generation that registered while the old entry was still being
    // released would therefore lose its entry when the old release finished. Cordis does not
    // overlap them (update() -> restart() -> _unload() awaits every disposer, then _reload()
    // applies again), which only helps if our teardown resolves after the release has finished.
    const gate = deferred()
    const sub = fakeAgent({ ...SUB, releaseGate: gate.promise })
    const first = fakeHost({ existing: [sub] })
    apply(first.ctx, OFF)
    expect(sub.layer).toHaveLength(1)
    let second
    const reloading = reload(first, [sub], OFF).then((host) => {
      second = host
    })
    await settle()
    expect(second).toBeUndefined() // still waiting for the old release
    expect(sub.layer).toHaveLength(1) // the old entry has not gone yet
    expect(sub.attempts.register).toBe(1) // and the new generation has not tried to register
    gate.resolve()
    await reloading
    expect(sub.layer).toHaveLength(1)
    expect(sub.attempts.register).toBe(2)
    expect(sub.attempts.duplicates).toBe(0) // the new entry was not swallowed by the old one
    expect(modelCatalog(second, sub)).toEqual([])
  })
})

describe('an agent id that comes back', () => {
  it('is overridden again when the same session resumes as a new agent after the old one was disposed', async () => {
    const host = fakeHost()
    apply(host.ctx, OFF)
    const first = await host.create(fakeAgent({ ...SUB, id: 'session-1' }))
    expect(first.layer).toHaveLength(1)
    await host.dispose(first)
    const resumed = await host.create(fakeAgent({ ...SUB, id: 'session-1' }), 'resume')
    expect(resumed.layer).toHaveLength(1)
    expect(modelCatalog(host, resumed)).toEqual([])
    await host.dispose(resumed)
    expect(resumed.layer).toEqual([])
  })
})

describe('the skill registry is reached through agent.ctx.get()', () => {
  it('an agent context has no `skills` property, as in a real host (AgentLoop injects none)', () => {
    const agent = fakeAgent(SUB)
    expect(() => agent.ctx.skills).toThrow('cannot get property "skills" without inject')
    expect(agent.ctx.get('skills')).toBeUndefined() // not adopted by a host yet
  })

  it('files the hidden entry in the agent layer, not in the global one', async () => {
    const sub = fakeAgent(SUB)
    const host = fakeHost({ existing: [sub] })
    apply(host.ctx, OFF)
    expect(sub.layer).toHaveLength(1)
    // the plugin's own registration is the only global entry, and it is still visible
    expect(host.globalSkills).toHaveLength(1)
    expect(host.globalSkills[0].invocation).toEqual({ modelInvocable: true, userInvocable: true })
    expect(modelCatalog(host, sub)).toEqual([])
    expect(modelCatalog(host, fakeAgent())).toEqual([SKILL_NAME])
  })

  it('does not use the plugin scope registry for it (that would write the global layer)', async () => {
    const host = fakeHost()
    apply(host.ctx, OFF)
    const later = await host.create(fakeAgent(SUB))
    expect(later.layer).toHaveLength(1)
    expect(host.globalSkills.filter((skill) => skill.invocation.modelInvocable === false)).toEqual(
      [],
    )
  })

  it('a get() that throws is only a warning; the other agents are still handled', async () => {
    const bad = fakeAgent({ ...SUB, getThrows: true })
    const good = fakeAgent(SUB)
    const host = fakeHost({ existing: [bad, good] })
    expect(() => apply(host.ctx, OFF)).not.toThrow()
    expect(good.layer).toHaveLength(1)
    expect(bad.layer).toEqual([])
    expect(host.logs.warn).toHaveLength(1)
    expect(host.logs.warn[0]).toContain('get failed')
    // and for an agent created later, whose creation must not fail
    const later = fakeAgent({ ...SUB, getThrows: true })
    await expect(host.create(later)).resolves.toBe(later)
    const next = await host.create(fakeAgent(SUB))
    expect(next.layer).toHaveLength(1)
    expect(host.logs.warn).toHaveLength(2)
  })

  it('a get() that returns undefined is only a warning', async () => {
    const none = fakeAgent({ ...SUB, noSkills: true })
    const good = fakeAgent(SUB)
    const host = fakeHost({ existing: [none, good] })
    expect(() => apply(host.ctx, OFF)).not.toThrow()
    expect(good.layer).toHaveLength(1)
    expect(none.attempts).toEqual({ register: 0, effect: 0, duplicates: 0 })
    expect(host.logs.warn).toHaveLength(1)
    expect(host.logs.warn[0]).toContain('not available')
    await expect(host.create(fakeAgent({ ...SUB, noSkills: true }))).resolves.toBeDefined()
    expect(host.logs.warn).toHaveLength(2)
  })

  it.each([
    ['null', null],
    ['an object without register', {}],
    ['a register that is not a function', { register: 1 }],
  ])('a get() that returns %s is only a warning', async (_label, value) => {
    const odd = fakeAgent({ ...SUB, getReturns: value })
    const good = fakeAgent(SUB)
    const host = fakeHost({ existing: [odd, good] })
    expect(() => apply(host.ctx, OFF)).not.toThrow()
    expect(good.layer).toHaveLength(1)
    expect(odd.layer).toEqual([])
    expect(host.logs.warn).toHaveLength(1)
    expect(host.logs.warn[0]).toContain('registry is not available')
  })

  it('an agent context without get() is skipped with a warning', async () => {
    const old = fakeAgent(SUB)
    delete old.ctx.get // a context from before ctx.get existed
    const good = fakeAgent(SUB)
    const host = fakeHost({ existing: [old, good] })
    expect(() => apply(host.ctx, OFF)).not.toThrow()
    expect(good.layer).toHaveLength(1)
    expect(host.logs.warn).toHaveLength(1)
  })
})

describe('a stale agent/created callback', () => {
  it('does nothing once the plugin scope was unloaded, although the dispatch had already collected it', async () => {
    const host = fakeHost()
    const gate = deferred()
    host.ctx.on('agent/created', () => gate.promise) // an earlier listener that is still working
    apply(host.ctx, OFF)
    const sub = fakeAgent(SUB)
    const creating = host.create(sub) // collects its callbacks, then waits for the first listener
    await settle()
    await host.unload() // the plugin scope goes away, with its listeners
    expect(host.listeners).toEqual([])
    gate.resolve() // the dispatch goes on and calls the callback it collected before
    await creating
    expect(sub.layer).toEqual([])
    expect(sub.attempts.register).toBe(0)
    expect(host.logs.warn).toEqual([])
  })

  it('leaves what an earlier agent got released, and still installs nothing for the late one', async () => {
    const early = fakeAgent(SUB)
    const host = fakeHost({ existing: [early] })
    const gate = deferred()
    host.ctx.on('agent/created', () => gate.promise)
    apply(host.ctx, OFF)
    expect(early.layer).toHaveLength(1) // handled by the scan when the plugin loaded
    const sub = fakeAgent(SUB)
    const creating = host.create(sub)
    await settle()
    await host.unload()
    gate.resolve()
    await creating
    expect(early.layer).toEqual([]) // released by the unload
    expect(sub.layer).toEqual([]) // and not installed by the stale callback
  })

  it('is ignored too while the teardown is still waiting for a slow release', async () => {
    const release = deferred()
    const slow = fakeAgent({ ...SUB, releaseGate: release.promise })
    const host = fakeHost({ existing: [slow] })
    const hold = deferred()
    host.ctx.on('agent/created', () => hold.promise)
    apply(host.ctx, OFF)
    const sub = fakeAgent(SUB)
    const creating = host.create(sub)
    await settle()
    const unloading = host.unload() // starts to release `slow`, which waits for the gate
    await settle()
    hold.resolve() // the stale callback runs now, before the teardown has finished
    await creating
    expect(sub.layer).toEqual([])
    release.resolve()
    await unloading
    expect(slow.layer).toEqual([])
    expect(sub.layer).toEqual([]) // nothing was installed that no one will release
    expect(sub.attempts.register).toBe(0)
  })

  it('does not affect the next generation, which handles its own agents', async () => {
    const host = fakeHost()
    const gate = deferred()
    host.ctx.on('agent/created', () => gate.promise)
    apply(host.ctx, OFF)
    const stale = fakeAgent(SUB)
    const creating = host.create(stale)
    await settle()
    const next = await reload(host, [], OFF)
    gate.resolve()
    await creating
    expect(stale.layer).toEqual([])
    const fresh = await next.create(fakeAgent(SUB))
    expect(fresh.layer).toHaveLength(1)
  })
})

describe('failures stay inside the plugin', () => {
  const unreadable = () => ({
    id: 'unreadable',
    get header() {
      throw new Error('header unreadable')
    },
  })

  it('a registration that throws for one agent does not affect the others or escape apply', () => {
    const bad = fakeAgent({ ...SUB, registerThrows: true })
    const good = fakeAgent(SUB)
    const host = fakeHost({ existing: [bad, good] })
    expect(() => apply(host.ctx, OFF)).not.toThrow()
    expect(bad.layer).toEqual([])
    expect(good.layer).toHaveLength(1)
    expect(host.logs.warn).toHaveLength(1)
    expect(host.logs.warn[0]).toContain('register failed')
  })

  it('an agent that fails when created later is skipped and the creation goes through', async () => {
    const host = fakeHost()
    apply(host.ctx, OFF)
    // a throwing agent/created listener would fail the agent's creation in DSH
    const bad = fakeAgent({ ...SUB, registerThrows: 'nope' })
    await expect(host.create(bad)).resolves.toBe(bad)
    const good = await host.create(fakeAgent(SUB))
    expect(good.layer).toHaveLength(1)
    expect(host.logs.warn.join('\n')).toContain('nope')
  })

  it('a release that throws is logged, and the other agents are still released', async () => {
    const stubborn = fakeAgent({ ...SUB, releaseThrows: true })
    const other = fakeAgent(SUB)
    const host = fakeHost({ existing: [stubborn, other] })
    apply(host.ctx, OFF)
    expect(other.layer).toHaveLength(1)
    await expect(host.unload()).resolves.toBeUndefined()
    expect(other.layer).toEqual([])
    expect(host.logs.warn).toHaveLength(1)
    expect(host.logs.warn[0]).toContain('release failed')
  })

  it('an agent context whose effect() throws is skipped', async () => {
    const bad = fakeAgent({ ...SUB, effectThrows: true })
    const good = fakeAgent(SUB)
    const host = fakeHost({ existing: [bad, good] })
    expect(() => apply(host.ctx, OFF)).not.toThrow()
    await expect(host.create(fakeAgent({ ...SUB, effectThrows: true }))).resolves.toBeDefined()
    expect(good.layer).toHaveLength(1)
    expect(host.logs.warn).toHaveLength(2)
  })

  it('an agent that was disposed before the scan (its context rejects registrations) is skipped', async () => {
    const dead = fakeAgent(SUB)
    await dead.owner.dispose()
    const good = fakeAgent(SUB)
    const host = fakeHost({ existing: [dead, good] })
    expect(() => apply(host.ctx, OFF)).not.toThrow()
    expect(good.layer).toHaveLength(1)
    expect(host.logs.warn).toHaveLength(1)
  })

  it('an agent without a context, or with a context that has no skill registry, is skipped', async () => {
    const noCtx = fakeAgent({ ...SUB, noCtx: true })
    const noSkills = fakeAgent({ ...SUB, noSkills: true })
    const good = fakeAgent(SUB)
    const host = fakeHost({ existing: [noCtx, noSkills, good] })
    expect(() => apply(host.ctx, OFF)).not.toThrow()
    expect(good.layer).toHaveLength(1)
    expect(host.logs.warn).toHaveLength(2)
    await expect(host.create(fakeAgent({ ...SUB, noCtx: true }))).resolves.toBeDefined()
  })

  it('an agent whose session cannot be read is not a subagent and is ignored quietly', async () => {
    const odd = fakeAgent({ session: unreadable() })
    const host = fakeHost({ existing: [odd] })
    expect(() => apply(host.ctx, OFF)).not.toThrow()
    await expect(host.create(fakeAgent({ session: unreadable() }))).resolves.toBeDefined()
    expect(odd.attempts.register).toBe(0)
    expect(host.logs.warn).toEqual([])
  })

  it('odd agent/created and agent/disposed payloads do nothing', async () => {
    const host = fakeHost()
    apply(host.ctx, OFF)
    for (const payload of [undefined, null, {}, { agent: undefined }, { agent: null }]) {
      await expect(host.emit('agent/created', payload)).resolves.toBeUndefined()
      await expect(host.emit('agent/disposed', payload)).resolves.toBeUndefined()
    }
    expect(host.logs.warn).toEqual([])
  })

  it('a registry whose list() throws does not break loading; later agents are still handled', async () => {
    const host = fakeHost({ listThrows: true })
    expect(() => apply(host.ctx, OFF)).not.toThrow()
    expect(host.logs.warn.join('\n')).toContain('list failed')
    const later = await host.create(fakeAgent(SUB))
    expect(later.layer).toHaveLength(1)
  })

  it('without the agent service nothing is hidden and nothing throws; the tool is still conditional', async () => {
    const sub = fakeAgent(SUB)
    const host = fakeHost({ agents: false, existing: [sub] })
    expect(() => apply(host.ctx, OFF)).not.toThrow()
    expect(sub.layer).toEqual([])
    expect(host.toolCalls[0].args).toHaveLength(2)
    expect(host.globalSkills).toHaveLength(1)
  })

  it('without the skill registry nothing throws and the tool is still conditional', async () => {
    const sub = fakeAgent(SUB)
    const host = fakeHost({ skills: false, existing: [sub] })
    expect(() => apply(host.ctx, OFF)).not.toThrow()
    expect(sub.layer).toEqual([])
    expect(host.toolCalls[0].args).toHaveLength(2)
    expect(host.globalSkills).toEqual([])
  })
})
