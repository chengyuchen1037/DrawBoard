// Turn-scoped event definition: collects the successful `draw_board` calls of each turn so the
// pinned copies can render under the assistant's answer (the Turn tail is independent of the
// folded "process" group, which is why boards stay visible after the turn ends).
//
// Modeled on the first-party Deliverables/Schedule definitions: it only READS existing session
// events (`turn/start`, `tool/call`, `tool/result`); nothing new is ever appended to the log.
// Every callback is wrapped so a malformed event can never break the conversation view.

/** Definition kind == the key under which the data is published on `turn.data`. */
export const KIND = 'drawboard'
/** Wire tool name. */
export const TOOL_NAME = 'draw_board'

/**
 * @typedef {object} PinnedBoardCall
 * @property {string} callId
 * @property {string} argsRaw  the JSON arguments string exactly as the model sent it
 * @property {number} seq      sequence number of the settling tool/result
 */

/** @returns {import('react').ComponentProps<any>} the definition to pass to `uiConversation.events.register` */
export function createDefinition() {
  return {
    kind: KIND,
    match: (event) => {
      try {
        if (event.type === 'turn/start') return { id: String(event.data.turn), role: 'start' }
        if (event.type === 'tool/call') {
          return event.data.name === TOOL_NAME
            ? { id: String(event.data.turn), role: 'update' }
            : null
        }
        if (event.type === 'tool/result' && event.surfaceOp === 'append') {
          return { id: String(event.data.turn), role: 'update' }
        }
      } catch {
        /* fall through: not ours */
      }
      return null
    },
    start: (_context, match) => ({
      turn: match.event.data.turn,
      calls: new Map(),
      boards: [],
    }),
    update: (context, match) => {
      const state = context.state
      try {
        const { event } = match
        if (event.type === 'tool/call') {
          if (event.data.name !== TOOL_NAME || typeof event.data.arguments !== 'string')
            return state
          const calls = new Map(state.calls)
          calls.set(String(event.data.callId), event.data.arguments)
          return { ...state, calls }
        }
        if (event.type !== 'tool/result') return state
        const message = event.data.message
        if (message?.isError === true) return state
        const callId = String(message?.source?.callId)
        const argsRaw = state.calls.get(callId)
        if (argsRaw === undefined) return state
        return {
          ...state,
          boards: [...state.boards, { callId, argsRaw, seq: event.seq }],
        }
      } catch {
        return state
      }
    },
    buildLocationData: (context, scope, previous) => {
      try {
        const state = context.state
        if (scope !== 'turn' || state === undefined || state.boards.length === 0) return null
        if (
          previous?.kind === 'turn' &&
          previous.turn === state.turn &&
          previous.key === KIND &&
          previous.value.boards === state.boards
        ) {
          return previous
        }
        return { kind: 'turn', turn: state.turn, key: KIND, value: { boards: state.boards } }
      } catch {
        return null
      }
    },
  }
}

/**
 * The boards of one turn that the tail should show: settled before the turn's end, and only the
 * newest per board `id` (a later call with the same id replaces the earlier one).
 * @param {{ boards: PinnedBoardCall[] } | undefined} data
 * @param {number} bound   sequence bound (turn end, or the tail's own seq)
 * @param {(argsRaw: string) => ({ board: any } | null)} parse
 * @returns {Array<PinnedBoardCall & { parsed: { board: any } }>}
 */
export function selectPinnedBoards(data, bound, parse) {
  if (!data || !Array.isArray(data.boards)) return []
  const byKey = new Map()
  for (const call of data.boards) {
    if (call.seq > bound) continue
    const parsed = parse(call.argsRaw)
    if (!parsed?.board) continue
    const key = parsed.board.id ? `id:${parsed.board.id}` : `call:${call.callId}`
    byKey.delete(key) // keep first-seen order of *newest* occurrences
    byKey.set(key, { ...call, parsed })
  }
  return [...byKey.values()]
}
