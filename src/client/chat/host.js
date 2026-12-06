// Glue between a rendered board and the Harness: sending the user's next message, drafting
// into the composer, and sharing interaction state. The board itself only knows the small
// `host` interface documented in docs/ARCHITECTURE.md §4.1.
import { persistFor } from './persist.js'

/** Messages are queued behind a running turn (never steered into it). */
const SEND_MODE = 'queue'

/**
 * Send `text` as the user's next message in `sessionId`, with the composer's local echo
 * when the conversation service offers it.
 * @param {any} ctx          Client root context
 * @param {string} sessionId
 * @param {string} text
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
export async function sendPrompt(ctx, sessionId, text) {
  const body = String(text ?? '').trim()
  if (!body) return { ok: false, error: 'empty message' }
  try {
    const session = ctx.get?.('sessions')?.binding?.(sessionId)?.session
    if (!session) return { ok: false, error: 'session unavailable' }
    const conversation = ctx.get?.('conversation')
    if (typeof conversation?.sendSession === 'function') {
      const outcome = await conversation.sendSession(session, body, [], SEND_MODE)
      return outcome?.kind === 'success'
        ? { ok: true }
        : { ok: false, error: 'the message was not accepted' }
    }
    const result = await session.prompt([{ type: 'text', text: body }], SEND_MODE)
    return result?.ok
      ? { ok: true }
      : { ok: false, error: result?.error?.message ?? 'the message was not accepted' }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * Put `text` into the composer: at the caret when possible, otherwise as the whole draft.
 * @param {any} inputActions  the `inputActions` standard slot prop
 * @param {string} text
 * @returns {boolean} whether anything was written
 */
export function draftPrompt(inputActions, text) {
  const body = String(text ?? '')
  if (!body || !inputActions) return false
  try {
    const span = inputActions.captureInsertion?.()
    if (span && inputActions.insertText?.(body, span) === true) return true
    inputActions.setDraft?.(body)
    return typeof inputActions.setDraft === 'function'
  } catch {
    return false
  }
}

/**
 * Build the `host` object handed to <BoardProvider>.
 * @param {object} options
 * @param {any} options.ctx
 * @param {string} options.sessionId
 * @param {any} [options.inputActions]
 * @param {(key: string, params?: object) => string} options.t
 * @param {string} options.key        stable per board occurrence (session + call)
 * @param {boolean} [options.allowHtml]  default false: html runs only when the caller says so
 */
export function createBoardHost({ ctx, sessionId, inputActions, t, key, allowHtml = false }) {
  return {
    t,
    allowHtml,
    canSend: Boolean(sessionId),
    persist: persistFor(key),
    sendPrompt: (text) => sendPrompt(ctx, sessionId, text),
    draftPrompt: (text) => {
      draftPrompt(inputActions, text)
    },
  }
}
