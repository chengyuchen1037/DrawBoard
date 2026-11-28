import { describe, expect, it } from 'vitest'
import {
  KIND,
  TOOL_NAME,
  createDefinition,
  selectPinnedBoards,
} from '../../src/client/chat/events.js'

const def = createDefinition()

const ev = (type, data, extra = {}) => ({ type, data, seq: extra.seq ?? 1, ...extra })
const start = (turn = 1) => ({ event: ev('turn/start', { turn }, { seq: 1 }), role: 'start' })
const call = (callId, args, turn = 1, seq = 2, name = TOOL_NAME) => ({
  event: ev('tool/call', { turn, callId, name, arguments: args }, { seq }),
  role: 'update',
})
const result = (callId, turn = 1, seq = 3, isError = false) => ({
  event: ev(
    'tool/result',
    { turn, message: { isError, source: { callId } } },
    { seq, surfaceOp: 'append' },
  ),
  role: 'update',
})

function run(matches) {
  let context = { definition: def, state: undefined }
  for (const match of matches) {
    context = {
      ...context,
      state: match.role === 'start' ? def.start(context, match) : def.update(context, match),
    }
  }
  return context
}

describe('definition.match', () => {
  it('claims turn starts, draw_board calls and appended tool results only', () => {
    expect(def.kind).toBe(KIND)
    expect(def.match(ev('turn/start', { turn: 4 }))).toEqual({ id: '4', role: 'start' })
    expect(def.match(ev('tool/call', { turn: 4, name: TOOL_NAME }))).toEqual({
      id: '4',
      role: 'update',
    })
    expect(def.match(ev('tool/call', { turn: 4, name: 'bash' }))).toBeNull()
    expect(def.match(ev('tool/result', { turn: 4 }, { surfaceOp: 'append' }))).toEqual({
      id: '4',
      role: 'update',
    })
    expect(def.match(ev('tool/result', { turn: 4 }, { surfaceOp: 'replace' }))).toBeNull()
    expect(def.match(ev('assistant/message', {}))).toBeNull()
  })

  it('never throws on malformed events', () => {
    expect(def.match({ type: 'turn/start' })).toBeNull()
    expect(def.match({})).toBeNull()
    expect(def.match(null)).toBeNull()
  })
})

describe('definition state', () => {
  it('collects successful draw_board calls in order', () => {
    const { state } = run([
      start(),
      call('c1', '{"title":"A"}'),
      result('c1', 1, 3),
      call('c2', '{"title":"B"}', 1, 4),
      result('c2', 1, 5),
    ])
    expect(state.boards).toEqual([
      { callId: 'c1', argsRaw: '{"title":"A"}', seq: 3 },
      { callId: 'c2', argsRaw: '{"title":"B"}', seq: 5 },
    ])
  })

  it('ignores failed results, unknown calls and non-string arguments', () => {
    const { state } = run([
      start(),
      call('bad', '{"x":1}'),
      result('bad', 1, 3, true),
      result('ghost', 1, 4),
      call('weird', { not: 'a string' }, 1, 5),
      result('weird', 1, 6),
    ])
    expect(state.boards).toEqual([])
  })

  it('does not mutate previous state objects', () => {
    const first = run([start(), call('c1', '{}')])
    const snapshot = first.state
    run([start(), call('c1', '{}'), result('c1')])
    expect(snapshot.calls.size).toBe(1)
    expect(snapshot.boards).toEqual([])
  })

  it('publishes turn data only when there is something to show', () => {
    const empty = run([start()])
    expect(def.buildLocationData(empty, 'turn', null)).toBeNull()
    const filled = run([start(7), call('c1', '{}'), result('c1')])
    const data = def.buildLocationData(filled, 'turn', null)
    expect(data).toMatchObject({ kind: 'turn', turn: 7, key: KIND })
    expect(data.value.boards).toHaveLength(1)
    // identity is reused when nothing changed (suppresses republication)
    expect(def.buildLocationData(filled, 'turn', data)).toBe(data)
    // other scopes are not ours
    expect(def.buildLocationData(filled, 'step', null)).toBeNull()
    expect(def.buildLocationData({ state: undefined }, 'turn', null)).toBeNull()
  })

  it('returns the previous state instead of throwing on garbage', () => {
    const state = { turn: 1, calls: new Map(), boards: [] }
    const out = def.update({ state }, { event: { type: 'tool/result', data: null } })
    expect(out).toBe(state)
  })
})

describe('selectPinnedBoards', () => {
  const ok = (title, id) => ({ board: { title, ...(id ? { id } : {}) } })
  const parse = (argsRaw) =>
    argsRaw === 'BAD' ? null : ok(argsRaw, argsRaw.startsWith('id:') ? argsRaw : undefined)
  const boards = [
    { callId: 'a', argsRaw: 'first', seq: 3 },
    { callId: 'b', argsRaw: 'id:x', seq: 5 },
    { callId: 'c', argsRaw: 'BAD', seq: 6 },
    { callId: 'd', argsRaw: 'id:x', seq: 8 },
    { callId: 'e', argsRaw: 'late', seq: 99 },
  ]

  it('keeps the newest board per id, drops unparsable and post-turn boards', () => {
    const picked = selectPinnedBoards({ boards }, 50, parse)
    expect(picked.map((p) => p.callId)).toEqual(['a', 'd'])
  })

  it('handles missing data', () => {
    expect(selectPinnedBoards(undefined, 10, parse)).toEqual([])
    expect(selectPinnedBoards({ boards: 'nope' }, 10, parse)).toEqual([])
  })
})
