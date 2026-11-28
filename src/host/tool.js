// The model-facing `draw_board` tool.
//
// The tool does no drawing: the Client renders the call arguments straight from the
// session log. The Host's job is to validate (with the very same code the Client uses),
// reject unusable boards with an actionable error list, and hand back a short result.
import { normalizeBoard, formatIssues } from '../shared/normalize.js'

export const TOOL_NAME = 'draw_board'

/** Model-facing description. Keep it short: it is paid for on every request. */
export const DESCRIPTION = [
  'Draw an interactive board in the conversation: tabs, clickable module cards with a detail panel, architecture/flow diagrams with animated links, dashboards, tables, steps, charts, sliders and forms driven by live {{expressions}}, step-through animations, and buttons that message you back. Use it when an explorable visual explains something better than prose (architectures, pipelines, comparisons, dashboards, decisions, calculators); skip it for simple answers.',
  'A board is JSON: `tabs` (or `blocks` for a single view) made of blocks — card (nestable; add `detail` to make it selectable), columns, row, stack, grid, text, heading, kv, list, table, code, stats, progress, chips, callout, divider, steps, player, chart, diagram (auto-layout graph), slider, toggle, choice, input, actions, html (sandboxed custom UI, when enabled). Give blocks `id`s to connect them with `links`; strings may embed {{expr}} over `state` and control ids.',
  "Selections and tabs stay local to the user's view. An action's `send` text arrives as the user's next message, so after posing a decision you can end your turn. Calling again with the same `id` in a turn replaces that board. Load the `drawboard` skill for the full spec and recipes before building anything beyond a simple board; invalid boards return a precise list of problems to fix.",
].join('\n\n')

/** JSON Schema (the subset DSH accepts) for the tool arguments. Deliberately permissive: the validator is the authority. */
export const PARAMETERS = Object.freeze({
  type: 'object',
  additionalProperties: true,
  properties: {
    id: {
      type: 'string',
      description:
        'Optional board id. Calling again with the same id in the same turn replaces the earlier board.',
    },
    title: { type: 'string', description: 'Header title.' },
    subtitle: {
      type: 'string',
      description: 'Short right-aligned meta text, e.g. a version or status.',
    },
    icon: { type: 'string', description: 'Emoji or built-in icon name shown before the title.' },
    accent: {
      type: 'string',
      description:
        'Accent tone: brand (default), blue, teal, green, amber, orange, red, pink, purple or neutral.',
    },
    tabs: {
      type: 'array',
      description:
        'Tabs: [{label, id?, icon?, blocks:[…], links?:[…], selected?}]. Use either `tabs` or `blocks`.',
      items: { type: 'object', additionalProperties: true },
    },
    blocks: {
      type: 'array',
      description:
        'Blocks of a single-view board (no tab bar): [{type, id?, …}] with type one of card, columns, row, stack, grid, text, heading, kv, list, table, code, stats, progress, chips, callout, divider, steps, player, chart, diagram, slider, toggle, choice, input, actions, html.',
      items: { type: 'object', additionalProperties: true },
    },
    links: {
      type: 'array',
      description:
        'Arrows between block ids for single-view boards: [{from, to, label?, style?, animated?}]. Tabs carry their own `links`.',
      items: { type: 'object', additionalProperties: true },
    },
    state: {
      type: 'object',
      additionalProperties: true,
      description:
        'Initial variable values for controls and {{expressions}}, e.g. {"replicas": 3}.',
    },
    detail: {
      type: 'string',
      enum: ['bottom', 'side', 'inline'],
      description: "Where a selected item's detail appears (default bottom).",
    },
    height: {
      type: 'number',
      description: 'Maximum body height in px (scrolls beyond); default grows to fit.',
    },
    footer: { type: 'string', description: 'Small muted note under the board.' },
    animate: { type: 'boolean', description: 'Set false to disable motion.' },
  },
})

