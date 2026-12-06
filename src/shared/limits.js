// Shared constants: limits, enumerations, tone/icon vocabularies.
// Single source of truth for the validator (normalize.js), the renderer and the docs.
// Keep this file dependency-free and side-effect-free (it is bundled into the Client).

/** Numeric and count limits. See docs/SPEC.md §10 and the per-field maxima. */
export const LIMITS = Object.freeze({
  // board-wide
  maxSpecBytes: 262_144,
  maxBlocks: 600,
  maxDepth: 8,
  maxTabs: 12,
  // identifiers & short strings
  id: 64,
  title: 120,
  subtitle: 160,
  footer: 240,
  tabLabel: 40,
  badge: 40,
  label: 60,
  hint: 160,
  // text-ish fields
  cardTitle: 120,
  cardSubtitle: 200,
  cardText: 2000,
  text: 8000,
  heading: 160,
  detailText: 8000,
  code: 20_000,
  html: 60_000,
  send: 2000,
  cell: 400,
  nodeLabel: 60,
  nodeSub: 80,
  edgeLabel: 40,
  // collection sizes
  stackChildren: 40,
  rowChildren: 24,
  gridChildren: 60,
  columns: 6,
  columnBlocks: 30,
  cardChildren: 24,
  detailBlocks: 20,
  kvItems: 60,
  listItems: 60,
  tableRows: 200,
  tableCols: 20,
  statsItems: 12,
  sparkPoints: 40,
  chipsItems: 60,
  stepsItems: 24,
  actionItems: 12,
  choiceOptions: 24,
  chartLabels: 100,
  chartSeries: 8,
  chartPoints: 200,
  diagramNodes: 60,
  diagramEdges: 150,
  linksPerTab: 80,
  stateKeys: 100,
  stateArray: 50,
  // numeric ranges
  boardHeight: [120, 1200],
  chartHeight: [80, 400],
  htmlHeight: [60, 800],
  codeMaxHeight: [80, 800],
  gridMin: [120, 600],
  columnWeight: [0.2, 10],
  growWeight: [0, 12],
  playerInterval: [300, 10_000],
  segments: [3, 20],
  textareaRows: [2, 12],
  inputMaxLength: 2000,
  // expression engine
  expressionChars: 400,
  expressionNodes: 200,
  expressionDepth: 24,
  interpolatedChars: 10_000,
  // rich text
  richTextChars: 20_000,
})

/** Canonical tones. `@accent` (alias target) resolves to the board accent at render time. */
export const TONES = Object.freeze([
  'neutral',
  'brand',
  'blue',
  'teal',
  'green',
  'amber',
  'orange',
  'red',
  'pink',
  'purple',
])

/** Semantic aliases accepted wherever a tone is. `@accent` = the board's accent tone. */
export const TONE_ALIASES = Object.freeze({
  ok: 'green',
  success: 'green',
  warn: 'amber',
  warning: 'amber',
  error: 'red',
  danger: 'red',
  info: 'blue',
  tip: 'teal',
  muted: 'neutral',
  accent: '@accent',
})

/** Named built-in icons (SPEC §2). */
export const ICON_NAMES = Object.freeze([
  'server',
  'db',
  'cloud',
  'user',
  'users',
  'gear',
  'bolt',
  'lock',
  'key',
  'box',
  'cpu',
  'gpu',
  'globe',
  'file',
  'folder',
  'terminal',
  'chart',
  'check',
  'alert',
  'info',
  'arrow',
  'queue',
  'api',
  'shield',
  'clock',
  'search',
  'code',
  'mail',
])

/** Every block type the renderer knows. */
export const BLOCK_TYPES = Object.freeze([
  'stack',
  'row',
  'grid',
  'columns',
  'card',
  'text',
  'heading',
  'kv',
  'list',
  'table',
  'code',
  'stats',
  'progress',
  'chips',
  'callout',
  'divider',
  'steps',
  'player',
  'chart',
  'diagram',
  'html',
  'slider',
  'toggle',
  'choice',
  'input',
  'actions',
])

/** Block types that declare a variable named by their `id`. */
export const CONTROL_TYPES = Object.freeze(['slider', 'toggle', 'choice', 'input', 'player'])

/** Enumerations shared by validator and renderer. First entry is the default unless noted. */
export const ENUMS = Object.freeze({
  gap: ['md', 'sm', 'lg'],
  align: ['stretch', 'start', 'center', 'end'],
  justify: ['start', 'center', 'end', 'between'],
  textSize: ['md', 'sm', 'lg'],
  textAlign: ['start', 'center', 'end'],
  detailMode: ['bottom', 'side', 'inline'],
  status: ['ok', 'warn', 'error', 'running', 'idle'],
  stepStatus: ['done', 'active', 'todo', 'error'],
  calloutTone: ['info', 'success', 'warn', 'error', 'tip', 'neutral'],
  progressVariant: ['bar', 'ring', 'segments'],
  progressFormat: ['percent', 'value', 'fraction'],
  stepsOrientation: ['horizontal', 'vertical'],
  chartKind: ['bar', 'hbar', 'line', 'area', 'pie', 'donut'],
  diagramDirection: ['LR', 'RL', 'TB', 'BT'],
  diagramShape: ['box', 'round', 'pill', 'circle', 'diamond', 'db'],
  diagramCurve: ['smooth', 'straight', 'orthogonal'],
  linkCurve: ['smooth', 'straight'],
  edgeStyle: ['solid', 'dashed', 'dotted'],
  edgeArrow: ['end', 'both', 'none'],
  sliderFormat: ['number', 'percent', 'fixed1', 'fixed2'],
  choiceVariant: ['pills', 'cards', 'radio'],
  inputKind: ['text', 'number'],
  actionTone: ['primary', 'neutral', 'danger', 'success'],
  actionsAlign: ['start', 'center', 'end', 'between'],
  tableAlign: ['start', 'center', 'end'],
})

/** Identifier syntax for board/tab/block/state ids. */
export const ID_PATTERN = /^[A-Za-z0-9_.:-]{1,64}$/

/** Variable names usable in expressions (control ids, state keys). */
export const VARIABLE_PATTERN = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/

/** Names owned by the runtime; user variables may not shadow them. */
export const RESERVED_VARIABLES = Object.freeze(['selected', 'tab', 'tabIndex'])
