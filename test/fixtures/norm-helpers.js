// Shared helpers for the normalize test files (not a test itself: no `.test.` in the name).
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeBoard } from '../../src/shared/normalize.js'

export const boardsDir = join(dirname(fileURLToPath(import.meta.url)), 'boards')

/** Read a JSON fixture below test/fixtures/boards. */
export const readJson = (...parts) => JSON.parse(readFileSync(join(boardsDir, ...parts), 'utf8'))

/** File names of every valid fixture board. */
export const validFiles = readdirSync(join(boardsDir, 'valid')).filter((f) => f.endsWith('.json'))

/** Recursively Object.freeze a value (the Host passes deep-frozen tool arguments). */
export function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) deepFreeze(child)
  }
  return value
}

export const norm = (raw, options) => normalizeBoard(raw, options)

/** Normalize a one-block, blocks-only board. */
export const one = (block, extra = {}) => normalizeBoard({ blocks: [block], ...extra })

/** The normalized block of `one(...)` (undefined when the board was rejected). */
export const blk = (block, extra) => one(block, extra).board?.tabs[0].blocks[0]

export const errorsOf = (r) => r.issues.filter((i) => i.level === 'error')
export const warnsOf = (r) => r.issues.filter((i) => i.level === 'warn')

/** Does an issue of `level` exist (optionally at exactly `path` and containing `text`)? */
export const has = (r, level, path, text) =>
  r.issues.some(
    (i) =>
      i.level === level &&
      (path === undefined || i.path === path) &&
      (text === undefined || i.message.includes(text)),
  )