/** JSON Schema for the value returned by `execute` (before it is rendered to text). */
export const OUTPUT_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['ok', 'title', 'stats', 'warnings'],
  properties: {
    ok: { type: 'boolean' },
    title: { type: 'string' },
    id: { type: 'string' },
    stats: { type: 'object', additionalProperties: true },
    warnings: { type: 'array', items: { type: 'string' } },
    warningCount: { type: 'number' },
  },
})

const MAX_WARNINGS = 8
const MAX_LINE = 220

function clip(text) {
  const line = String(text).replace(/\s+/g, ' ').trim()
  return line.length > MAX_LINE ? `${line.slice(0, MAX_LINE - 1)}…` : line
}

function plural(n, word, pluralWord = `${word}s`) {
  return `${n} ${n === 1 ? word : pluralWord}`
}

/**
 * One-line, model-readable summary of what was drawn.
 * @param {Record<string, number>} stats
 * @returns {string}
 */
export function summarizeStats(stats) {
  const parts = []
  const add = (n, word, pluralWord) => {
    if (Number.isFinite(n) && n > 0) parts.push(plural(n, word, pluralWord))
  }
  add(stats.tabs, 'tab')
  add(stats.blocks, 'block')
  add(stats.nodes, 'diagram node')
  add((stats.links ?? 0) + (stats.edges ?? 0), 'link')
  add(stats.controls, 'control')
  add(stats.actions, 'action')
  return parts.join(', ')
}

/**
 * Build the text the model reads after a successful call.
 * @param {{ title: string, stats: Record<string, number>, warnings: string[], warningCount?: number }} value
 * @returns {string}
 */
export function renderResult(value) {
  const name = value.title ? `Board "${value.title}"` : 'Board'
  const lines = [
    `${name} displayed (${summarizeStats(value.stats) || 'empty'}).`,
    "The user explores it locally; an action's `send` text arrives as their next message — if you posed a decision, end your turn and wait. Don't restate the board in prose.",
  ]
  const total = value.warningCount ?? value.warnings.length
  if (total > 0) {
    lines.push(
      `Warnings (${total}, rendered anyway): ${value.warnings.join('; ')}${
        total > value.warnings.length ? '; …' : ''
      }`,
    )
  }
  return lines.join('\n')
}

/**
 * Create the tool definition ready for `ctx.tools.register`.
 * @param {import('./config.js').DrawBoardConfig} config
 */
export function createDrawBoardTool(config) {
  return {
    name: TOOL_NAME,
    description: DESCRIPTION,
    parameters: PARAMETERS,
    // Pure and side-effect free: safe to run next to other calls.
    isConcurrencySafe: () => true,
    output: {
      schema: OUTPUT_SCHEMA,
      render: (_args, value) => [{ type: 'text', text: renderResult(value) }],
      // Persisted next to the result so the Client can show counts without re-validating.
      presentationMeta: (_args, value) => ({
        drawboard: 1,
        stats: value.stats,
        warnings: value.warnings.slice(0, 5),
        warningCount: value.warningCount ?? value.warnings.length,
      }),
    },
    async execute(args, exec) {
      exec?.signal?.throwIfAborted?.()
      const { board, issues, stats } = normalizeBoard(args, {
        allowHtml: config.allowHtml,
        maxBlocks: config.maxBlocks,
        maxSpecBytes: config.maxSpecBytes,
      })
      if (!board) {
        const errors = issues.filter((issue) => issue.level === 'error')
        throw new Error(
          `draw_board rejected the board (${plural(errors.length, 'error')}). Fix these and call it again:\n${formatIssues(errors, 12)}\nSee the \`drawboard\` skill for the full spec.`,
        )
      }
      const warnings = issues.filter((issue) => issue.level === 'warn')
      return {
        ok: true,
        title: board.title ?? '',
        ...(board.id ? { id: board.id } : {}),
        stats,
        warnings: warnings.slice(0, MAX_WARNINGS).map((w) => clip(`${w.path}: ${w.message}`)),
        warningCount: warnings.length,
      }
    },
  }
}
