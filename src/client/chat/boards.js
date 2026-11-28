// Parsing the call arguments of a `draw_board` call into a normalized board, with a small
// LRU so the live tool row and the pinned turn tail share one parse of the same string.
import { normalizeBoard } from '../../shared/normalize.js'

const MAX_ENTRIES = 64
/** @type {Map<string, ParsedBoard>} */
const cache = new Map()

/**
 * @typedef {object} ParsedBoard
 * @property {import('../../shared/types.js').Board | null} board
 * @property {Array<{level: string, path: string, message: string, hint?: string}>} issues
 * @property {Record<string, any>} stats
 * @property {unknown} raw   the parsed JSON (for "copy spec")
 */

/**
 * Parse and normalize the JSON arguments string of a `draw_board` call.
 * Never throws. The Client always validates with `allowHtml: true`: the Host already enforced
 * its own policy when the call was made, and the renderer decides at *display* time whether to
 * run html blocks (so an operator can switch them off for old sessions too).
 * Parsing accepting an html block does not run it: HtmlBlock mounts a frame only when the board
 * provider's `allowHtml` is true, which is false unless the host says so (see config.js).
 * @param {unknown} argsRaw
 * @returns {ParsedBoard | null} null when there is nothing to parse yet
 */
export function parseBoardArgs(argsRaw) {
  if (typeof argsRaw !== 'string' || argsRaw.length === 0) return null
  const hit = cache.get(argsRaw)
  if (hit) {
    cache.delete(argsRaw)
    cache.set(argsRaw, hit)
    return hit
  }
  /** @type {ParsedBoard} */
  let result
  try {
    const raw = JSON.parse(argsRaw)
    // Deliberately `true`, whatever the operator configured: parsing only builds the board. The
    // display gate is the renderer's `allowHtml` (chat/config.js -> provider.jsx -> html.jsx),
    // which stays false, and so mounts no frame, until the Host explicitly answers `true`.
    const { board, issues, stats } = normalizeBoard(raw, { allowHtml: true })
    result = { board, issues, stats, raw }
  } catch (error) {
    result = {
      board: null,
      issues: [
        {
          level: 'error',
          path: '',
          message: `arguments are not valid JSON (${error?.message ?? error})`,
        },
      ],
      stats: {},
      raw: null,
    }
  }
  cache.set(argsRaw, result)
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    cache.delete(oldest)
  }
  return result
}

/** Test helper. */
export function clearParsedBoards() {
  cache.clear()
}

/**
 * Concatenate the text blocks of a tool result.
 * @param {{content?: Array<{type: string, text?: string}>} | null | undefined} block
 */
export function resultText(block) {
  const parts = []
  for (const part of block?.content ?? []) {
    if (part?.type === 'text' && typeof part.text === 'string') parts.push(part.text)
  }
  return parts.join('\n')
}

/**
 * Normalize the three tool-view stages into one shape.
 * @param {'preparing'|'start'|'result'} phase
 * @param {any} block
 * @returns {{ argsRaw: string | null, isError: boolean, stopped: boolean, text: string, meta: any, args: any }}
 */
export function readCall(phase, block) {
  if (phase === 'result') {
    return {
      argsRaw: typeof block?.call?.argsRaw === 'string' ? block.call.argsRaw : null,
      isError: block?.isError === true,
      stopped: block?.error?.code === 'interrupted',
      text: resultText(block),
      meta: block?.meta ?? null,
      args: block?.args ?? null,
    }
  }
  return {
    argsRaw: phase === 'start' && typeof block?.argsRaw === 'string' ? block.argsRaw : null,
    isError: false,
    stopped: false,
    text: '',
    meta: null,
    args: block?.args ?? null,
  }
}

/** First meaningful line of a (possibly multi-line) error text, without the "Error: " prefix. */
export function firstLine(text) {
  const line = String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean)
  return (line ?? '').replace(/^Error:\s*/i, '')
}
