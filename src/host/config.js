// Host configuration: tolerant parsing of the `config:` block in cordis.patch.yml.
import { LIMITS } from '../shared/limits.js'

/**
 * @typedef {object} DrawBoardConfig
 * @property {boolean} skill         Register the model-facing `drawboard` skill.
 * @property {boolean} allowHtml     Accept `html` blocks (sandboxed custom UI). Default false.
 * @property {boolean} subagents     Offer `draw_board` and the skill to subagents too. Default true;
 *                                   false hides both from them (cost and noise control).
 * @property {number}  maxSpecBytes  Reject boards whose JSON is larger than this many bytes.
 * @property {number}  maxBlocks     Reject boards with more blocks than this.
 */

/**
 * Defaults; also the documented configuration surface. `html` blocks are off by default
 * (see SECURITY.md): `flag()` falls back to this value for anything it does not recognise,
 * so a mistyped or unparsed `allowHtml` leaves them off.
 */
export const DEFAULT_CONFIG = Object.freeze({
  skill: true,
  allowHtml: false,
  subagents: true,
  maxSpecBytes: LIMITS.maxSpecBytes,
  maxBlocks: LIMITS.maxBlocks,
})

const BOUNDS = Object.freeze({
  maxSpecBytes: [4_096, 2_000_000],
  maxBlocks: [10, 2_000],
})

function integer(value, [min, max], fallback) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(n)))
}

function flag(value, fallback) {
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  return fallback
}

/**
 * Resolve the plugin configuration. Never throws: unknown keys are ignored and
 * invalid values fall back to the defaults, so a typo in YAML can't disable the tool.
 * @param {unknown} raw
 * @returns {DrawBoardConfig}
 */
export function resolveConfig(raw) {
  try {
    const input = raw !== null && typeof raw === 'object' ? /** @type {any} */ (raw) : {}
    return {
      skill: flag(input.skill, DEFAULT_CONFIG.skill),
      allowHtml: flag(input.allowHtml, DEFAULT_CONFIG.allowHtml),
      subagents: flag(input.subagents, DEFAULT_CONFIG.subagents),
      maxSpecBytes: integer(input.maxSpecBytes, BOUNDS.maxSpecBytes, DEFAULT_CONFIG.maxSpecBytes),
      maxBlocks: integer(input.maxBlocks, BOUNDS.maxBlocks, DEFAULT_CONFIG.maxBlocks),
    }
  } catch {
    return { ...DEFAULT_CONFIG }
  }
}
