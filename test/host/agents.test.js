import { describe, expect, it } from 'vitest'
import { isSubagent, rootAgentOnly } from '../../src/host/agents.js'

const agentWith = (header) => ({ id: 'a', session: { id: 'a', header } })

/** An object whose property `key` throws when read. */
const throwing = (key, rest = {}) => ({
  ...rest,
  get [key]() {
    throw new Error(`reading ${key}`)
  },
})

describe('isSubagent', () => {
  it('is false for a main agent (no origin in the session header)', () => {
    expect(isSubagent(agentWith({ id: 'a', version: 1, isSeeded: false }))).toBe(false)
    expect(isSubagent(agentWith({}))).toBe(false)
    expect(isSubagent(agentWith({ origin: undefined }))).toBe(false)
  })

  it('is true when the header says origin: "subagent"', () => {
    expect(isSubagent(agentWith({ origin: 'subagent' }))).toBe(true)
    // what the delegation tools write: lineage and depth next to the origin
    expect(
      isSubagent(agentWith({ origin: 'subagent', parentSession: 'p', delegationDepth: 1 })),
    ).toBe(true)
  })

  it('a conversation the user forks has no origin and no parentSession: a main agent', () => {
    // the header measured in a real host after a Web session fork (a fork of a subagent's own
    // conversation looks the same)
    expect(isSubagent(agentWith({ isSeeded: true, delegationDepth: 0 }))).toBe(false)
  })

  it('a parentSession alone, without an origin, is not a subagent (defensive; not seen in a real host)', () => {
    expect(isSubagent(agentWith({ parentSession: 'p' }))).toBe(false)
  })

  it('only the origin decides: a parentSession or a depth next to no origin changes nothing', () => {
    expect(isSubagent(agentWith({ parentSession: 'p', isSeeded: true }))).toBe(false)
    expect(isSubagent(agentWith({ parentSession: 'p', delegationDepth: 0 }))).toBe(false)
    expect(isSubagent(agentWith({ delegationDepth: 2 }))).toBe(false)
  })

  it.each(['SUBAGENT', 'Subagent', ' subagent', 'subagent ', 'sub-agent', 'user', '', 'fork'])(
    'only the exact origin counts: %j is not a subagent',
    (origin) => {
      expect(isSubagent(agentWith({ origin }))).toBe(false)
    },
  )

  it.each([
    ['undefined agent', undefined],
    ['null agent', null],
    ['empty agent', {}],
    ['a string', 'subagent'],
    ['a number', 42],
    ['no session', { id: 'a' }],
    ['null session', { id: 'a', session: null }],
    ['no header', { id: 'a', session: { id: 'a' } }],
    ['null header', { id: 'a', session: { id: 'a', header: null } }],
    ['a header that is not an object', { id: 'a', session: { id: 'a', header: 'subagent' } }],
  ])('is false when it cannot tell: %s', (_label, agent) => {
    expect(isSubagent(agent)).toBe(false)
  })

  it('is false, never an exception, when reading any level throws', () => {
    expect(isSubagent(throwing('session'))).toBe(false)
    expect(isSubagent({ session: throwing('header') })).toBe(false)
    expect(isSubagent(agentWith(throwing('origin')))).toBe(false)
    const hostile = new Proxy(
      {},
      {
        get() {
          throw new Error('proxy')
        },
      },
    )
    expect(isSubagent(hostile)).toBe(false)
    expect(isSubagent({ session: hostile })).toBe(false)
    expect(isSubagent({ session: { header: hostile } })).toBe(false)
  })
})

describe('rootAgentOnly (the tool activation condition)', () => {
  const contextFor = (agent) => ({
    agent,
    modelSelection: {},
    signal: new AbortController().signal,
  })

  it('lets the main agent through and keeps subagents out', () => {
    expect(rootAgentOnly(contextFor(agentWith({})))).toBe(true)
    // a conversation the user forks: no origin and no parentSession, delegationDepth 0
    expect(rootAgentOnly(contextFor(agentWith({ isSeeded: true, delegationDepth: 0 })))).toBe(true)
    expect(rootAgentOnly(contextFor(agentWith({ parentSession: 'p' })))).toBe(true) // defensive
    expect(rootAgentOnly(contextFor(agentWith({ origin: 'subagent' })))).toBe(false)
  })

  it('answers synchronously with a boolean (DSH would await a promise)', () => {
    expect(rootAgentOnly(contextFor(agentWith({})))).toBe(true)
    expect(rootAgentOnly(contextFor(agentWith({ origin: 'subagent' })))).toBe(false)
  })

  it.each([
    ['no context', undefined],
    ['a null context', null],
    ['an empty context', {}],
    ['a context without an agent', { modelSelection: {} }],
    ['an agent without a session', { agent: {} }],
  ])('lets the tool through when it cannot tell: %s', (_label, context) => {
    expect(rootAgentOnly(context)).toBe(true)
  })

  it('never throws, and lets the tool through, when reading the context fails', () => {
    // DSH fails the whole step when `when` rejects, so a broken read must not escape
    expect(() => rootAgentOnly(throwing('agent'))).not.toThrow()
    expect(rootAgentOnly(throwing('agent'))).toBe(true)
    expect(rootAgentOnly({ agent: throwing('session') })).toBe(true)
    expect(rootAgentOnly({ agent: { session: throwing('header') } })).toBe(true)
    expect(rootAgentOnly({ agent: { session: { header: throwing('origin') } } })).toBe(true)
  })
})
