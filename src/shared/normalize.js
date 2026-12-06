// Board validation + normalization (docs/SPEC.md §1–§11, docs/ARCHITECTURE.md §3.4).
//
//   normalizeBoard(raw, options) → { board, issues, stats }
//   formatIssues(issues, max)    → short, model-readable text
//
// Design rules:
//  * Never throws and never mutates its input (the Host passes deep-frozen objects). The input is
//    first reduced to plain JSON data (stringify → parse), so null-prototype objects, getters,
//    class instances and hostile values cannot reach the rules below.
//  * GENEROUS in what it accepts (LLMs author boards): type/field aliases, nested JSON strings,
//    numeric/boolean strings, shorthand items. Every such repair is reported as a `warn` that
//    names the fix, and the output is always the strict, canonical model of SPEC §11.
//  * `board === null` iff there is at least one `error`.
//  * Idempotent: normalizing an already normalized board returns an equal board.
//
// Pure ESM, no DOM, no Node-only APIs; imports only from src/shared.

import {
  BLOCK_TYPES,
  CONTROL_TYPES,
  ENUMS,
  ICON_NAMES,
  ID_PATTERN,
  LIMITS,
  RESERVED_VARIABLES,
  TONES,
  TONE_ALIASES,
  VARIABLE_PATTERN,
} from './limits.js'
import * as expr from './expr.js'
import { blockItems, walkBlocks } from './walk.js'

/**
 * @typedef {import('./types.js').Board} Board
 * @typedef {import('./types.js').Issue} Issue
 * @typedef {import('./types.js').Stats} Stats
 * @typedef {import('./types.js').NormalizeOptions} NormalizeOptions
 */

// ---------------------------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------------------------

/** Tone literal that resolves to the board accent at render time. */
const ACCENT_TONE = '@accent'

/** Names that may never be variables (would poison plain objects / shadow the runtime). */
const FORBIDDEN_VARIABLES = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  'toLocaleString',
  'toString',
  'valueOf',
])

/** Hard caps so a hostile board cannot make the validator produce unbounded output. */
const MAX_ERRORS = 100
const MAX_WARNINGS = 200
/** Maximum number of "did you mean" warnings for misspelt fields in one board. */
const MAX_MISSPELT = 5

/** Lengths for text fields the limits table does not name. */
const MAX_UNIT = 20
const MAX_LANG = 24
const MAX_PLACEHOLDER = 120
const MAX_CONFIRM = 400
const MAX_ICON_CODEPOINTS = 8
const MAX_SLIDER_MARKS = 20

const DIAGRAM_HEIGHT = [80, 1200]
const NODE_GAP = [4, 200]
const RANK_GAP = [8, 400]
const DEFAULT_ROWS = 3
const MAX_TAB_LINKS = LIMITS.linksPerTab

/**
 * Block type aliases (matched case-insensitively, ignoring `-`, `_` and spaces).
 * Value: [canonical type, preset applied to the block].
 */
const TYPE_ALIASES = Object.freeze({
  // layout
  vstack: ['stack'],
  vbox: ['stack'],
  column: ['stack'],
  vertical: ['stack'],
  hstack: ['row'],
  hbox: ['row'],
  flex: ['row'],
  horizontal: ['row'],
  // card
  group: ['card'],
  module: ['card'],
  box: ['card'],
  panel: ['card'],
  accordion: ['card', { collapsible: true }],
  collapsible: ['card', { collapsible: true }],
  // content
  md: ['text'],
  markdown: ['text'],
  paragraph: ['text'],
  p: ['text'],
  richtext: ['text'],
  h1: ['heading', { level: 1 }],
  h2: ['heading', { level: 2 }],
  h3: ['heading', { level: 3 }],
  h4: ['heading', { level: 3 }],
  h5: ['heading', { level: 3 }],
  h6: ['heading', { level: 3 }],
  header: ['heading'],
  title: ['heading'],
  props: ['kv'],
  properties: ['kv'],
  kvs: ['kv'],
  keyvalue: ['kv'],
  bullets: ['list'],
  ul: ['list'],
  bulletlist: ['list'],
  ol: ['list', { ordered: true }],
  orderedlist: ['list', { ordered: true }],
  numberedlist: ['list', { ordered: true }],
  datatable: ['table'],
  pre: ['code'],
  snippet: ['code'],
  codeblock: ['code'],
  tag: ['chips'],
  tags: ['chips'],
  badges: ['chips'],
  badge: ['chips'],
  labels: ['chips'],
  pill: ['chips'],
  pills: ['chips'],
  chip: ['chips'],
  metric: ['stats'],
  metrics: ['stats'],
  stat: ['stats'],
  kpi: ['stats'],
  kpis: ['stats'],
  bar: ['progress'],
  gauge: ['progress'],
  progressbar: ['progress'],
  meter: ['progress'],
  note: ['callout'],
  alert: ['callout'],
  banner: ['callout'],
  admonition: ['callout'],
  notice: ['callout'],
  separator: ['divider'],
  hr: ['divider'],
  timeline: ['steps'],
  stepper: ['steps'],
  wizard: ['steps'],
  graph: ['diagram'],
  flow: ['diagram'],
  flowchart: ['diagram'],
  network: ['diagram'],
  dag: ['diagram'],
  barchart: ['chart', { kind: 'bar' }],
  linechart: ['chart', { kind: 'line' }],
  piechart: ['chart', { kind: 'pie' }],
  donutchart: ['chart', { kind: 'donut' }],
  areachart: ['chart', { kind: 'area' }],
  // controls
  range: ['slider'],
  checkbox: ['toggle'],
  switch: ['toggle'],
  select: ['choice'],
  dropdown: ['choice'],
  picker: ['choice'],
  radio: ['choice', { variant: 'radio' }],
  radiogroup: ['choice', { variant: 'radio' }],
  textbox: ['input'],
  textfield: ['input'],
  field: ['input'],
  textarea: ['input', { multiline: true }],
  buttons: ['actions'],
  actionbar: ['actions'],
  button: ['actions', { single: true }],
})

/** Extra colour names mapped onto tones (warned: not in the documented alias list). */
const TONE_EXTRA = Object.freeze({
  yellow: 'amber',
  gold: 'amber',
  gray: 'neutral',
  grey: 'neutral',
  default: 'neutral',
  none: 'neutral',
  secondary: 'neutral',
  cyan: 'teal',
  aqua: 'teal',
  violet: 'purple',
  indigo: 'purple',
  magenta: 'pink',
  rose: 'pink',
  lime: 'green',
  primary: 'brand',
})

const CALLOUT_ALIASES = Object.freeze({
  ok: 'success',
  green: 'success',
  done: 'success',
  warning: 'warn',
  caution: 'warn',
  amber: 'warn',
  orange: 'warn',
  yellow: 'warn',
  danger: 'error',
  err: 'error',
  red: 'error',
  critical: 'error',
  failure: 'error',
  fail: 'error',
  information: 'info',
  note: 'info',
  blue: 'info',
  brand: 'info',
  accent: 'info',
  primary: 'info',
  hint: 'tip',
  teal: 'tip',
  idea: 'tip',
  muted: 'neutral',
  gray: 'neutral',
  grey: 'neutral',
})

const STATUS_ALIASES = Object.freeze({
  success: 'ok',
  healthy: 'ok',
  good: 'ok',
  green: 'ok',
  done: 'ok',
  complete: 'ok',
  completed: 'ok',
  warning: 'warn',
  degraded: 'warn',
  amber: 'warn',
  failed: 'error',
  failure: 'error',
  danger: 'error',
  down: 'error',
  red: 'error',
  err: 'error',
  active: 'running',
  busy: 'running',
  loading: 'running',
  working: 'running',
  inprogress: 'running',
  pending: 'idle',
  inactive: 'idle',
  paused: 'idle',
  stopped: 'idle',
  off: 'idle',
})

const STEP_STATUS_ALIASES = Object.freeze({
  complete: 'done',
  completed: 'done',
  finished: 'done',
  success: 'done',
  ok: 'done',
  current: 'active',
  running: 'active',
  doing: 'active',
  inprogress: 'active',
  pending: 'todo',
  waiting: 'todo',
  upcoming: 'todo',
  next: 'todo',
  failed: 'error',
  failure: 'error',
  danger: 'error',
})

const ACTION_TONE_ALIASES = Object.freeze({
  secondary: 'neutral',
  default: 'neutral',
  muted: 'neutral',
  destructive: 'danger',
  error: 'danger',
  red: 'danger',
  ok: 'success',
  green: 'success',
  brand: 'primary',
  accent: 'primary',
  blue: 'primary',
})

const GAP_ALIASES = Object.freeze({
  small: 'sm',
  tight: 'sm',
  xs: 'sm',
  s: 'sm',
  medium: 'md',
  normal: 'md',
  m: 'md',
  large: 'lg',
  loose: 'lg',
  xl: 'lg',
  l: 'lg',
})

const SIZE_ALIASES = Object.freeze({
  small: 'sm',
  xs: 'sm',
  s: 'sm',
  medium: 'md',
  m: 'md',
  large: 'lg',
  big: 'lg',
  xl: 'lg',
  l: 'lg',
})

const ALIGN_ALIASES = Object.freeze({
  left: 'start',
  right: 'end',
  middle: 'center',
  centre: 'center',
  'flex-start': 'start',
  'flex-end': 'end',
})

const JUSTIFY_ALIASES = Object.freeze({
  left: 'start',
  right: 'end',
  middle: 'center',
  centre: 'center',
  'flex-start': 'start',
  'flex-end': 'end',
  'space-between': 'between',
  spacebetween: 'between',
})

const CHART_KIND_ALIASES = Object.freeze({
  column: 'bar',
  columns: 'bar',
  vbar: 'bar',
  vertical: 'bar',
  histogram: 'bar',
  barchart: 'bar',
  horizontal: 'hbar',
  horizontalbar: 'hbar',
  barh: 'hbar',
  linechart: 'line',
  spline: 'line',
  lines: 'line',
  areachart: 'area',
  piechart: 'pie',
  doughnut: 'donut',
  ring: 'donut',
})

const DIRECTION_ALIASES = Object.freeze({
  td: 'TB',
  topdown: 'TB',
  'top-down': 'TB',
  topbottom: 'TB',
  'top-bottom': 'TB',
  vertical: 'TB',
  down: 'TB',
  leftright: 'LR',
  'left-right': 'LR',
  horizontal: 'LR',
  right: 'LR',
  rightleft: 'RL',
  'right-left': 'RL',
  left: 'RL',
  bottomtop: 'BT',
  'bottom-top': 'BT',
  up: 'BT',
})

const SHAPE_ALIASES = Object.freeze({
  rect: 'box',
  rectangle: 'box',
  square: 'box',
  rounded: 'round',
  roundrect: 'round',
  stadium: 'pill',
  capsule: 'pill',
  ellipse: 'circle',
  oval: 'circle',
  dot: 'circle',
  database: 'db',
  cylinder: 'db',
  storage: 'db',
  decision: 'diamond',
  rhombus: 'diamond',
})

const EDGE_STYLE_ALIASES = Object.freeze({
  dash: 'dashed',
  dashes: 'dashed',
  dot: 'dotted',
  dots: 'dotted',
  line: 'solid',
  plain: 'solid',
})

const ARROW_ALIASES = Object.freeze({
  forward: 'end',
  target: 'end',
  yes: 'end',
  true: 'end',
  arrow: 'end',
  both: 'both',
  bidirectional: 'both',
  twoway: 'both',
  back: 'both',
  no: 'none',
  false: 'none',
  off: 'none',
  line: 'none',
})

const TABLE_ALIGN_ALIASES = Object.freeze({
  left: 'start',
  right: 'end',
  middle: 'center',
  centre: 'center',
  numeric: 'end',
  number: 'end',
})

const ICON_ALIASES = Object.freeze({
  database: 'db',
  storage: 'db',
  sql: 'db',
  person: 'user',
  account: 'user',
  people: 'users',
  team: 'users',
  group: 'users',
  settings: 'gear',
  cog: 'gear',
  config: 'gear',
  lightning: 'bolt',
  flash: 'bolt',
  zap: 'bolt',
  network: 'globe',
  web: 'globe',
  internet: 'globe',
  world: 'globe',
  document: 'file',
  doc: 'file',
  page: 'file',
  directory: 'folder',
  dir: 'folder',
  shell: 'terminal',
  console: 'terminal',
  cli: 'terminal',
  graph: 'chart',
  analytics: 'chart',
  metrics: 'chart',
  ok: 'check',
  success: 'check',
  done: 'check',
  tick: 'check',
  warning: 'alert',
  warn: 'alert',
  error: 'alert',
  information: 'info',
  link: 'arrow',
  next: 'arrow',
  time: 'clock',
  timer: 'clock',
  security: 'shield',
  firewall: 'shield',
  memory: 'cpu',
  chip: 'cpu',
  processor: 'cpu',
  email: 'mail',
  message: 'mail',
  envelope: 'mail',
  package: 'box',
  container: 'box',
  find: 'search',
  magnifier: 'search',
  lock: 'lock',
})

/** Keys written by normalize itself; ignored (never warned about) when a board is normalized again. */
const INTERNAL_KEYS = new Set(['_path', 'v'])

// ---------------------------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------------------------

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isStr = (v) => typeof v === 'string'
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v)
const isScalar = (v) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
const isDyn = (v) => typeof v === 'string' && v.includes('{{')

/** Canonical form of a key / type name: lower-case, no `-`, `_` or whitespace. */
const canon = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[-_\s]+/g, '')

/** Set a property only when the value is defined (keeps the output free of undefined keys). */
function put(obj, key, value) {
  if (value !== undefined) obj[key] = value
  return obj
}

/** UTF-8 byte length without TextEncoder (works everywhere). */
function utf8Length(s) {
  let n = 0
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 0x80) n += 1
    else if (c < 0x800) n += 2
    else if (
      c >= 0xd800 &&
      c <= 0xdbff &&
      i + 1 < s.length &&
      (s.charCodeAt(i + 1) & 0xfc00) === 0xdc00
    ) {
      n += 4
      i++
    } else n += 3
  }
  return n
}

/** Shorten text for use inside a message. */
function short(s, n = 40) {
  const t = String(s)
    .slice(0, n * 4 + 8)
    .replace(/\s+/g, ' ')
    .trim()
  return t.length > n ? `${t.slice(0, n - 1)}\u2026` : t
}

/** Quote a primitive for a message. */
function q(v, n = 40) {
  return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
    ? `"${short(v, n)}"`
    : describe(v)
}

/** Human description of a JSON value for messages (never interpolates objects). */
function describe(v) {
  if (v === null || v === undefined) return 'nothing'
  if (Array.isArray(v)) return 'an array'
  if (typeof v === 'object') return 'an object'
  if (typeof v === 'string') return `text "${short(v, 30)}"`
  return `${typeof v} ${String(v)}`
}

const CONTROL_CHARS =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ufeff\u202a-\u202e\u2066-\u2069]/g

/** Strip control characters and normalise newlines; single-line text also loses line breaks. */
function cleanStatic(s, multi) {
  let out = s.replace(/\r\n?|\u2028|\u2029/g, '\n').replace(CONTROL_CHARS, '')
  if (multi) return out.trim()
  // single-line: any run of whitespace (tabs, line breaks, repeated spaces) becomes one space;
  // `\s+` is linear, unlike patterns that mix `\s*` with other quantifiers
  return out.replace(/\s+/g, ' ').trim()
}

/** Cut `s` to `max` UTF-16 units, ending with an ellipsis, without splitting a surrogate pair. */
function clipText(s, max) {
  if (s.length <= max) return s
  let end = Math.max(0, max - 1)
  const c = s.charCodeAt(end - 1)
  if (c >= 0xd800 && c <= 0xdbff) end--
  return `${s.slice(0, end)}\u2026`
}

/** Plain cut (no ellipsis) for verbatim content such as code, html and expressions. */
function cutText(s, max) {
  if (s.length <= max) return s
  let end = max
  const c = s.charCodeAt(end - 1)
  if (c >= 0xd800 && c <= 0xdbff) end--
  return s.slice(0, end)
}

/** Optimal-string-alignment distance, capped (early exit when above `cap`). */
function editDistance(a, b, cap = 3) {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > cap) return cap + 1
  const rows = [new Array(b.length + 1), new Array(b.length + 1), new Array(b.length + 1)]
  for (let j = 0; j <= b.length; j++) rows[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    const cur = rows[i % 3]
    const prev = rows[(i + 2) % 3]
    const prev2 = rows[(i + 1) % 3]
    cur[0] = i
    let best = cur[0]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2] + 1)
      }
      cur[j] = v
      if (v < best) best = v
    }
    if (best > cap) return cap + 1
  }
  return rows[a.length % 3][b.length]
}

/** Closest candidate within `maxDist`, or undefined. */
function closest(word, candidates, maxDist) {
  let best
  let bestDist = maxDist + 1
  for (const c of candidates) {
    const d = editDistance(word, c, maxDist)
    if (d < bestDist) {
      best = c
      bestDist = d
    }
  }
  return best
}

/** Deterministic short hash (FNV-1a, base 36) used to keep sanitized ids distinct. */
function hash36(s) {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(36)
}

/** Strip leading/trailing underscores in linear time. */
function trimUnderscores(s) {
  let a = 0
  let b = s.length
  while (a < b && s[a] === '_') a++
  while (b > a && s[b - 1] === '_') b--
  return s.slice(a, b)
}

/**
 * Turn arbitrary text into a valid id (`[A-Za-z0-9_.:-]{1,64}`), deterministically, so the same
 * spelling used in a reference maps to the same id. Returns '' when nothing usable is left.
 */
function sanitizeId(input) {
  const s = String(input).trim()
  if (!s) return ''
  if (ID_PATTERN.test(s)) return s
  // only the head is cleaned (bounded work); the hash below still covers the whole text
  const head = s.slice(0, LIMITS.id * 2)
  let out = trimUnderscores(head.replace(/[^A-Za-z0-9_.:-]+/g, '_'))
  const lossy = /[^\u0000-\u007f]/.test(s)
  if (!out || lossy || s.length > LIMITS.id) {
    const tail = `_${hash36(s)}`
    out = `${out || 'x'}`.slice(0, LIMITS.id - tail.length) + tail
  }
  return out
}

/** Parse a number from a number or numeric string; undefined otherwise. */
function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
  if (typeof v !== 'string') return undefined
  const t = v.trim()
  if (t === '' || t.length > 40) return undefined
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(t)) return undefined
  const n = Number(t)
  return Number.isFinite(n) ? n : undefined
}

/** true/false from a boolean, 0/1 or common string spellings; undefined when unclear. */
function toBool(v) {
  if (typeof v === 'boolean') return v
  if (v === 1) return true
  if (v === 0) return false
  if (typeof v !== 'string') return undefined
  switch (v.trim().toLowerCase()) {
    case 'true':
    case 'yes':
    case 'on':
    case '1':
      return true
    case 'false':
    case 'no':
    case 'off':
    case '0':
      return false
    default:
      return undefined
  }
}

/** Text of a scalar (or a compact JSON of anything else) for text fields that must be strings. */
function scalarText(v) {
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (v === null || v === undefined) return ''
  if (Array.isArray(v) && v.every(isScalar)) return v.map(String).join(', ')
  try {
    return JSON.stringify(v) ?? ''
  } catch {
    return ''
  }
}

/**
 * If `s` is a JSON array/object serialised as text (`open` is "[" or "{"), parse it.
 * Never mistakes an expression (`{{ … }}`) for JSON. Returns undefined when not applicable.
 */
function parseNested(s, open) {
  if (typeof s !== 'string') return undefined
  const t = s.trim()
  if (t.length < 2 || t[0] !== open || (open === '{' && t[1] === '{')) return undefined
  if (t.length > LIMITS.maxSpecBytes) return undefined
  try {
    const v = JSON.parse(t)
    if (open === '[' ? Array.isArray(v) : isObj(v)) return v
  } catch {
    // not JSON: fall through
  }
  return undefined
}

/** Remove code fences, comments and trailing commas that LLMs add around JSON. */
function repairJson(text) {
  let s = text.replace(/^\uFEFF/, '').trim()
  const fence = /^```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)\n?```\s*$/.exec(s)
  if (fence) s = fence[1].trim()
  /** Copy `s`, letting `step` swallow tokens outside strings (it returns the new index or -1). */
  const scan = (src, step) => {
    let out = ''
    let inStr = false
    for (let i = 0; i < src.length; i++) {
      const c = src[i]
      if (inStr) {
        out += c
        if (c === '\\') {
          out += src[i + 1] ?? ''
          i++
        } else if (c === '"') inStr = false
        continue
      }
      if (c === '"') inStr = true
      else {
        const next = step(src, i)
        if (next >= 0) {
          i = next
          continue
        }
      }
      out += c
    }
    return out
  }
  const noComments = scan(s, (src, i) => {
    if (src[i] !== '/') return -1
    if (src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++
      return i
    }
    if (src[i + 1] === '*') {
      i += 2
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++
      return i + 1
    }
    return -1
  })
  return scan(noComments, (src, i) => {
    if (src[i] !== ',') return -1
    let j = i + 1
    while (j < src.length && /\s/.test(src[j])) j++
    return src[j] === '}' || src[j] === ']' ? i : -1
  })
}

// ---------------------------------------------------------------------------------------------
// Expression diagnostics (delegates to expr.js; never throws)
// ---------------------------------------------------------------------------------------------

const NO_CHECK = Object.freeze({ errors: [], identifiers: [] })

/** @returns {{ errors: string[], identifiers: string[] }} */
function checkTemplate(template) {
  try {
    const fn = expr.checkTemplate
    if (typeof fn !== 'function') return NO_CHECK
    const res = fn(template)
    return {
      errors: Array.isArray(res?.errors) ? res.errors.filter(isStr) : [],
      identifiers: Array.isArray(res?.identifiers) ? res.identifiers.filter(isStr) : [],
    }
  } catch {
    return NO_CHECK
  }
}

/** Names of the whitelisted expression functions (never reported as unknown variables). */
function functionNames() {
  try {
    return expr.FUNCTIONS && typeof expr.FUNCTIONS === 'object' ? expr.FUNCTIONS : {}
  } catch {
    return {}
  }
}

// ---------------------------------------------------------------------------------------------
// Context: issues, id registry, deferred checks
// ---------------------------------------------------------------------------------------------

class Ctx {
  /** @param {NormalizeOptions|undefined} options */
  constructor(options) {
    const opt = isObj(options) ? options : {}
    const pos = (v, d) => (isFiniteNum(v) && v > 0 ? Math.floor(v) : d)
    this.allowHtml = opt.allowHtml === true // fail closed: html blocks need an explicit true
    this.maxBlocks = pos(opt.maxBlocks, LIMITS.maxBlocks)
    this.maxSpecBytes = pos(opt.maxSpecBytes, LIMITS.maxSpecBytes)
    /** @type {Issue[]} */
    this.issues = []
    this.errorCount = 0
    this.warnCount = 0
    this.once = new Set()
    this.misspelt = 0
    this.misspeltLabels = new Set()
    this.blockCount = 0
    this.overflow = false
    this.depthReported = false
    /** explicit element ids → path of first use (blocks, items, rows, nodes) */
    this.ids = new Map()
    this.tabIds = new Map()
    this.autoBlocks = []
    this.autoItems = []
    /** sanitized board.state, used for the initial value of controls */
    this.state = {}
    /** variable names written by `set` maps (declared by use) */
    this.setKeys = new Set()
    /** [{ path, ids }] identifiers referenced by expressions, checked once all variables are known */
    this.exprUses = []
    /** selectable items flagged `selected: true` in the tab being built */
    this.flagged = []
    /** `select` targets of actions, checked once all ids are known */
    this.selectRefs = []
    /** per tab: { tab, index, flagged, links, selected, selectedPath } */
    this.tabMetas = []
    /** top-level `links` of a board that also has tabs */
    this.boardLinks = []
    /** sanitized ids that appear anywhere in the raw input (derived ids avoid them) */
    this.reserved = new Set()
  }

  error(path, message, hint) {
    this.errorCount++
    if (this.errorCount <= MAX_ERRORS) this.issues.push(mkIssue('error', path, message, hint))
  }

  warn(path, message, hint) {
    this.warnCount++
    if (this.warnCount <= MAX_WARNINGS) this.issues.push(mkIssue('warn', path, message, hint))
  }

  /** Warn once per `key` (used for repairs that would otherwise repeat for every block). */
  warnOnce(key, path, message, hint) {
    if (this.once.has(key)) return
    this.once.add(key)
    this.warn(path, message, hint)
  }

  errorOnce(key, path, message, hint) {
    if (this.once.has(key)) {
      this.errorCount++
      return
    }
    this.once.add(key)
    this.error(path, message, hint)
  }

  /** Check the `{{ }}` parts of a dynamic string and remember its identifiers. */
  expr(path, template) {
    const res = checkTemplate(template)
    for (const e of res.errors.slice(0, 3)) {
      this.warn(path, `expression error: ${short(e, 120)}`, 'the field shows \u2014 at runtime')
    }
    if (res.identifiers.length) this.exprUses.push({ path, ids: res.identifiers })
  }

  /**
   * Claim an explicit element id (sanitized when needed). Duplicates are errors.
   * @returns {string|undefined}
   */
  claimId(raw, path) {
    const id = this.cleanId(raw, `${path}.id`)
    if (id === undefined) return undefined
    if (this.ids.has(id)) {
      this.error(
        `${path}.id`,
        `duplicate id "${id}" (first used at ${this.ids.get(id)})`,
        'ids must be unique across the whole board, including tabs and nested blocks; rename one (e.g. "' +
          id +
          '2")',
      )
    } else this.ids.set(id, path)
    return id
  }

  /** Validate / sanitize an id value without registering it. */
  cleanId(raw, path) {
    let s
    if (typeof raw === 'string') s = raw.trim()
    else if (isFiniteNum(raw)) s = String(raw)
    else {
      this.warn(path, `id must be a string, got ${describe(raw)}; ignored`)
      return undefined
    }
    if (s === '') return undefined
    if (ID_PATTERN.test(s)) return s
    const fixed = sanitizeId(s)
    this.warn(
      path,
      `id ${q(s)} has characters outside A-Z a-z 0-9 _ . : - or is too long; using "${fixed}"`,
      'references to it are mapped the same way',
    )
    return fixed
  }

  /** Text field: coerce, clean, clip, check expressions. Returns undefined for empty/invalid. */
  text(v, path, { max = LIMITS.text, multi = false } = {}) {
    let s
    if (typeof v === 'string') s = v
    else if (typeof v === 'number' || typeof v === 'boolean') s = String(v)
    else if (Array.isArray(v) && v.length && v.every(isScalar)) {
      s = v.map(String).join(multi ? '\n' : ', ')
      this.warnOnce(
        `textarr:${path.replace(/\[\d+\]/g, '[]')}`,
        path,
        `expected text but got a list; joined with ${multi ? 'line breaks' : 'commas'}`,
        'pass one string',
      )
    } else {
      this.warn(path, `expected text, got ${describe(v)}; ignored`)
      return undefined
    }
    if (isDyn(s)) {
      if (s.length > max) {
        s = cutText(s, max)
        this.warn(path, `clipped to ${max} characters`)
      }
      this.expr(path, s)
      return s
    }
    let out = cleanStatic(s, multi)
    if (out.length > max) {
      out = clipText(out, max)
      this.warn(path, `text is longer than ${max} characters; clipped`)
    }
    return out === '' ? undefined : out
  }

  /** Verbatim content (code, html): control characters removed, never interpolated. */
  verbatim(v, path, max, { keepLeading = true } = {}) {
    let s
    if (typeof v === 'string') s = v
    else if (Array.isArray(v) && v.every(isScalar)) s = v.map(String).join('\n')
    else if (isScalar(v)) s = String(v)
    else {
      this.warn(path, `expected text, got ${describe(v)}; ignored`)
      return undefined
    }
    s = s.replace(/\r\n?|\u2028|\u2029/g, '\n').replace(CONTROL_CHARS, '')
    s = keepLeading ? s.replace(/^\n+/, '').trimEnd() : s.trim()
    if (s.length > max) {
      s = cutText(s, max)
      this.warn(path, `content is longer than ${max} characters; clipped`)
    }
    return s
  }

  /** Number field. */
  number(v, path, { min, max, int = false, def, field = 'value' } = {}) {
    const n0 = toNumber(v)
    if (n0 === undefined) {
      this.warn(path, `expected a number, got ${q(v)}${def !== undefined ? `; using ${def}` : ''}`)
      return def
    }
    if (typeof v === 'string') {
      this.warnOnce(
        `numstr:${field}`,
        path,
        `"${field}" was text ${q(v)}; read as the number ${n0}`,
        'use a JSON number',
      )
    }
    let n = int ? Math.round(n0) : n0
    if (min !== undefined && n < min) {
      this.warn(path, `${n} is below the minimum ${min}; using ${min}`)
      n = min
    }
    if (max !== undefined && n > max) {
      this.warn(path, `${n} is above the maximum ${max}; using ${max}`)
      n = max
    }
    return n
  }

  /** Boolean field (strict). */
  bool(v, path, def) {
    const b = toBool(v)
    if (b === undefined) {
      this.warn(path, `expected true or false, got ${q(v)}; using ${def}`)
      return def
    }
    if (typeof v !== 'boolean') {
      this.warnOnce(
        `boolstr:${path.replace(/\[\d+\]/g, '[]').replace(/^.*\./, '')}`,
        path,
        `${q(v)} read as ${b}; use a JSON boolean`,
      )
    }
    return b
  }

  /** boolean | expression field (`when`, `highlight`, `pulse`, `disabled`, …). */
  dynBool(v, path, def) {
    if (typeof v === 'boolean') return v
    if (typeof v === 'number') return v !== 0
    if (typeof v !== 'string') {
      this.warn(path, `expected true/false or an expression, got ${describe(v)}`)
      return def
    }
    if (isDyn(v)) {
      const s = cutText(v, LIMITS.send)
      this.expr(path, s)
      return s
    }
    const t = v.trim()
    const b = toBool(t)
    if (b !== undefined) {
      this.warnOnce(
        `boolstr:${path.replace(/\[\d+\]/g, '[]').replace(/^.*\./, '')}`,
        path,
        `${q(v)} read as ${b}; use a JSON boolean`,
      )
      return b
    }
    if (t === '') return def
    return this.bareExpr(t, path, def, 'true/false')
  }

  /** number | expression field (`progress.value`, `steps.current`). */
  dynNum(v, path, { def, int = false, field = 'value' } = {}) {
    if (isFiniteNum(v)) return int ? Math.round(v) : v
    if (typeof v !== 'string') {
      this.warn(path, `expected a number or an expression, got ${describe(v)}`)
      return def
    }
    if (isDyn(v)) {
      const s = cutText(v, LIMITS.send)
      this.expr(path, s)
      return s
    }
    const n = toNumber(v)
    if (n !== undefined) {
      this.warnOnce(
        `numstr:${field}`,
        path,
        `"${field}" was text ${q(v)}; read as the number ${n}`,
        'use a JSON number',
      )
      return int ? Math.round(n) : n
    }
    if (v.trim() === '') return def
    return this.bareExpr(v.trim(), path, def, 'a number')
  }

  /** A bare expression such as `step > 2` where `{{ }}` was forgotten: wrap it when it parses. */
  bareExpr(t, path, def, expected) {
    if (t.length <= LIMITS.expressionChars) {
      const wrapped = `{{ ${t} }}`
      const res = checkTemplate(wrapped)
      if (res.errors.length === 0 && /[A-Za-z_(]/.test(t)) {
        this.warnOnce(
          `bare:${path.replace(/\[\d+\]/g, '[]').replace(/^.*\./, '')}`,
          path,
          `${q(t)} is not ${expected}; treated as the expression ${q(wrapped, 60)}`,
          'write expressions inside {{ }}',
        )
        if (res.identifiers.length) this.exprUses.push({ path, ids: res.identifiers })
        return wrapped
      }
    }
    this.warn(
      path,
      `could not read ${q(t)} as ${expected} or an expression${def !== undefined ? `; using ${def}` : ''}`,
    )
    return def
  }
}

function mkIssue(level, path, message, hint) {
  const issue = { level, path: path || '', message }
  if (hint) issue.hint = hint
  return issue
}

/** Join a parent path and a key. */
const join = (base, key) => (base ? `${base}.${key}` : key)

// ---------------------------------------------------------------------------------------------
// Typed value helpers
// ---------------------------------------------------------------------------------------------

/** Own-property lookup in an alias table (never reaches Object.prototype). */
function lookup(table, key) {
  return hasOwn(table, key) ? table[key] : undefined
}

/** Alias lookup trying the lower-cased and the compact (`-`/`_`-free) spelling. */
function lookupAlias(table, s) {
  const low = s.toLowerCase()
  return lookup(table, low) ?? lookup(table, canon(low))
}

/** Enum field with case-insensitive match and aliases. */
function enumValue(ctx, v, path, list, def, aliases) {
  const s =
    typeof v === 'string' ? v.trim() : isFiniteNum(v) || typeof v === 'boolean' ? String(v) : ''
  if (s) {
    const low = s.toLowerCase()
    for (const item of list) if (item.toLowerCase() === low) return item
    const alias = aliases ? lookupAlias(aliases, s) : undefined
    if (alias !== undefined) {
      ctx.warnOnce(
        `enum:${path.replace(/\[\d+\]/g, '[]').replace(/^.*\./, '')}:${low}`,
        path,
        `${q(s)} is not a valid value; read as "${alias}"`,
        `valid: ${list.join(', ')}`,
      )
      return alias
    }
  }
  ctx.warn(
    path,
    `unknown value ${q(v)}${def !== undefined ? `; using "${def}"` : '; ignored'}`,
    `valid: ${list.join(', ')}`,
  )
  return def
}

/** Tone field: canonical tones, documented aliases, the `@accent` literal; unknown → default. */
function toneValue(ctx, v, path, def) {
  if (typeof v !== 'string') {
    ctx.warn(
      path,
      `tone must be text, got ${describe(v)}${def !== undefined ? `; using "${def}"` : ''}`,
    )
    return def
  }
  const s = v.trim().toLowerCase()
  if (TONES.includes(s)) return s
  if (s === ACCENT_TONE) return ACCENT_TONE
  const alias = lookup(TONE_ALIASES, s)
  if (alias !== undefined) return alias
  const extra = lookup(TONE_EXTRA, s)
  if (extra !== undefined) {
    ctx.warnOnce(
      `tone:${s}`,
      path,
      `tone "${s}" is not a tone; read as "${extra}"`,
      `tones: ${TONES.join(', ')}`,
    )
    return extra
  }
  ctx.warn(
    path,
    `unknown tone ${q(v)}${def !== undefined ? `; using "${def}"` : '; ignored'}`,
    `tones: ${TONES.join(', ')} (aliases: ok, warn, error, info, muted, accent)`,
  )
  return def
}

const hasNonAscii = (s) => /[^\u0000-\u007f]/.test(s)

/** Icon field: built-in name (case-insensitive), a short emoji, or a known synonym. */
function iconValue(ctx, v, path) {
  if (typeof v !== 'string') {
    ctx.warn(path, `icon must be text, got ${describe(v)}; ignored`)
    return undefined
  }
  const s = v.trim()
  if (!s) return undefined
  const low = s.toLowerCase()
  if (ICON_NAMES.includes(low)) return low
  if (Array.from(s).length <= MAX_ICON_CODEPOINTS && hasNonAscii(s) && !/[A-Za-z]/.test(s)) {
    return s.replace(CONTROL_CHARS, '')
  }
  const alias = lookup(ICON_ALIASES, low)
  if (alias !== undefined) {
    ctx.warnOnce(
      `icon:${low}`,
      path,
      `icon "${s}" is not built in; using "${alias}"`,
      `icons: ${ICON_NAMES.join(', ')}`,
    )
    return alias
  }
  ctx.warn(path, `unknown icon ${q(s)} dropped`, `use an emoji or one of: ${ICON_NAMES.join(', ')}`)
  return undefined
}

/**
 * Array field helper: accepts an array, a JSON array in a string, or a single object (wrapped).
 * @returns {{ list: any[], path: string } | undefined}
 */
function arrayValue(ctx, v, path, name, max) {
  let list = v
  if (typeof list === 'string') {
    const parsed = parseNested(list, '[')
    if (parsed === undefined) {
      ctx.warn(path, `expected a list for "${name}", got text ${q(list, 30)}; ignored`)
      return undefined
    }
    ctx.warnOnce(
      `json:${name}`,
      path,
      `"${name}" was a JSON string; parsed it into a list`,
      'pass real JSON arrays, not strings',
    )
    list = parsed
  }
  if (!Array.isArray(list)) {
    if (isObj(list)) {
      ctx.warnOnce(
        `wrap:${name}`,
        path,
        `"${name}" should be a list but is a single object; wrapped it in a list`,
        `use [ … ]`,
      )
      list = [list]
    } else {
      ctx.warn(path, `expected a list for "${name}", got ${describe(list)}; ignored`)
      return undefined
    }
  }
  if (max !== undefined && list.length > max) {
    ctx.warn(path, `${list.length} entries in "${name}"; only the first ${max} are kept`)
    list = list.slice(0, max)
  }
  return { list, path }
}

/** Object field helper: accepts an object or a JSON object in a string. */
function objectValue(ctx, v, path, name) {
  let o = v
  if (typeof o === 'string') {
    const parsed = parseNested(o, '{')
    if (parsed === undefined) {
      ctx.warn(path, `expected an object for "${name}", got text ${q(o, 30)}; ignored`)
      return undefined
    }
    ctx.warnOnce(
      `json:${name}`,
      path,
      `"${name}" was a JSON string; parsed it into an object`,
      'pass real JSON objects, not strings',
    )
    o = parsed
  }
  if (!isObj(o)) {
    ctx.warn(path, `expected an object for "${name}", got ${describe(o)}; ignored`)
    return undefined
  }
  return { obj: o, path }
}

/** An item that may be an object or a JSON string holding one. */
function asObject(ctx, raw, path) {
  if (typeof raw === 'string') {
    const parsed = parseNested(raw, '{')
    if (parsed !== undefined) {
      ctx.warnOnce(
        'json:item',
        path,
        'an entry was a JSON string; parsed it',
        'pass objects, not strings',
      )
      return parsed
    }
  }
  return isObj(raw) ? raw : undefined
}

// ---------------------------------------------------------------------------------------------
// Fields: tolerant reader over one raw object
// ---------------------------------------------------------------------------------------------

/**
 * Reads fields of one raw object. Keys match case-insensitively and ignoring `-`/`_`, aliases are
 * tried in order (a hit on an alias is reported once), and every name asked for is remembered so
 * `finish()` can point out obviously misspelt leftovers.
 */
class Fields {
  constructor(ctx, obj, path, label) {
    this.ctx = ctx
    this.o = obj
    this.path = path
    this.label = label
    /** canonical key → actual key (first spelling wins) */
    this.map = new Map()
    /** canonical name → display name, for everything the reader asked about */
    this.known = new Map()
    for (const k of Object.keys(obj)) {
      const c = canon(k)
      if (!this.map.has(c)) this.map.set(c, k)
    }
  }

  fp(name) {
    return join(this.path, name)
  }

  /**
   * First present value among `names` (priority order). `pred` lets a name be skipped when its
   * value has the wrong shape (e.g. `content` as text vs. `content` as blocks).
   * @returns {{ v: any, key: string, name: string, path: string } | undefined}
   */
  find(names, pred) {
    const list = typeof names === 'string' ? [names] : names
    let hit
    for (let i = 0; i < list.length; i++) {
      const c = canon(list[i])
      if (!this.known.has(c)) this.known.set(c, list[i])
      if (hit) continue
      const key = this.map.get(c)
      if (key === undefined) continue
      const v = this.o[key]
      if (v === null || v === undefined) continue
      if (pred && !pred(v)) continue
      hit = { v, key, name: list[0], path: this.fp(key), alias: i > 0 }
    }
    if (hit && hit.alias) {
      this.ctx.warnOnce(
        `alias:${this.label}:${canon(hit.key)}`,
        hit.path,
        `"${hit.key}" is not a ${this.label} field; read as "${hit.name}"`,
        `use "${hit.name}"`,
      )
    }
    return hit
  }

  has(names) {
    const list = typeof names === 'string' ? [names] : names
    return list.some((n) => this.map.has(canon(n)))
  }

  /** Text field (rich or plain). */
  str(names, opts = {}) {
    const hit = this.find(names, opts.pred)
    if (!hit) return opts.def
    const out = this.ctx.text(hit.v, hit.path, opts)
    return out === undefined ? opts.def : out
  }

  /** Verbatim text (code / html). */
  verbatim(names, max, opts) {
    const hit = this.find(names)
    if (!hit) return undefined
    return this.ctx.verbatim(hit.v, hit.path, max, opts)
  }

  num(names, opts = {}) {
    const hit = this.find(names)
    if (!hit) return opts.def
    return this.ctx.number(hit.v, hit.path, { ...opts, field: hit.name })
  }

  bool(names, def) {
    const hit = this.find(names)
    return hit ? this.ctx.bool(hit.v, hit.path, def) : def
  }

  dynBool(names, def) {
    const hit = this.find(names)
    return hit ? this.ctx.dynBool(hit.v, hit.path, def) : def
  }

  dynNum(names, opts = {}) {
    const hit = this.find(names)
    return hit ? this.ctx.dynNum(hit.v, hit.path, { ...opts, field: hit.name }) : opts.def
  }

  enumOf(names, list, def, aliases) {
    const hit = this.find(names)
    return hit ? enumValue(this.ctx, hit.v, hit.path, list, def, aliases) : def
  }

  tone(names, def) {
    const hit = this.find(names)
    return hit ? toneValue(this.ctx, hit.v, hit.path, def) : def
  }

  icon(names = ['icon']) {
    const hit = this.find(names)
    return hit ? iconValue(this.ctx, hit.v, hit.path) : undefined
  }

  arr(names, { max, pred } = {}) {
    const hit = this.find(names, pred)
    return hit ? arrayValue(this.ctx, hit.v, hit.path, hit.name, max) : undefined
  }

  obj(names) {
    const hit = this.find(names)
    return hit ? objectValue(this.ctx, hit.v, hit.path, hit.name) : undefined
  }

  /** Point out (a few) obviously misspelt unknown fields; everything else unknown is dropped silently. */
  finish() {
    const ctx = this.ctx
    if (ctx.misspelt >= MAX_MISSPELT || ctx.misspeltLabels.has(this.label)) return
    const candidates = [...this.known.keys()].filter((k) => k.length >= 4)
    let examined = 0
    for (const key of this.map.values()) {
      const c = canon(key)
      if (this.known.has(c) || INTERNAL_KEYS.has(key) || c.length < 4 || c.length > 40) continue
      if (++examined > 60) return
      const near = closest(c, candidates, c.length >= 8 ? 2 : 1)
      if (near === undefined) continue
      ctx.misspelt++
      ctx.misspeltLabels.add(this.label)
      ctx.warn(
        join(this.path, key),
        `unknown ${this.label} field "${key}" ignored; did you mean "${this.known.get(near)}"?`,
      )
      return
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Blocks: recursion core
// ---------------------------------------------------------------------------------------------

const TYPE_LIST = BLOCK_TYPES.join(', ')
const NO_PRESET = Object.freeze({})

/** Values accepted as "a list of blocks" (as opposed to text) for ambiguous aliases such as `content`. */
const looksLikeBlocks = (v) =>
  typeof v === 'string' ? parseNested(v, '[') !== undefined : !isScalar(v)
const looksLikeText = (v) => isScalar(v) || (Array.isArray(v) && v.length > 0 && v.every(isScalar))

/** Normalize each entry of a block list; invalid entries are reported (errors) and skipped. */
function normBlocks(ctx, list, path, depth) {
  const out = []
  for (let i = 0; i < list.length; i++) {
    const block = normBlock(ctx, list[i], `${path}[${i}]`, depth)
    if (block) out.push(block)
  }
  return out
}

/** Read a block-list field and normalize its blocks (at nesting level `depth`). */
function blocksField(ctx, f, names, depth, max, pred = looksLikeBlocks) {
  const hit = f.arr(names, { max, pred })
  return hit ? normBlocks(ctx, hit.list, hit.path, depth) : []
}

/** Resolve `type` (exact, case-insensitive or alias). Reports an error for unknown types. */
function resolveType(ctx, hit) {
  if (typeof hit.v !== 'string') {
    ctx.error(
      hit.path,
      `block "type" must be text, got ${describe(hit.v)}`,
      `valid types: ${TYPE_LIST}`,
    )
    return undefined
  }
  const given = hit.v.trim()
  const key = canon(given)
  if (BLOCK_TYPES.includes(key)) {
    if (given !== key) {
      ctx.warnOnce(
        `typecase:${given}`,
        hit.path,
        `type "${given}" read as "${key}"; types are lower-case`,
      )
    }
    return { type: key, preset: NO_PRESET }
  }
  const alias = lookup(TYPE_ALIASES, key)
  if (alias) {
    ctx.warnOnce(
      `type:${key}`,
      hit.path,
      `type "${given}" is an alias; use "${alias[0]}"${alias[1]?.level ? ` with "level": ${alias[1].level}` : ''}`,
    )
    return { type: alias[0], preset: alias[1] ?? NO_PRESET }
  }
  const near = closest(key, [...BLOCK_TYPES, ...Object.keys(TYPE_ALIASES)], 2)
  ctx.error(
    hit.path,
    `unknown block type ${q(given)}${near ? ` (did you mean "${near}"?)` : ''}`,
    `valid types: ${TYPE_LIST}`,
  )
  return undefined
}

/** `my-slider` → `my_slider`: a suggestion for an invalid variable name. */
function suggestVariable(id) {
  const s =
    trimUnderscores(
      String(id)
        .slice(0, LIMITS.id * 2)
        .replace(/[^A-Za-z0-9_]+/g, '_'),
    ) || 'value'
  return /^[A-Za-z_]/.test(s) ? s.slice(0, LIMITS.id) : `_${s}`.slice(0, LIMITS.id)
}

/** The id of a control block is a variable name: required, strict, unique. */
function controlId(ctx, hit, path, type) {
  if (!hit) {
    ctx.error(
      path,
      `${type} needs an "id": it names the variable the control writes`,
      `e.g. {"type":"${type}","id":"replicas"}; ids use letters, digits and _ (no dashes)`,
    )
    return undefined
  }
  if (typeof hit.v !== 'string' && !isFiniteNum(hit.v)) {
    ctx.error(hit.path, `${type} id must be text, got ${describe(hit.v)}`, 'e.g. "replicas"')
    return undefined
  }
  const id = String(hit.v).trim()
  if (!VARIABLE_PATTERN.test(id) || FORBIDDEN_VARIABLES.has(id)) {
    ctx.error(
      hit.path,
      `${type} id ${q(id)} is not a valid variable name`,
      `use letters, digits and _ only, starting with a letter or _ (e.g. "${suggestVariable(id)}"); expressions refer to it as {{ ${suggestVariable(id)} }}`,
    )
    return undefined
  }
  if (RESERVED_VARIABLES.includes(id)) {
    ctx.error(
      hit.path,
      `"${id}" is reserved by the board (selected, tab, tabIndex)`,
      'choose another id',
    )
    return undefined
  }
  if (ctx.ids.has(id)) {
    ctx.error(
      hit.path,
      `duplicate id "${id}" (first used at ${ctx.ids.get(id)})`,
      'ids must be unique across the whole board; rename one',
    )
    return id
  }
  ctx.ids.set(id, path)
  return id
}

/**
 * Normalize one block. Returns null (after recording an error) when the block is unusable.
 * `depth` is the nesting level of this block (1 = top level of a tab).
 */
function normBlock(ctx, raw, path, depth) {
  if (ctx.overflow) return null
  if (typeof raw === 'string') {
    const parsed = parseNested(raw, '{')
    if (parsed !== undefined) {
      ctx.warnOnce(
        'json:block',
        path,
        'a block was a JSON string; parsed it',
        'pass objects, not strings',
      )
      raw = parsed
    }
  }
  if (!isObj(raw)) {
    ctx.error(
      path,
      `a block must be an object like {"type": "card", …}, got ${describe(raw)}`,
      `valid types: ${TYPE_LIST}`,
    )
    return null
  }
  const f = new Fields(ctx, raw, path, 'block')
  const typeHit = f.find(['type'])
  if (!typeHit) {
    ctx.error(path, 'block has no "type"', `set "type" to one of: ${TYPE_LIST}`)
    return null
  }
  const resolved = resolveType(ctx, typeHit)
  if (!resolved) return null
  const { type, preset } = resolved
  f.label = type
  if (depth > LIMITS.maxDepth) {
    ctx.errorOnce(
      'depth',
      path,
      `blocks are nested more than ${LIMITS.maxDepth} levels deep`,
      'flatten the layout: fewer nested cards/stacks',
    )
    return null
  }
  ctx.blockCount++
  if (ctx.blockCount > ctx.maxBlocks) {
    ctx.overflow = true
    ctx.error(
      path,
      `too many blocks: the limit is ${ctx.maxBlocks}`,
      'merge content: use table / list / kv rows instead of one block per line',
    )
    return null
  }
  if (type === 'html' && !ctx.allowHtml) {
    ctx.error(
      path,
      'html blocks are disabled in this configuration (allowHtml is false)',
      'use declarative blocks (card, chart, diagram, …) or remove the block',
    )
    return null
  }

  const out = { type, id: '', _path: '' }
  let valid = true
  const idHit = f.find(['id'])
  if (CONTROL_TYPES.includes(type)) {
    const id = controlId(ctx, idHit, path, type)
    if (id === undefined) valid = false
    else out.id = id
  } else if (idHit) {
    const id = ctx.claimId(idHit.v, path)
    if (id !== undefined) out.id = id
  }
  if (!out.id && valid) ctx.autoBlocks.push(out)

  const when = f.dynBool(['when', 'if', 'visible', 'show'], undefined)
  if (when === false) {
    ctx.warn(
      `${path}.when`,
      'block is hidden because "when" is the constant false',
      'use an expression such as "{{ step > 1 }}"',
    )
  }
  if (when !== undefined && when !== true) out.when = when
  put(
    out,
    'grow',
    f.num(['grow', 'flex', 'weight'], { min: LIMITS.growWeight[0], max: LIMITS.growWeight[1] }),
  )
  put(out, 'span', f.num(['span', 'colspan'], { min: 1, max: 6, int: true }))

  const ok = BLOCKS[type](ctx, f, out, path, depth, preset)
  f.finish()
  return valid && ok !== false ? out : null
}

// ---------------------------------------------------------------------------------------------
// Details, selectable items
// ---------------------------------------------------------------------------------------------

/**
 * Normalize a `detail` value (string | object | list of blocks). `depth` is the nesting level of
 * the blocks it contains. Returns undefined when it ends up empty.
 */
function normDetail(ctx, v, path, depth) {
  if (typeof v === 'string') {
    const parsed = parseNested(v, '{') ?? parseNested(v, '[')
    if (parsed !== undefined) {
      ctx.warnOnce(
        'json:detail',
        path,
        'detail was a JSON string; parsed it',
        'pass real JSON for detail',
      )
      v = parsed
    }
  }
  if (isScalar(v)) {
    const text = ctx.text(v, path, { max: LIMITS.detailText, multi: true })
    return text === undefined ? undefined : { text }
  }
  if (Array.isArray(v)) {
    ctx.warnOnce(
      'detail:list',
      path,
      'detail was a list; read as {"blocks": [...]}',
      'use {"text": …} or {"blocks": […]}',
    )
    v = { blocks: v }
  }
  if (!isObj(v)) {
    ctx.warn(path, `detail must be text or an object, got ${describe(v)}; ignored`)
    return undefined
  }
  const f = new Fields(ctx, v, path, 'detail')
  const out = {}
  put(out, 'title', f.str(['title', 'name', 'heading'], { max: LIMITS.cardTitle }))
  put(out, 'meta', f.str(['meta', 'subtitle', 'info'], { max: LIMITS.cardTitle }))
  put(
    out,
    'text',
    f.str(['text', 'content', 'body', 'description', 'desc', 'markdown'], {
      max: LIMITS.detailText,
      multi: true,
      pred: looksLikeText,
    }),
  )
  const blocks = blocksField(
    ctx,
    f,
    ['blocks', 'children', 'items', 'content'],
    depth,
    LIMITS.detailBlocks,
  )
  if (blocks.length) out.blocks = blocks
  f.finish()
  if (!Object.keys(out).length) {
    ctx.warn(path, 'detail is empty; the item is not selectable')
    return undefined
  }
  return out
}

/**
 * Shared handling of `detail`, `id` and `selected` for everything that can be selected: cards
 * (`isBlock`, id already assigned) and items (list items, rows, chips, steps, nodes).
 * Items with a detail always end up with an id; items without one keep only an explicit id.
 * `depth` is the nesting level for blocks inside the detail.
 */
function readSelectable(ctx, f, out, path, depth, isBlock) {
  if (!isBlock && out.id === undefined) {
    const idHit = f.find(['id'])
    const id = idHit ? ctx.claimId(idHit.v, path) : undefined
    if (id !== undefined) out.id = id
  }
  const dHit = f.find(['detail', 'details'])
  const detail = dHit ? normDetail(ctx, dHit.v, dHit.path, depth) : undefined
  if (detail) {
    if (!isBlock && !out.id) {
      out.id = ''
      ctx.autoItems.push(out)
    }
    out.detail = detail
  }
  const sHit = f.find(['selected'])
  if (sHit && ctx.bool(sHit.v, sHit.path, false)) {
    if (!detail)
      ctx.warn(
        sHit.path,
        'selected needs a detail (only items with a detail can be selected); ignored',
      )
    else ctx.flagged.push({ obj: out, card: isBlock, path })
  }
  return detail
}

// ---------------------------------------------------------------------------------------------
// Links and edges
// ---------------------------------------------------------------------------------------------

const EDGE_STRING = /^\s*(.+?)\s*(<?[-=]{1,3}>|\u2192|\u2194)\s*(.+?)(?:\s*:\s+(.+))?\s*$/

/** "a -> b: label" style edge. */
function parseEdgeString(s) {
  // edge texts are short; the length guard keeps the lazy pattern from backtracking on huge input
  const m = s.length <= 300 ? EDGE_STRING.exec(s) : null
  if (!m) return undefined
  const both = m[2].startsWith('<') || m[2] === '\u2194'
  return { from: m[1], to: m[3], label: m[4], arrow: both ? 'both' : undefined }
}

/**
 * Shape-normalize one link / diagram edge (endpoints are validated later, once ids are known).
 * @returns {object|undefined}
 */
function normEdge(ctx, raw, path, isLink) {
  const what = isLink ? 'link' : 'edge'
  let fromRaw
  let toRaw
  let labelRaw
  let arrowFromText
  let f
  if (typeof raw === 'string') {
    const parsedObj = parseNested(raw, '{')
    if (parsedObj !== undefined) return normEdge(ctx, parsedObj, path, isLink)
    const p = parseEdgeString(raw)
    if (!p) {
      ctx.warn(
        path,
        `${what} ${q(raw, 50)} is not understood; skipped`,
        `use {"from": "a", "to": "b"} or "a -> b"`,
      )
      return undefined
    }
    ctx.warnOnce(
      `${what}str`,
      path,
      `${what} given as text; read "${short(raw, 40)}" as from/to`,
      `use {"from": "a", "to": "b"}`,
    )
    fromRaw = p.from
    toRaw = p.to
    labelRaw = p.label
    arrowFromText = p.arrow
    f = new Fields(ctx, {}, path, what)
  } else if (Array.isArray(raw)) {
    ;[fromRaw, toRaw, labelRaw] = raw
    ctx.warnOnce(
      `${what}arr`,
      path,
      `${what} given as a list; read as [from, to, label]`,
      `use {"from": "a", "to": "b"}`,
    )
    f = new Fields(ctx, {}, path, what)
  } else if (isObj(raw)) {
    f = new Fields(ctx, raw, path, what)
    fromRaw = f.find(['from', 'source', 'src', 'start', 'a'])?.v
    toRaw = f.find(['to', 'target', 'dst', 'end', 'b'])?.v
  } else {
    ctx.warn(path, `${what} must be an object, got ${describe(raw)}; skipped`)
    return undefined
  }
  const endpoint = (v) => (isScalar(v) ? String(v).trim() : '')
  const from = endpoint(fromRaw)
  const to = endpoint(toRaw)
  if (!from || !to) {
    ctx.warn(path, `${what} needs "from" and "to"; skipped`, `{"from": "a", "to": "b"}`)
    return undefined
  }
  const out = { from, to }
  const labelHit = isObj(raw) ? f.find(['label', 'text', 'name', 'title']) : undefined
  const label = labelHit
    ? ctx.text(labelHit.v, labelHit.path, { max: LIMITS.edgeLabel })
    : labelRaw !== undefined && labelRaw !== null
      ? ctx.text(labelRaw, `${path}.label`, { max: LIMITS.edgeLabel })
      : undefined
  put(out, 'label', label)
  let style = f.enumOf(['style', 'line', 'stroke'], ENUMS.edgeStyle, undefined, EDGE_STYLE_ALIASES)
  if (style === undefined) {
    if (f.bool('dashed', false)) style = 'dashed'
    else if (f.bool('dotted', false)) style = 'dotted'
  }
  out.style = style ?? 'solid'
  out.animated = f.bool(['animated', 'animate', 'flow', 'moving'], false)
  const both = f.bool('bidirectional', false)
  out.arrow =
    f.enumOf(['arrow', 'arrows', 'arrowhead'], ENUMS.edgeArrow, undefined, ARROW_ALIASES) ??
    (both || arrowFromText === 'both' ? 'both' : 'end')
  put(out, 'tone', f.tone(['tone', 'color']))
  if (isLink)
    out.curve = f.enumOf('curve', ENUMS.linkCurve, 'smooth', {
      curved: 'smooth',
      bezier: 'smooth',
      line: 'straight',
    })
  f.finish()
  return out
}

/** Read a links array into shape-normalized (not yet validated) links. */
function readLinks(ctx, hit, max = LIMITS.linksPerTab) {
  if (!hit) return []
  const links = []
  hit.list.forEach((raw, i) => {
    const link = normEdge(ctx, raw, `${hit.path}[${i}]`, true)
    if (link) links.push({ ...link, _at: `${hit.path}[${i}]` })
  })
  if (links.length > max) {
    ctx.warn(hit.path, `${links.length} links; only the first ${max} are kept`)
    links.length = max
  }
  return links
}

/** A set/assign map (`{ "replicas": 3 }`) for actions and chips; keys are variable names. */
function readSet(ctx, hit) {
  if (!hit) return undefined
  const o = objectValue(ctx, hit.v, hit.path, hit.name)
  if (!o) return undefined
  const out = {}
  let n = 0
  for (const key of Object.keys(o.obj)) {
    const at = `${o.path}.${key}`
    if (
      !VARIABLE_PATTERN.test(key) ||
      FORBIDDEN_VARIABLES.has(key) ||
      RESERVED_VARIABLES.includes(key)
    ) {
      ctx.warn(
        at,
        `"${key}" is not a settable variable name (letters, digits, _; not selected/tab/tabIndex); dropped`,
      )
      continue
    }
    if (++n > LIMITS.stateKeys) {
      ctx.warn(o.path, `more than ${LIMITS.stateKeys} variables; extra ones dropped`)
      break
    }
    const v = o.obj[key]
    let value
    if (typeof v === 'string') value = ctx.text(v, at, { max: LIMITS.send, multi: true }) ?? ''
    else if (isFiniteNum(v) || typeof v === 'boolean') value = v
    else if (Array.isArray(v) && v.every(isScalar))
      value = v.slice(0, LIMITS.stateArray).map((x) => cutText(String(x), LIMITS.label))
    else {
      ctx.warn(
        at,
        `value must be text, a number, a boolean or a list of text; got ${describe(v)}; dropped`,
      )
      continue
    }
    out[key] = value
    ctx.setKeys.add(key)
  }
  return Object.keys(out).length ? out : undefined
}

// ---------------------------------------------------------------------------------------------
// Layout blocks
// ---------------------------------------------------------------------------------------------

/** `gap`: sm | md | lg (a pixel number is mapped to the nearest step). */
function gapOf(ctx, f) {
  const hit = f.find('gap')
  if (!hit) return 'md'
  let v = hit.v
  if (isFiniteNum(v)) {
    v = v <= 8 ? 'sm' : v <= 16 ? 'md' : 'lg'
    ctx.warnOnce(
      'gap:number',
      hit.path,
      `"gap" is a step, not pixels; read as "${v}"`,
      'sm | md | lg',
    )
  }
  return enumValue(ctx, v, hit.path, ENUMS.gap, 'md', GAP_ALIASES)
}

function stackBlock(ctx, f, out, path, depth) {
  out.gap = gapOf(ctx, f)
  out.align = f.enumOf('align', ENUMS.align, 'stretch', ALIGN_ALIASES)
  out.children = blocksField(
    ctx,
    f,
    ['children', 'items', 'blocks', 'content'],
    depth + 1,
    LIMITS.stackChildren,
  )
  if (!out.children.length) ctx.warn(path, 'stack has no children')
}

function rowBlock(ctx, f, out, path, depth) {
  out.gap = gapOf(ctx, f)
  out.align = f.enumOf('align', ENUMS.align, 'stretch', ALIGN_ALIASES)
  out.justify = f.enumOf(['justify', 'justifyContent'], ENUMS.justify, 'start', JUSTIFY_ALIASES)
  out.wrap = f.bool('wrap', true)
  out.children = blocksField(
    ctx,
    f,
    ['children', 'items', 'blocks', 'content'],
    depth + 1,
    LIMITS.rowChildren,
  )
  if (!out.children.length) ctx.warn(path, 'row has no children')
}

function gridBlock(ctx, f, out, path, depth) {
  const hit = f.find(['cols', 'columns', 'columnCount'])
  let cols = 'auto'
  if (hit && !(typeof hit.v === 'string' && hit.v.trim().toLowerCase() === 'auto')) {
    cols = ctx.number(hit.v, hit.path, { min: 1, max: 6, int: true, field: 'cols' }) ?? 'auto'
  }
  out.cols = cols
  out.min = f.num(['min', 'minWidth', 'minColWidth'], {
    min: LIMITS.gridMin[0],
    max: LIMITS.gridMin[1],
    int: true,
    def: 200,
  })
  out.gap = gapOf(ctx, f)
  out.children = blocksField(
    ctx,
    f,
    ['children', 'items', 'blocks', 'content'],
    depth + 1,
    LIMITS.gridChildren,
  )
  if (!out.children.length) ctx.warn(path, 'grid has no children')
}

function columnsBlock(ctx, f, out, path, depth) {
  const hit = f.arr(['columns', 'cols', 'children', 'items'], { max: LIMITS.columns })
  const columns = []
  const wrapperWeights = []
  if (hit) {
    hit.list.forEach((entry, i) => {
      const at = `${hit.path}[${i}]`
      let e = entry
      if (typeof e === 'string') {
        const parsed = parseNested(e, '[') ?? parseNested(e, '{')
        if (parsed !== undefined) {
          ctx.warnOnce('json:column', at, 'a column was a JSON string; parsed it', 'pass real JSON')
          e = parsed
        }
      }
      let list
      let listPath = at
      let weight
      if (Array.isArray(e)) list = e
      else if (isObj(e)) {
        const wf = new Fields(ctx, e, at, 'column')
        if (wf.has('type')) {
          ctx.warnOnce(
            'columns:single',
            at,
            'a column was a single block; wrapped it in a list',
            '"columns" is a list of lists of blocks: [[block, block], [block]]',
          )
          list = [e]
        } else {
          const bh = wf.arr(['blocks', 'children', 'items', 'content'], {
            max: LIMITS.columnBlocks,
          })
          if (bh) {
            ctx.warnOnce(
              'columns:unwrap',
              at,
              'a column was an object with blocks; use a plain list of blocks',
              '"columns": [[block, …], [block, …]]',
            )
            list = bh.list
            listPath = bh.path
          }
          weight = wf.num(['weight', 'grow', 'flex', 'width', 'size'], {
            min: LIMITS.columnWeight[0],
            max: LIMITS.columnWeight[1],
          })
          wf.finish()
        }
      }
      if (!list) {
        ctx.warn(at, `a column must be a list of blocks, got ${describe(e)}; skipped`)
        return
      }
      if (list.length > LIMITS.columnBlocks) {
        ctx.warn(
          listPath,
          `${list.length} blocks in a column; only the first ${LIMITS.columnBlocks} are kept`,
        )
        list = list.slice(0, LIMITS.columnBlocks)
      }
      const blocks = normBlocks(ctx, list, listPath, depth + 1)
      if (!blocks.length) ctx.warn(at, 'column is empty')
      columns.push(blocks)
      wrapperWeights.push(weight)
    })
  }
  if (!columns.length) {
    ctx.error(
      hit ? hit.path : `${path}.columns`,
      'columns block has no columns',
      '"columns": [[block, …], [block, …]] — each inner list is one column',
    )
    return false
  }
  out.columns = columns
  const wHit = f.arr(['weights', 'widths', 'ratios'])
  let weights
  if (wHit) {
    weights = wHit.list.map((w, i) =>
      ctx.number(w, `${wHit.path}[${i}]`, {
        min: LIMITS.columnWeight[0],
        max: LIMITS.columnWeight[1],
        def: 1,
        field: 'weights',
      }),
    )
    if (weights.length !== columns.length) {
      ctx.warn(
        wHit.path,
        `${weights.length} weights for ${columns.length} columns; extra weights are ignored and missing ones are 1`,
      )
      weights = columns.map((_, i) => weights[i] ?? 1)
    }
  } else if (wrapperWeights.some((w) => w !== undefined)) {
    weights = columns.map((_, i) => wrapperWeights[i] ?? 1)
  } else weights = columns.map(() => 1)
  out.weights = weights
  out.gap = gapOf(ctx, f)
  return true
}

// ---------------------------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------------------------

/** `status`: ok | warn | error | running | idle, or an expression. */
function statusValue(ctx, v, path) {
  if (typeof v === 'string' && isDyn(v)) {
    const s = cutText(v, LIMITS.send)
    ctx.expr(path, s)
    return s
  }
  return enumValue(ctx, v, path, ENUMS.status, undefined, STATUS_ALIASES)
}

function cardBlock(ctx, f, out, path, depth, preset) {
  put(out, 'title', f.str(['title', 'name', 'heading', 'label'], { max: LIMITS.cardTitle }))
  put(out, 'subtitle', f.str(['subtitle', 'sub', 'caption'], { max: LIMITS.cardSubtitle }))
  put(
    out,
    'text',
    f.str(['text', 'description', 'desc', 'body', 'content', 'message'], {
      max: LIMITS.cardText,
      multi: true,
      pred: looksLikeText,
    }),
  )
  put(out, 'icon', f.icon())
  const badge = f.str(['badge', 'tag'], { max: LIMITS.badge })
  const tone = f.tone(['tone', 'color'], 'neutral')
  const badgeTone = f.tone(['badgeTone', 'badgeColor'])
  put(out, 'badge', badge)
  if (badge !== undefined) out.badgeTone = badgeTone ?? tone
  out.tone = tone
  const sHit = f.find('status')
  if (sHit) put(out, 'status', statusValue(ctx, sHit.v, sHit.path))
  out.children = blocksField(
    ctx,
    f,
    ['children', 'items', 'blocks', 'content'],
    depth + 1,
    LIMITS.cardChildren,
  )
  readSelectable(ctx, f, out, path, depth + 1, true)
  out.selected = false
  out.highlight = f.dynBool(['highlight', 'highlighted', 'emphasis'], false)
  out.pulse = f.dynBool('pulse', false)
  out.mono = f.bool('mono', false)
  out.compact = f.bool('compact', false)
  out.collapsible = f.bool(['collapsible', 'collapsable', 'foldable'], preset.collapsible === true)
  out.open = f.bool(['open', 'expanded'], true)
}

// ---------------------------------------------------------------------------------------------
// Content blocks
// ---------------------------------------------------------------------------------------------

function textBlock(ctx, f, out, path) {
  const hit = f.find(
    [
      'text',
      'content',
      'markdown',
      'md',
      'body',
      'value',
      'message',
      'description',
      'desc',
      'label',
    ],
    looksLikeText,
  )
  out.text = hit ? (ctx.text(hit.v, hit.path, { max: LIMITS.text, multi: true }) ?? '') : ''
  if (!out.text) ctx.warn(path, 'text block has no text')
  out.size = f.enumOf(['size', 'fontSize'], ENUMS.textSize, 'md', SIZE_ALIASES)
  put(out, 'tone', f.tone(['tone', 'color']))
  out.align = f.enumOf(['align', 'textAlign'], ENUMS.textAlign, 'start', ALIGN_ALIASES)
  out.muted = f.bool(['muted', 'dim'], false)
  out.mono = f.bool(['mono', 'monospace'], false)
}

function headingBlock(ctx, f, out, path, _depth, preset) {
  out.text = f.str(['text', 'title', 'heading', 'label', 'content', 'value'], {
    max: LIMITS.heading,
    def: '',
  })
  if (!out.text) ctx.warn(path, 'heading has no text')
  let level = preset.level ?? 2
  const lv = f.find('level')
  if (lv) {
    const raw = typeof lv.v === 'string' ? lv.v.trim().replace(/^h/i, '') : lv.v
    level = ctx.number(raw, lv.path, { min: 1, max: 3, int: true, def: level, field: 'level' })
  }
  out.level = level
  put(out, 'icon', f.icon())
  put(out, 'badge', f.str(['badge', 'tag'], { max: LIMITS.badge }))
}

function dividerBlock(ctx, f, out) {
  put(out, 'label', f.str(['label', 'text', 'title'], { max: LIMITS.label }))
}

function calloutBlock(ctx, f, out) {
  out.text = f.str(['text', 'message', 'body', 'content', 'description', 'desc'], {
    max: LIMITS.cardText,
    multi: true,
    def: '',
    pred: looksLikeText,
  })
  put(out, 'title', f.str(['title', 'heading', 'name'], { max: LIMITS.cardTitle }))
  const hit = f.find(['tone', 'kind', 'variant', 'level', 'severity'])
  out.tone = hit
    ? enumValue(ctx, hit.v, hit.path, ENUMS.calloutTone, 'info', CALLOUT_ALIASES)
    : 'info'
  put(out, 'icon', f.icon())
}

/** One kv row from a key and a value. */
function kvItem(ctx, kRaw, vRaw, at, f) {
  const k = ctx.text(scalarText(kRaw), `${at}.k`, { max: LIMITS.label })
  if (k === undefined) {
    ctx.warn(at, 'kv item has no key; skipped')
    return undefined
  }
  const item = { k, v: ctx.text(scalarText(vRaw), `${at}.v`, { max: LIMITS.cell }) ?? '' }
  if (f) put(item, 'tone', f.tone(['tone', 'color']))
  item.mono = f ? f.bool(['mono', 'monospace'], false) : false
  if (f) f.finish()
  return item
}

function kvBlock(ctx, f, out, path) {
  const hit = f.find([
    'items',
    'entries',
    'data',
    'pairs',
    'rows',
    'props',
    'properties',
    'fields',
    'values',
  ])
  const items = []
  if (hit) {
    let v = hit.v
    if (typeof v === 'string') {
      const parsed = parseNested(v, '[') ?? parseNested(v, '{')
      if (parsed !== undefined) {
        ctx.warnOnce(
          'json:kvitems',
          hit.path,
          '"items" was a JSON string; parsed it',
          'pass real JSON',
        )
        v = parsed
      }
    }
    if (Array.isArray(v)) {
      if (v.length > LIMITS.kvItems) {
        ctx.warn(hit.path, `${v.length} items; only the first ${LIMITS.kvItems} are kept`)
        v = v.slice(0, LIMITS.kvItems)
      }
      v.forEach((e, i) => {
        const at = `${hit.path}[${i}]`
        let item
        if (Array.isArray(e)) item = kvItem(ctx, e[0], e[1], at)
        else if (typeof e === 'string') {
          const m = e.length <= 600 ? /^\s*([^:]{1,80}?)\s*:\s*([\s\S]*)$/.exec(e) : null
          item = kvItem(ctx, m ? m[1] : e, m ? m[2] : '', at)
        } else {
          const o = asObject(ctx, e, at)
          if (!o) {
            ctx.warn(at, `kv item must be {"k": …, "v": …}, got ${describe(e)}; skipped`)
            return
          }
          const ef = new Fields(ctx, o, at, 'kv item')
          const k = ef.find(['k', 'key', 'label', 'name', 'title', 'term'])
          const val = ef.find(['v', 'value', 'val', 'text', 'description', 'desc', 'content'])
          item = kvItem(ctx, k?.v, val?.v, at, ef)
        }
        if (item) items.push(item)
      })
    } else if (isObj(v)) {
      const keys = Object.keys(v)
      if (keys.length > LIMITS.kvItems)
        ctx.warn(hit.path, `${keys.length} items; only the first ${LIMITS.kvItems} are kept`)
      for (const key of keys.slice(0, LIMITS.kvItems)) {
        const item = kvItem(ctx, key, v[key], `${hit.path}.${key}`)
        if (item) items.push(item)
      }
    } else ctx.warn(hit.path, `kv items must be a list or an object, got ${describe(v)}; ignored`)
  }
  if (!items.length) ctx.warn(path, 'kv block has no items')
  out.items = items
  out.cols = f.num(['cols', 'columns'], { min: 1, max: 3, int: true, def: 1 })
}

function listItem(ctx, raw, path, depth) {
  if (isScalar(raw)) {
    const text = ctx.text(raw, path, { max: LIMITS.cardText, multi: true })
    if (text === undefined) ctx.warn(path, 'empty list item skipped')
    return text === undefined ? undefined : { text }
  }
  const o = asObject(ctx, raw, path)
  if (!o) {
    ctx.warn(path, `list item must be text or {"text": …}, got ${describe(raw)}; skipped`)
    return undefined
  }
  const f = new Fields(ctx, o, path, 'list item')
  const text = f.str(['text', 'label', 'title', 'name', 'content', 'value', 'description'], {
    max: LIMITS.cardText,
    multi: true,
  })
  if (text === undefined) {
    ctx.warn(path, 'list item has no text; skipped')
    return undefined
  }
  const item = { text }
  put(item, 'icon', f.icon())
  put(item, 'tone', f.tone(['tone', 'color']))
  readSelectable(ctx, f, item, path, depth, false)
  f.finish()
  return item
}

/** Map the entries of an items array through `fn` (skipping undefined results). */
function mapItems(hit, fn) {
  const out = []
  if (!hit) return out
  hit.list.forEach((raw, i) => {
    const item = fn(raw, `${hit.path}[${i}]`, i)
    if (item !== undefined && item !== null) out.push(item)
  })
  return out
}

function listBlock(ctx, f, out, path, depth, preset) {
  const hit = f.arr(['items', 'list', 'entries', 'bullets', 'lines'], { max: LIMITS.listItems })
  out.items = mapItems(hit, (raw, at) => listItem(ctx, raw, at, depth + 1))
  if (!out.items.length) ctx.warn(path, 'list has no items')
  out.ordered = f.bool(['ordered', 'numbered'], preset.ordered === true)
  out.dense = f.bool(['dense', 'compact'], false)
}

function codeBlock(ctx, f, out, path) {
  out.code =
    f.verbatim(['code', 'text', 'content', 'source', 'src', 'body', 'snippet'], LIMITS.code) ?? ''
  if (!out.code) ctx.warn(path, 'code block is empty')
  const langHit = f.find(['lang', 'language', 'syntax'])
  if (langHit) {
    const lang = ctx.text(langHit.v, langHit.path, { max: MAX_LANG })
    if (lang !== undefined && /^[A-Za-z0-9_+#.-]{1,24}$/.test(lang)) out.lang = lang.toLowerCase()
    else if (lang !== undefined)
      ctx.warn(
        langHit.path,
        `language ${q(lang)} is not a plain name (e.g. "js", "python"); ignored`,
      )
  }
  put(out, 'title', f.str(['title', 'filename', 'file', 'name'], { max: LIMITS.title }))
  out.wrap = f.bool(['wrap', 'wordWrap'], false)
  put(
    out,
    'maxHeight',
    f.num('maxHeight', { min: LIMITS.codeMaxHeight[0], max: LIMITS.codeMaxHeight[1], int: true }),
  )
  out.copy = f.bool(['copy', 'copyable'], true)
}

function statItem(ctx, raw, path) {
  let f
  if (typeof raw === 'string' && parseNested(raw, '{') === undefined) {
    const m = raw.length <= 600 ? /^\s*([^:]{1,60}?)\s*:\s*(.+)$/.exec(raw) : null
    if (!m) {
      ctx.warn(path, `stat must be {"label": …, "value": …}, got text ${q(raw, 30)}; skipped`)
      return undefined
    }
    f = new Fields(ctx, { label: m[1], value: m[2] }, path, 'stat')
  } else {
    const o = asObject(ctx, raw, path)
    if (!o) {
      ctx.warn(path, `stat must be {"label": …, "value": …}, got ${describe(raw)}; skipped`)
      return undefined
    }
    f = new Fields(ctx, o, path, 'stat')
  }
  const label = f.str(['label', 'name', 'title', 'key', 'k'], { max: LIMITS.label })
  const item = { label: label ?? '' }
  const readValue = (names, field) => {
    const hit = f.find(names)
    if (!hit) return undefined
    if (isFiniteNum(hit.v)) return hit.v
    return ctx.text(scalarText(hit.v), hit.path, { max: LIMITS.label })
  }
  const value = readValue(['value', 'val', 'v', 'number', 'amount'], 'value')
  item.value = value ?? ''
  if (label === undefined && value === undefined) {
    ctx.warn(path, 'stat has neither label nor value; skipped')
    return undefined
  }
  put(item, 'unit', f.str(['unit', 'suffix'], { max: MAX_UNIT }))
  put(item, 'delta', readValue(['delta', 'change', 'diff'], 'delta'))
  put(item, 'tone', f.tone(['tone', 'color']))
  put(
    item,
    'hint',
    f.str(['hint', 'description', 'desc', 'sub', 'note', 'caption'], { max: LIMITS.hint }),
  )
  put(item, 'icon', f.icon())
  const sp = f.arr(['spark', 'sparkline', 'history', 'series'], { max: LIMITS.sparkPoints })
  if (sp) {
    const pts = []
    sp.list.forEach((p, i) => {
      const n = toNumber(p)
      if (n === undefined)
        ctx.warn(`${sp.path}[${i}]`, `spark values must be numbers, got ${q(p)}; dropped`)
      else pts.push(n)
    })
    if (pts.length >= 2) item.spark = pts
    else if (pts.length) ctx.warn(sp.path, 'spark needs at least 2 numbers; ignored')
  }
  f.finish()
  return item
}

function statsBlock(ctx, f, out, path) {
  const hit = f.arr(['items', 'stats', 'metrics', 'kpis', 'values'], { max: LIMITS.statsItems })
  out.items = mapItems(hit, (raw, at) => statItem(ctx, raw, at))
  if (!out.items.length) ctx.warn(path, 'stats block has no items')
}

const PROGRESS_VARIANT_ALIASES = Object.freeze({
  circle: 'ring',
  circular: 'ring',
  donut: 'ring',
  radial: 'ring',
  linear: 'bar',
  line: 'bar',
  steps: 'segments',
  segmented: 'segments',
  blocks: 'segments',
})
const PROGRESS_FORMAT_ALIASES = Object.freeze({
  '%': 'percent',
  percentage: 'percent',
  number: 'value',
  raw: 'value',
  ratio: 'fraction',
  count: 'fraction',
})

function progressBlock(ctx, f, out, path) {
  put(out, 'label', f.str(['label', 'title', 'name', 'text'], { max: LIMITS.cardTitle }))
  const vHit = f.find(['value', 'current', 'progress', 'percent', 'pct', 'amount'])
  if (!vHit) ctx.warn(path, 'progress has no "value"; using 0')
  let max = f.num(['max', 'total', 'of'], { def: 100 })
  if (!(max > 0)) {
    ctx.warn(f.fp('max'), `max must be greater than 0, got ${max}; using 100`)
    max = 100
  }
  // "70%" is a common way to write 70 percent of max
  const pct =
    vHit && typeof vHit.v === 'string' ? /^\s*(\d{1,6}(?:\.\d{1,6})?)\s*%\s*$/.exec(vHit.v) : null
  if (pct) {
    out.value = Math.round(((Number(pct[1]) * max) / 100) * 1e6) / 1e6
    ctx.warn(vHit.path, `${q(vHit.v)} read as ${pct[1]}% of max (${out.value}); use a number`)
  } else out.value = vHit ? (ctx.dynNum(vHit.v, vHit.path, { def: 0, field: 'value' }) ?? 0) : 0
  out.max = max
  put(out, 'tone', f.tone(['tone', 'color']))
  out.variant = f.enumOf(
    ['variant', 'style', 'kind', 'shape'],
    ENUMS.progressVariant,
    'bar',
    PROGRESS_VARIANT_ALIASES,
  )
  const seg = f.find('segments')
  if (out.variant === 'segments') {
    out.segments = seg
      ? ctx.number(seg.v, seg.path, {
          min: LIMITS.segments[0],
          max: LIMITS.segments[1],
          int: true,
          def: 10,
          field: 'segments',
        })
      : 10
  }
  out.format = f.enumOf('format', ENUMS.progressFormat, 'percent', PROGRESS_FORMAT_ALIASES)
  out.animated = f.bool(['animated', 'animate'], false)
  put(out, 'hint', f.str(['hint', 'description', 'desc', 'caption'], { max: LIMITS.hint }))
}

function chipItem(ctx, raw, path, depth) {
  if (isScalar(raw)) {
    const label = ctx.text(raw, path, { max: LIMITS.label })
    if (label === undefined) ctx.warn(path, 'empty chip skipped')
    return label === undefined ? undefined : { label }
  }
  const o = asObject(ctx, raw, path)
  if (!o) {
    ctx.warn(path, `chip must be text or {"label": …}, got ${describe(raw)}; skipped`)
    return undefined
  }
  const f = new Fields(ctx, o, path, 'chip')
  const label = f.str(['label', 'text', 'name', 'title', 'value'], { max: LIMITS.label })
  if (label === undefined) {
    ctx.warn(path, 'chip has no label; skipped')
    return undefined
  }
  const item = { label }
  put(item, 'tone', f.tone(['tone', 'color']))
  put(item, 'icon', f.icon())
  put(item, 'set', readSet(ctx, f.find(['set', 'sets', 'assign'])))
  readSelectable(ctx, f, item, path, depth, false)
  f.finish()
  return item
}

function chipsBlock(ctx, f, out, path, depth) {
  const hit = f.arr(['items', 'chips', 'tags', 'labels', 'values'], { max: LIMITS.chipsItems })
  out.items = mapItems(hit, (raw, at) => chipItem(ctx, raw, at, depth + 1))
  if (!out.items.length) ctx.warn(path, 'chips block has no items')
}

function stepItem(ctx, raw, path, depth) {
  if (isScalar(raw)) {
    const title = ctx.text(raw, path, { max: LIMITS.cardTitle })
    if (title === undefined) ctx.warn(path, 'empty step skipped')
    return title === undefined ? undefined : { title }
  }
  const o = asObject(ctx, raw, path)
  if (!o) {
    ctx.warn(path, `step must be text or {"title": …}, got ${describe(raw)}; skipped`)
    return undefined
  }
  const f = new Fields(ctx, o, path, 'step')
  let title = f.str(['title', 'label', 'name', 'heading'], { max: LIMITS.cardTitle })
  let text = f.str(['text', 'description', 'desc', 'body', 'content'], {
    max: LIMITS.cardText,
    multi: true,
    pred: looksLikeText,
  })
  if (title === undefined && text === undefined) {
    ctx.warn(path, 'step has neither title nor text; skipped')
    return undefined
  }
  if (title === undefined) {
    title = clipText(text.split('\n')[0], LIMITS.cardTitle)
    text = undefined
  }
  const item = { title }
  put(item, 'text', text)
  const sHit = f.find('status')
  if (sHit)
    put(
      item,
      'status',
      enumValue(ctx, sHit.v, sHit.path, ENUMS.stepStatus, undefined, STEP_STATUS_ALIASES),
    )
  put(item, 'icon', f.icon())
  put(item, 'badge', f.str(['badge', 'tag'], { max: LIMITS.badge }))
  readSelectable(ctx, f, item, path, depth, false)
  f.finish()
  return item
}

const ORIENTATION_ALIASES = Object.freeze({
  h: 'horizontal',
  row: 'horizontal',
  rows: 'horizontal',
  v: 'vertical',
  column: 'vertical',
  col: 'vertical',
})

function stepsBlock(ctx, f, out, path, depth) {
  const hit = f.arr(['items', 'steps', 'stages', 'phases'], { max: LIMITS.stepsItems })
  out.items = mapItems(hit, (raw, at) => stepItem(ctx, raw, at, depth + 1))
  if (!out.items.length) ctx.warn(path, 'steps block has no items')
  const cur = f.find(['current', 'active', 'activeStep', 'currentStep'])
  if (cur) put(out, 'current', ctx.dynNum(cur.v, cur.path, { int: true, field: 'current' }))
  out.orientation =
    f.enumOf(
      ['orientation', 'direction'],
      ENUMS.stepsOrientation,
      undefined,
      ORIENTATION_ALIASES,
    ) ?? (out.items.length <= 6 ? 'horizontal' : 'vertical')
}

// ---------------------------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------------------------

const WIDTH_RE = /^\d+(?:\.\d+)?(?:px|%|em|rem|ch|fr)?$/

function columnWidth(ctx, v, path) {
  if (isFiniteNum(v) && v > 0 && v <= 4000) return v
  if (typeof v === 'string') {
    const t = v.trim()
    const n = toNumber(t)
    if (n !== undefined && n > 0 && n <= 4000) return n
    if (t.length <= 12 && WIDTH_RE.test(t)) return t
  }
  ctx.warn(
    path,
    `column width must be a number of pixels or a length such as "30%"; got ${q(v)}; ignored`,
  )
  return undefined
}

function tableColumn(ctx, raw, path) {
  if (isScalar(raw)) {
    const label = ctx.text(raw, path, { max: LIMITS.label })
    return { label: label ?? '', align: 'start', mono: false }
  }
  const o = asObject(ctx, raw, path)
  if (!o) {
    ctx.warn(path, `table column must be text or {"label": …}, got ${describe(raw)}; skipped`)
    return undefined
  }
  const f = new Fields(ctx, o, path, 'table column')
  const label = f.str(['label', 'title', 'name', 'header', 'text', 'heading'], {
    max: LIMITS.label,
  })
  const key = f.str(['key', 'field', 'id', 'dataKey', 'accessor', 'prop'], { max: LIMITS.id })
  const col = { label: label ?? key ?? '' }
  put(col, 'key', key)
  col.align = f.enumOf(['align', 'textAlign'], ENUMS.tableAlign, 'start', TABLE_ALIGN_ALIASES)
  const wHit = f.find('width')
  if (wHit) put(col, 'width', columnWidth(ctx, wHit.v, wHit.path))
  col.mono = f.bool(['mono', 'monospace'], false)
  put(col, 'tone', f.tone(['tone', 'color']))
  f.finish()
  return col
}

function tableCell(ctx, v, at) {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'boolean') return v
  return ctx.text(scalarText(v), at, { max: LIMITS.cell }) ?? ''
}

const rowCells = (v) =>
  Array.isArray(v) || (typeof v === 'string' && parseNested(v, '[') !== undefined)

function tableRow(ctx, raw, path, columns, depth) {
  let r = raw
  if (typeof r === 'string') {
    const parsed = parseNested(r, '[') ?? parseNested(r, '{')
    if (parsed !== undefined) {
      ctx.warnOnce('json:row', path, 'a table row was a JSON string; parsed it', 'pass real JSON')
      r = parsed
    }
  }
  let cells
  let f
  if (Array.isArray(r)) {
    cells = r
    f = new Fields(ctx, {}, path, 'table row')
  } else if (
    isObj(r) &&
    Object.keys(r).some(
      (k) => ['cells', 'values', 'row', 'cols'].includes(canon(k)) && rowCells(r[k]),
    )
  ) {
    f = new Fields(ctx, r, path, 'table row')
    const hit = f.find(['cells', 'values', 'row', 'cols'], rowCells)
    const list = arrayValue(ctx, hit.v, hit.path, 'cells')
    cells = list ? list.list : []
  } else if (isObj(r)) {
    // keyed row: project the values onto the columns; the remaining keys are row options
    const colNames = new Set()
    const rowMap = new Map()
    for (const k of Object.keys(r)) if (!rowMap.has(canon(k))) rowMap.set(canon(k), k)
    cells = columns.map((col) => {
      for (const name of [col.key, col.label]) {
        if (!name) continue
        const c = canon(name)
        colNames.add(c)
        const k = rowMap.get(c)
        if (k !== undefined) return r[k]
      }
      return ''
    })
    const meta = {}
    for (const k of Object.keys(r)) if (!colNames.has(canon(k))) meta[k] = r[k]
    f = new Fields(ctx, meta, path, 'table row')
  } else {
    cells = [r]
    f = new Fields(ctx, {}, path, 'table row')
  }
  if (cells.length > columns.length) {
    ctx.warn(
      path,
      `row has ${cells.length} cells but the table has ${columns.length} columns; extra cells dropped`,
    )
    cells = cells.slice(0, columns.length)
  }
  const row = { cells: cells.map((c, j) => tableCell(ctx, c, `${path}.cells[${j}]`)) }
  while (row.cells.length < columns.length) row.cells.push('')
  readSelectable(ctx, f, row, path, depth, false)
  put(row, 'tone', f.tone(['tone', 'color']))
  f.finish()
  return row
}

/** Columns for a table that did not declare any: object keys, or blank headers for plain rows. */
function deriveColumns(rows) {
  const keys = []
  let width = 0
  for (const entry of rows.slice(0, 50)) {
    let r = entry
    if (typeof r === 'string') r = parseNested(r, '[') ?? parseNested(r, '{') ?? r
    if (Array.isArray(r)) width = Math.max(width, r.length)
    else if (isObj(r)) {
      const cellsKey = Object.keys(r).find(
        (k) => ['cells', 'values', 'row', 'cols'].includes(canon(k)) && rowCells(r[k]),
      )
      if (cellsKey !== undefined) {
        const c = Array.isArray(r[cellsKey]) ? r[cellsKey] : (parseNested(r[cellsKey], '[') ?? [])
        width = Math.max(width, c.length)
      } else {
        for (const k of Object.keys(r)) {
          if (!['detail', 'details'].includes(canon(k)) && !keys.includes(k)) keys.push(k)
        }
      }
    } else width = Math.max(width, 1)
  }
  if (keys.length) {
    return keys
      .slice(0, LIMITS.tableCols)
      .map((k) => ({ label: clipText(k, LIMITS.label), key: k, align: 'start', mono: false }))
  }
  return Array.from({ length: Math.min(width, LIMITS.tableCols) }, () => ({
    label: '',
    align: 'start',
    mono: false,
  }))
}

function tableBlock(ctx, f, out, path, depth) {
  const colsHit = f.arr(['columns', 'headers', 'header', 'cols', 'head'], { max: LIMITS.tableCols })
  const rowsHit = f.arr(['rows', 'data', 'body', 'items', 'records', 'values', 'entries'], {
    max: LIMITS.tableRows,
  })
  let columns = mapItems(colsHit, (raw, at) => tableColumn(ctx, raw, at))
  if (!columns.length) columns = deriveColumns(rowsHit ? rowsHit.list : [])
  if (!columns.length) {
    ctx.error(
      path,
      'table has no columns and no rows',
      '"columns": ["Name", "Size"], "rows": [["a", 1], ["b", 2]]',
    )
    return false
  }
  out.columns = columns
  out.rows = mapItems(rowsHit, (raw, at) => tableRow(ctx, raw, at, columns, depth + 1))
  if (!out.rows.length) ctx.warn(path, 'table has no rows')
  out.dense = f.bool(['dense', 'compact'], false)
  out.striped = f.bool(['striped', 'zebra'], true)
  out.sortable = f.bool(['sortable', 'sort'], false)
}

// ---------------------------------------------------------------------------------------------
// Chart
// ---------------------------------------------------------------------------------------------

function chartPoint(ctx, v, at) {
  if (isFiniteNum(v)) return v
  if (typeof v === 'string') {
    if (isDyn(v)) {
      const s = cutText(v, LIMITS.send)
      ctx.expr(at, s)
      return s
    }
    const n = toNumber(v)
    if (n !== undefined) {
      ctx.warnOnce(
        'chart:numstr',
        at,
        'chart data had numbers as text; converted',
        'use JSON numbers',
      )
      return n
    }
  }
  ctx.warnOnce(
    'chart:badpoint',
    at,
    `chart data must be numbers or {{ expressions }}, got ${q(v)}; using 0`,
  )
  return 0
}

/**
 * Accept every common spelling of "the data of a chart" and reduce it to
 * `{ series: [{ name?, tone?, data, at }], labels?: string[] }` (data still raw).
 */
function readChartData(ctx, f) {
  const hit = f.find(['series', 'datasets', 'data', 'values', 'y'])
  const result = { series: [], labels: undefined, path: hit ? hit.path : '' }
  if (!hit) return result
  let v = hit.v
  if (typeof v === 'string') {
    const parsed = parseNested(v, '[') ?? parseNested(v, '{')
    if (parsed === undefined) {
      ctx.warn(
        hit.path,
        `chart data must be a list of numbers or series, got text ${q(v, 30)}; ignored`,
      )
      return result
    }
    ctx.warnOnce(
      'json:chartdata',
      hit.path,
      `"${hit.name}" was a JSON string; parsed it`,
      'pass real JSON',
    )
    v = parsed
  }
  const scalarPoint = (x) => isScalar(x) || x === null
  if (Array.isArray(v)) {
    if (v.every(scalarPoint)) result.series.push({ data: v, at: hit.path })
    else if (v.every((x) => Array.isArray(x)))
      v.forEach((d, i) => result.series.push({ data: d, at: `${hit.path}[${i}]` }))
    else {
      const dataNames = ['data', 'values', 'points', 'y', 'ys']
      const isSeriesObject = (x) =>
        isObj(x) && Object.keys(x).some((k) => dataNames.includes(canon(k)) && Array.isArray(x[k]))
      if (v.some(isSeriesObject)) {
        v.forEach((x, i) => {
          const at = `${hit.path}[${i}]`
          const o = Array.isArray(x) ? { data: x } : asObject(ctx, x, at)
          if (!o) {
            ctx.warn(at, `series must be {"name": …, "data": [...]}, got ${describe(x)}; skipped`)
            return
          }
          const sf = new Fields(ctx, o, at, 'chart series')
          const dHit = sf.arr(dataNames, { max: LIMITS.chartPoints })
          const entry = { data: dHit ? dHit.list : [], at: dHit ? dHit.path : at }
          put(entry, 'name', sf.str(['name', 'label', 'title', 'legend'], { max: LIMITS.label }))
          put(entry, 'tone', sf.tone(['tone', 'color']))
          sf.finish()
          result.series.push(entry)
        })
      } else {
        // list of points: [{label, value}, …] → one series, labels from the points
        const labels = []
        const data = []
        v.forEach((x, i) => {
          const at = `${hit.path}[${i}]`
          const o = asObject(ctx, x, at)
          if (!o) return
          const pf = new Fields(ctx, o, at, 'chart point')
          const l = pf.find(['label', 'name', 'x', 'category', 'key', 'title'])
          const val = pf.find(['value', 'y', 'count', 'amount', 'val', 'v'])
          labels.push(
            l ? (ctx.text(scalarText(l.v), l.path, { max: LIMITS.label }) ?? '') : String(i + 1),
          )
          data.push(val ? val.v : null)
        })
        if (data.length) {
          result.series.push({ data, at: hit.path })
          result.labels = labels
        }
      }
    }
  } else if (isObj(v)) {
    const entries = Object.entries(v)
    if (entries.length && entries.every(([, x]) => Array.isArray(x))) {
      for (const [name, d] of entries)
        result.series.push({
          name: cutText(String(name), LIMITS.label),
          data: d,
          at: `${hit.path}.${name}`,
        })
    } else if (entries.length && entries.every(([, x]) => scalarPoint(x))) {
      result.labels = entries.map(([k]) => cutText(String(k), LIMITS.label))
      result.series.push({ data: entries.map(([, x]) => x), at: hit.path })
    } else
      ctx.warn(
        hit.path,
        'chart data object must map names to lists of numbers (series) or to numbers (one series); ignored',
      )
  } else ctx.warn(hit.path, `chart data must be a list or an object, got ${describe(v)}; ignored`)
  return result
}

function chartBlock(ctx, f, out, path, _depth, preset) {
  const kHit = f.find(['kind', 'chartType', 'chart', 'variant', 'style', 'mode'])
  out.kind = kHit
    ? enumValue(ctx, kHit.v, kHit.path, ENUMS.chartKind, preset.kind ?? 'bar', CHART_KIND_ALIASES)
    : (preset.kind ?? 'bar')
  put(out, 'title', f.str(['title', 'name', 'heading'], { max: LIMITS.title }))
  put(out, 'unit', f.str(['unit', 'suffix'], { max: MAX_UNIT }))

  const lHit = f.arr(['labels', 'categories', 'x', 'xAxis', 'xs'], { max: LIMITS.chartLabels })
  let labels = lHit
    ? lHit.list.map(
        (l, i) => ctx.text(scalarText(l), `${lHit.path}[${i}]`, { max: LIMITS.label }) ?? '',
      )
    : undefined

  const data = readChartData(ctx, f)
  if (!labels && data.labels) labels = data.labels.slice(0, LIMITS.chartLabels)

  let raw = data.series
  if (raw.length > LIMITS.chartSeries) {
    ctx.warn(data.path, `${raw.length} series; only the first ${LIMITS.chartSeries} are kept`)
    raw = raw.slice(0, LIMITS.chartSeries)
  }
  const series = []
  for (const s of raw) {
    let list = s.data
    if (list.length > LIMITS.chartPoints) {
      ctx.warn(s.at, `${list.length} data points; only the first ${LIMITS.chartPoints} are kept`)
      list = list.slice(0, LIMITS.chartPoints)
    }
    const points = list.map((x, i) => chartPoint(ctx, x, `${s.at}[${i}]`))
    if (!points.length) {
      ctx.warn(s.at, 'series has no data; dropped')
      continue
    }
    const item = {}
    put(item, 'name', s.name)
    item.data = points
    put(item, 'tone', s.tone)
    series.push(item)
  }
  if (!series.length) {
    ctx.error(
      data.path || `${path}.series`,
      'chart has no series data',
      '"labels": ["a","b"], "series": [{"name": "x", "data": [1, 2]}] (or "data": [1, 2])',
    )
    return false
  }
  const n = Math.max(...series.map((s) => s.data.length))
  labels = labels ?? []
  if (labels.length && series.some((s) => s.data.length !== labels.length)) {
    ctx.warnOnce(
      'chart:labels',
      lHit ? lHit.path : path,
      `chart has ${labels.length} labels but a series has ${series.find((s) => s.data.length !== labels.length).data.length} values`,
      'one label per data point',
    )
  }
  while (labels.length < n) labels.push(String(labels.length + 1))
  out.labels = labels
  out.series = series
  if ((out.kind === 'pie' || out.kind === 'donut') && series.length > 1) {
    ctx.warnOnce(
      'chart:pie',
      path,
      `${out.kind} charts use only the first series`,
      'put the numbers in one series',
    )
  }
  out.stacked = f.bool('stacked', false)
  out.legend = f.bool('legend', out.kind === 'pie' || out.kind === 'donut' || series.length > 1)
  out.grid = f.bool(['grid', 'gridlines'], true)
  out.smooth = f.bool(['smooth', 'curved'], false)
  out.height = f.num('height', {
    min: LIMITS.chartHeight[0],
    max: LIMITS.chartHeight[1],
    int: true,
    def: 180,
  })
  return true
}

// ---------------------------------------------------------------------------------------------
// Diagram
// ---------------------------------------------------------------------------------------------

/** Derive a unique id for a node that did not declare one. */
function deriveNodeId(ctx, base) {
  const root = sanitizeId(base) || 'node'
  let id = root
  for (let n = 2; ctx.ids.has(id) || ctx.reserved.has(id); n++) {
    id = `${root.slice(0, LIMITS.id - 6)}-${n}`
  }
  return id
}

function diagramNode(ctx, raw, at, key, depth) {
  let o
  if (isScalar(raw)) o = { label: raw }
  else if (raw === null && key !== undefined) o = {}
  else {
    o = asObject(ctx, raw, at)
    if (!o) {
      ctx.warn(
        at,
        `diagram node must be text or {"id": …, "label": …}, got ${describe(raw)}; skipped`,
      )
      return undefined
    }
  }
  const f = new Fields(ctx, o, at, 'diagram node')
  const label = f.str(['label', 'name', 'title', 'text'], { max: LIMITS.nodeLabel })
  const idHit = f.find(['id', 'key', 'node', 'ref'])
  let id
  if (idHit) id = ctx.claimId(idHit.v, at)
  else if (key !== undefined) id = ctx.claimId(key, at)
  if (id === undefined) {
    id = deriveNodeId(ctx, label ?? 'node')
    ctx.ids.set(id, at)
    ctx.warnOnce(
      'node:noid',
      at,
      'a diagram node has no "id"; one was derived from its label',
      'give every node an id: {"id": "api", "label": "API"}',
    )
  }
  const node = { id, label: label ?? id }
  put(
    node,
    'sub',
    f.str(['sub', 'subtitle', 'description', 'desc', 'caption', 'sublabel'], {
      max: LIMITS.nodeSub,
    }),
  )
  put(node, 'icon', f.icon())
  node.shape = f.enumOf(['shape', 'kind', 'form'], ENUMS.diagramShape, 'box', SHAPE_ALIASES)
  put(node, 'tone', f.tone(['tone', 'color']))
  put(node, 'badge', f.str(['badge', 'tag'], { max: LIMITS.badge }))
  const sHit = f.find('status')
  if (sHit) put(node, 'status', statusValue(ctx, sHit.v, sHit.path))
  node.highlight = f.dynBool(['highlight', 'highlighted'], false)
  node.pulse = f.dynBool('pulse', false)
  readSelectable(ctx, f, node, at, depth, false)
  f.finish()
  return node
}

/** Resolve an edge endpoint to a node id (exact id, sanitized id, then case-insensitive id/label). */
function nodeResolver(nodes) {
  const byId = new Set(nodes.map((n) => n.id))
  const byLow = new Map()
  const byLabel = new Map()
  for (const n of nodes) {
    const li = n.id.toLowerCase()
    if (!byLow.has(li)) byLow.set(li, n.id)
    const ll = n.label.toLowerCase()
    byLabel.set(ll, byLabel.has(ll) ? null : n.id)
  }
  return (ref) => {
    const s = String(ref).trim()
    if (byId.has(s)) return { id: s }
    const san = sanitizeId(s)
    if (byId.has(san)) return { id: san }
    const low = s.toLowerCase()
    if (byLow.has(low)) return { id: byLow.get(low), loose: true }
    const lab = byLabel.get(low)
    if (lab) return { id: lab, loose: true }
    return {}
  }
}

function diagramBlock(ctx, f, out, path, depth) {
  const nHit = f.find(['nodes', 'items', 'vertices', 'boxes'])
  const entries = []
  if (nHit) {
    let v = nHit.v
    if (typeof v === 'string') {
      const parsed = parseNested(v, '[') ?? parseNested(v, '{')
      if (parsed !== undefined) {
        ctx.warnOnce(
          'json:nodes',
          nHit.path,
          '"nodes" was a JSON string; parsed it',
          'pass real JSON',
        )
        v = parsed
      }
    }
    if (Array.isArray(v)) v.forEach((raw, i) => entries.push({ raw, at: `${nHit.path}[${i}]` }))
    else if (isObj(v))
      for (const k of Object.keys(v)) entries.push({ raw: v[k], at: `${nHit.path}.${k}`, key: k })
    else ctx.warn(nHit.path, `"nodes" must be a list, got ${describe(v)}; ignored`)
  }
  if (entries.length > LIMITS.diagramNodes) {
    ctx.warn(nHit.path, `${entries.length} nodes; only the first ${LIMITS.diagramNodes} are kept`)
    entries.length = LIMITS.diagramNodes
  }
  const nodes = []
  for (const e of entries) {
    const node = diagramNode(ctx, e.raw, e.at, e.key, depth + 1)
    if (node) nodes.push(node)
  }
  if (!nodes.length) {
    ctx.error(
      nHit ? nHit.path : `${path}.nodes`,
      'diagram has no nodes',
      '"nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"from": "a", "to": "b"}]',
    )
    return false
  }
  out.direction = f.enumOf(
    ['direction', 'dir', 'rankdir', 'orientation'],
    ENUMS.diagramDirection,
    'LR',
    DIRECTION_ALIASES,
  )
  out.nodes = nodes
  const eHit = f.arr(['edges', 'links', 'connections', 'arrows', 'relations', 'flows'], {
    max: LIMITS.diagramEdges,
  })
  const resolve = nodeResolver(nodes)
  out.edges = []
  if (eHit) {
    eHit.list.forEach((raw, i) => {
      const at = `${eHit.path}[${i}]`
      const e = normEdge(ctx, raw, at, false)
      if (!e) return
      const from = resolve(e.from)
      const to = resolve(e.to)
      if (!from.id || !to.id) {
        const bad = !from.id ? e.from : e.to
        ctx.warn(
          at,
          `edge endpoint ${q(bad)} is not a node id; edge dropped`,
          `node ids: ${nodes
            .slice(0, 8)
            .map((n) => n.id)
            .join(', ')}${nodes.length > 8 ? ', …' : ''}`,
        )
        return
      }
      if (from.loose || to.loose)
        ctx.warnOnce(
          'edge:loose',
          at,
          'an edge endpoint matched a node by label / letter case; use the exact node id in "from" and "to"',
        )
      out.edges.push({ ...e, from: from.id, to: to.id })
    })
  }
  out.curve = f.enumOf('curve', ENUMS.diagramCurve, 'smooth', {
    curved: 'smooth',
    bezier: 'smooth',
    line: 'straight',
    lines: 'straight',
    elbow: 'orthogonal',
    step: 'orthogonal',
  })
  put(
    out,
    'nodeGap',
    f.num(['nodeGap', 'nodeSpacing'], { min: NODE_GAP[0], max: NODE_GAP[1], int: true }),
  )
  put(
    out,
    'rankGap',
    f.num(['rankGap', 'rankSpacing', 'levelGap'], {
      min: RANK_GAP[0],
      max: RANK_GAP[1],
      int: true,
    }),
  )
  put(out, 'height', f.num('height', { min: DIAGRAM_HEIGHT[0], max: DIAGRAM_HEIGHT[1], int: true }))
  return true
}

// ---------------------------------------------------------------------------------------------
// html
// ---------------------------------------------------------------------------------------------

function htmlBlock(ctx, f, out, path) {
  out.html =
    f.verbatim(['html', 'code', 'content', 'markup', 'source', 'body'], LIMITS.html, {
      keepLeading: false,
    }) ?? ''
  if (!out.html) ctx.warn(path, 'html block is empty')
  put(out, 'title', f.str(['title', 'name', 'label'], { max: LIMITS.title }))
  out.height = f.num('height', {
    min: LIMITS.htmlHeight[0],
    max: LIMITS.htmlHeight[1],
    int: true,
    def: 240,
  })
  out.autoHeight = f.bool(['autoHeight', 'auto'], true)
}

// ---------------------------------------------------------------------------------------------
// Controls (SPEC §6): the id is a variable; `value` follows block → state → type default
// ---------------------------------------------------------------------------------------------

/** The sanitized board.state entry for a control, if any. */
const stateValue = (ctx, id) => (hasOwn(ctx.state, id) ? ctx.state[id] : undefined)

/** Initial numeric value: block `value`, else `state[id]`, else `def`; clamped to [min, max]. */
function initialNumber(ctx, f, id, { min, max, int = false, def }) {
  const hit = f.find('value')
  let v
  if (hit) v = ctx.number(hit.v, hit.path, { min, max, int, field: 'value' })
  if (v === undefined) {
    const s = toNumber(stateValue(ctx, id))
    if (s !== undefined) {
      v = int ? Math.round(s) : s
      if (v < min || v > max) {
        ctx.warn(
          `state.${id}`,
          `state value ${v} is outside the range ${min}..${max} of "${id}"; clamped`,
        )
        v = Math.min(max, Math.max(min, v))
      }
    }
  }
  return v === undefined ? def : v
}

function sliderBlock(ctx, f, out, path) {
  put(out, 'label', f.str(['label', 'title', 'name'], { max: LIMITS.cardTitle }))
  let min = f.num('min', { def: 0 })
  let max = f.num('max', { def: 100 })
  if (max < min) {
    ctx.warn(path, `slider max (${max}) is below min (${min}); swapped`)
    ;[min, max] = [max, min]
  } else if (max === min) {
    ctx.warn(path, `slider max equals min (${min}); using max ${min + 1}`)
    max = min + 1
  }
  let step = f.num('step', { def: 1 })
  if (!(step > 0)) {
    ctx.warn(f.fp('step'), `step must be greater than 0, got ${step}; using 1`)
    step = 1
  }
  out.min = min
  out.max = max
  out.step = step
  out.value = initialNumber(ctx, f, out.id, { min, max, def: min })
  put(out, 'unit', f.str(['unit', 'suffix'], { max: MAX_UNIT }))
  out.format = f.enumOf('format', ENUMS.sliderFormat, 'number', {
    percentage: 'percent',
    '%': 'percent',
    integer: 'number',
    int: 'number',
    decimal: 'fixed1',
    float: 'fixed1',
    fixed: 'fixed1',
  })
  put(out, 'hint', f.str(['hint', 'description', 'desc'], { max: LIMITS.hint }))
  const mHit = f.arr(['marks', 'ticks'], { max: MAX_SLIDER_MARKS })
  if (mHit) {
    const marks = []
    mHit.list.forEach((m, i) => {
      const n = toNumber(m)
      if (n === undefined)
        ctx.warn(`${mHit.path}[${i}]`, `mark must be a number, got ${q(m)}; dropped`)
      else if (n < min || n > max)
        ctx.warn(`${mHit.path}[${i}]`, `mark ${n} is outside ${min}..${max}; dropped`)
      else marks.push(n)
    })
    if (marks.length) out.marks = marks
  }
}

function toggleBlock(ctx, f, out) {
  put(out, 'label', f.str(['label', 'title', 'name'], { max: LIMITS.cardTitle }))
  const hit = f.find('value')
  let value
  if (hit) value = ctx.bool(hit.v, hit.path, undefined)
  if (value === undefined) value = toBool(stateValue(ctx, out.id)) ?? false
  out.value = value
  put(out, 'hint', f.str(['hint', 'description', 'desc'], { max: LIMITS.hint }))
}

/** One choice option from a string / number / {value,label,…} (or a `key: label` map entry). */
function choiceOption(ctx, entry) {
  const { raw, key, at } = entry
  let value
  let label
  let extra
  if (isScalar(raw)) {
    if (key !== undefined) {
      value = String(key)
      label = ctx.text(raw, at, { max: LIMITS.label })
    } else {
      value = String(raw)
      label = ctx.text(raw, at, { max: LIMITS.label })
    }
  } else {
    const o = asObject(ctx, raw, at)
    if (!o) {
      ctx.warn(at, `option must be text or {"value": …, "label": …}, got ${describe(raw)}; skipped`)
      return undefined
    }
    const f = new Fields(ctx, o, at, 'option')
    const vHit = f.find(['value', 'id', 'key', 'val'])
    label = f.str(['label', 'name', 'title', 'text'], { max: LIMITS.label })
    value = vHit && isScalar(vHit.v) ? String(vHit.v) : key !== undefined ? String(key) : label
    extra = f
  }
  value = value === undefined ? undefined : ctx.text(value, `${at}.value`, { max: LIMITS.label })
  if (value === undefined && label === undefined) {
    ctx.warn(at, 'option has neither value nor label; skipped')
    return undefined
  }
  const option = { value: value ?? label, label: label ?? value }
  if (extra) {
    put(
      option,
      'hint',
      extra.str(['hint', 'description', 'desc', 'subtitle'], { max: LIMITS.hint }),
    )
    put(option, 'icon', extra.icon())
    put(option, 'tone', extra.tone(['tone', 'color']))
    extra.finish()
  }
  return option
}

const CHOICE_VARIANT_ALIASES = Object.freeze({
  pill: 'pills',
  chips: 'pills',
  chip: 'pills',
  buttons: 'pills',
  segmented: 'pills',
  tabs: 'pills',
  card: 'cards',
  tiles: 'cards',
  list: 'radio',
  radiogroup: 'radio',
})

function choiceBlock(ctx, f, out, path, _depth, preset) {
  put(out, 'label', f.str(['label', 'title', 'name'], { max: LIMITS.cardTitle }))
  const oHit = f.find(['options', 'items', 'choices', 'values', 'list'])
  const entries = []
  if (oHit) {
    let v = oHit.v
    if (typeof v === 'string') {
      const parsed = parseNested(v, '[') ?? parseNested(v, '{')
      if (parsed !== undefined) {
        ctx.warnOnce(
          'json:options',
          oHit.path,
          '"options" was a JSON string; parsed it',
          'pass real JSON',
        )
        v = parsed
      }
    }
    if (Array.isArray(v)) v.forEach((raw, i) => entries.push({ raw, at: `${oHit.path}[${i}]` }))
    else if (isObj(v))
      for (const k of Object.keys(v)) entries.push({ raw: v[k], key: k, at: `${oHit.path}.${k}` })
    else ctx.warn(oHit.path, `"options" must be a list, got ${describe(v)}; ignored`)
  }
  if (entries.length > LIMITS.choiceOptions) {
    ctx.warn(
      oHit.path,
      `${entries.length} options; only the first ${LIMITS.choiceOptions} are kept`,
    )
    entries.length = LIMITS.choiceOptions
  }
  const options = []
  for (const entry of entries) {
    const option = choiceOption(ctx, entry)
    if (!option) continue
    if (options.some((o) => o.value === option.value)) {
      ctx.warn(entry.at, `duplicate option value ${q(option.value)}; dropped`)
      continue
    }
    options.push(option)
  }
  if (!options.length) {
    ctx.error(
      oHit ? oHit.path : `${path}.options`,
      'choice has no options',
      '"options": ["a", "b"] or [{"value": "a", "label": "A"}]',
    )
    return false
  }
  out.options = options
  out.multiple = f.bool(['multiple', 'multi', 'multiSelect'], false)
  out.variant = f.enumOf(
    ['variant', 'style', 'display', 'kind'],
    ENUMS.choiceVariant,
    preset.variant ?? 'pills',
    CHOICE_VARIANT_ALIASES,
  )
  const maxHit = f.find(['max', 'maxSelected', 'limit'])
  if (maxHit) {
    const m = ctx.number(maxHit.v, maxHit.path, {
      min: 1,
      max: options.length,
      int: true,
      field: 'max',
    })
    if (out.multiple) put(out, 'max', m)
  }
  // value: block → state → default (first option / none)
  const values = options.map((o) => o.value)
  const vHit = f.find('value')
  let raw = vHit ? vHit.v : undefined
  let from = vHit ? vHit.path : ''
  if (raw === undefined && hasOwn(ctx.state, out.id)) {
    raw = ctx.state[out.id]
    from = `state.${out.id}`
  }
  if (typeof raw === 'string') raw = parseNested(raw, '[') ?? raw
  const wanted =
    raw === undefined ? [] : (Array.isArray(raw) ? raw : [raw]).filter(isScalar).map(String)
  const known = wanted.filter((w) => values.includes(w))
  if (wanted.length > known.length) {
    ctx.warn(
      from,
      `value ${q(wanted.find((w) => !values.includes(w)))} is not one of the options (${values.slice(0, 6).join(', ')}${values.length > 6 ? ', …' : ''}); ignored`,
    )
  }
  if (out.multiple) {
    let picked = [...new Set(known)]
    if (out.max !== undefined && picked.length > out.max) picked = picked.slice(0, out.max)
    out.value = picked
  } else out.value = known.length ? known[0] : values[0]
}

const INPUT_KIND_ALIASES = Object.freeze({
  numeric: 'number',
  int: 'number',
  integer: 'number',
  float: 'number',
  string: 'text',
  plain: 'text',
})

function inputBlock(ctx, f, out, path, _depth, preset) {
  put(out, 'label', f.str(['label', 'title', 'name'], { max: LIMITS.cardTitle }))
  put(out, 'placeholder', f.str(['placeholder', 'hint'], { max: MAX_PLACEHOLDER }))
  out.kind = f.enumOf(['kind', 'inputType', 'format'], ENUMS.inputKind, 'text', INPUT_KIND_ALIASES)
  out.multiline = f.bool(['multiline', 'multiLine'], preset.multiline === true)
  const rows = f.find('rows')
  if (out.multiline) {
    out.rows = rows
      ? ctx.number(rows.v, rows.path, {
          min: LIMITS.textareaRows[0],
          max: LIMITS.textareaRows[1],
          int: true,
          def: DEFAULT_ROWS,
          field: 'rows',
        })
      : DEFAULT_ROWS
  }
  const maxLength = f.num(['maxLength', 'maxlength'], {
    min: 1,
    max: LIMITS.inputMaxLength,
    int: true,
  })
  put(out, 'maxLength', maxLength)
  const hit = f.find('value')
  if (out.kind === 'number') {
    let v
    if (hit) v = ctx.number(hit.v, hit.path, { field: 'value' })
    if (v === undefined) v = toNumber(stateValue(ctx, out.id))
    out.value = v === undefined ? 0 : v
  } else {
    const cap = maxLength ?? LIMITS.inputMaxLength
    let v
    if (hit)
      v =
        typeof hit.v === 'string' && hit.v.trim() === ''
          ? ''
          : ctx.text(hit.v, hit.path, { max: cap, multi: out.multiline })
    if (v === undefined) {
      const s = stateValue(ctx, out.id)
      v = isScalar(s) ? cutText(String(s), cap) : ''
    }
    out.value = v
  }
}

// ---------------------------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------------------------

function playerBlock(ctx, f, out, path) {
  const maxHit = f.find(['max', 'last', 'maximum', 'total'])
  if (!maxHit) {
    ctx.error(
      path,
      'player needs "max" (the last step number)',
      'e.g. {"type": "player", "id": "phase", "max": 4} steps through 0..4',
    )
    return false
  }
  const max = ctx.number(maxHit.v, maxHit.path, { int: true, field: 'max' })
  if (max === undefined || max < 1) {
    ctx.error(
      maxHit.path,
      `player "max" must be an integer of at least 1, got ${q(maxHit.v)}`,
      'e.g. "max": 4',
    )
    return false
  }
  let min = f.num('min', { int: true, def: 0 })
  if (min >= max) {
    ctx.warn(f.fp('min'), `min (${min}) must be below max (${max}); using ${max - 1}`)
    min = max - 1
  }
  out.min = min
  out.max = max
  out.step = f.num('step', { min: 1, int: true, def: 1 })
  out.value = initialNumber(ctx, f, out.id, { min, max, int: true, def: min })
  out.interval = f.num(['interval', 'delay', 'speed'], {
    min: LIMITS.playerInterval[0],
    max: LIMITS.playerInterval[1],
    int: true,
    def: 1200,
  })
  out.autoplay = f.bool(['autoplay', 'autoPlay'], false)
  out.loop = f.bool(['loop', 'repeat'], true)
  put(out, 'label', f.str('label', { max: LIMITS.cardTitle }))
}

// ---------------------------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------------------------

/** Read one action from `f` (an action object, or the fields of a `button` block). */
function actionFrom(ctx, f, path) {
  const label0 = f.str(['label', 'text', 'title', 'name', 'caption'], { max: LIMITS.label })
  const send = f.str(['send', 'message', 'prompt', 'reply', 'say'], {
    max: LIMITS.send,
    multi: true,
  })
  const draft = f.str(['draft', 'compose', 'prefill', 'insert'], { max: LIMITS.send, multi: true })
  const set = readSet(ctx, f.find(['set', 'assign', 'vars', 'variables']))
  const sHit = f.find(['select', 'selectId', 'focus'])
  let select
  if (sHit) {
    if (isScalar(sHit.v)) select = ctx.cleanId(sHit.v, sHit.path)
    else ctx.warn(sHit.path, `select must be an item id, got ${describe(sHit.v)}; ignored`)
  }
  if (send === undefined && draft === undefined && set === undefined && select === undefined) {
    ctx.error(
      path,
      'action needs at least one of "send", "draft", "set" or "select"',
      'e.g. {"label": "Go", "send": "Please continue"}',
    )
    return undefined
  }
  const label = label0 ?? cutText(send ?? draft ?? select ?? 'Action', LIMITS.label)
  if (label0 === undefined) ctx.warn(path, `action has no "label"; using ${q(label)}`)
  const action = { label }
  put(action, 'send', send)
  put(action, 'draft', draft)
  put(action, 'set', set)
  if (select !== undefined) {
    action.select = select
    ctx.selectRefs.push({ id: select, path: sHit.path })
  }
  let primary = f.bool('primary', false)
  const tHit = f.find(['tone', 'variant', 'kind'])
  let tone = tHit
    ? enumValue(ctx, tHit.v, tHit.path, ENUMS.actionTone, undefined, ACTION_TONE_ALIASES)
    : undefined
  if (tone === undefined) tone = primary ? 'primary' : 'neutral'
  if (tone === 'primary') primary = true
  action.tone = tone
  action.primary = primary
  put(action, 'icon', f.icon())
  const cHit = f.find('confirm')
  if (cHit) {
    if (typeof cHit.v === 'boolean') {
      if (cHit.v) {
        ctx.warnOnce(
          'confirm:bool',
          cHit.path,
          '"confirm" should be the confirmation text; using "Are you sure?"',
        )
        action.confirm = 'Are you sure?'
      }
    } else put(action, 'confirm', ctx.text(cHit.v, cHit.path, { max: MAX_CONFIRM, multi: true }))
  }
  action.disabled = f.dynBool('disabled', false)
  put(action, 'hint', f.str(['hint', 'tooltip', 'description'], { max: LIMITS.hint }))
  return action
}

function actionItem(ctx, raw, path) {
  if (isScalar(raw)) {
    const text = ctx.text(raw, path, { max: LIMITS.send, multi: true })
    if (text === undefined) {
      ctx.warn(path, 'empty action skipped')
      return undefined
    }
    ctx.warnOnce(
      'action:string',
      path,
      `action given as text; read as {"label": ${q(text, 30)}, "send": ${q(text, 30)}}`,
      'use {"label": …, "send": …}',
    )
    return {
      label: cutText(text, LIMITS.label),
      send: text,
      tone: 'neutral',
      primary: false,
      disabled: false,
    }
  }
  const o = asObject(ctx, raw, path)
  if (!o) {
    ctx.warn(path, `action must be {"label": …, "send": …}, got ${describe(raw)}; skipped`)
    return undefined
  }
  const f = new Fields(ctx, o, path, 'action')
  const action = actionFrom(ctx, f, path)
  f.finish()
  return action
}

function actionsBlock(ctx, f, out, path, _depth, preset) {
  out.align = f.enumOf('align', ENUMS.actionsAlign, 'start', ALIGN_ALIASES)
  const hit = f.arr(['items', 'actions', 'buttons'], { max: LIMITS.actionItems })
  if (preset.single || (!hit && f.has(['send', 'draft']))) {
    const action = actionFrom(ctx, f, path)
    out.items = action ? [action] : []
    return action !== undefined
  }
  out.items = mapItems(hit, (raw, at) => actionItem(ctx, raw, at))
  if (!out.items.length && !hit) ctx.warn(path, 'actions block has no items')
  return true
}

/** type → normalizer. Each returns false when the block is unusable (an error was recorded). */
const BLOCKS = {
  stack: stackBlock,
  row: rowBlock,
  grid: gridBlock,
  columns: columnsBlock,
  card: cardBlock,
  text: textBlock,
  heading: headingBlock,
  kv: kvBlock,
  list: listBlock,
  table: tableBlock,
  code: codeBlock,
  stats: statsBlock,
  progress: progressBlock,
  chips: chipsBlock,
  callout: calloutBlock,
  divider: dividerBlock,
  steps: stepsBlock,
  player: playerBlock,
  chart: chartBlock,
  diagram: diagramBlock,
  html: htmlBlock,
  slider: sliderBlock,
  toggle: toggleBlock,
  choice: choiceBlock,
  input: inputBlock,
  actions: actionsBlock,
}

// ---------------------------------------------------------------------------------------------
// Board, tabs, state
// ---------------------------------------------------------------------------------------------

/** Sanitize `board.state`: valid variable names, text / number / boolean / list-of-text values. */
function normState(ctx, f) {
  const hit = f.obj(['state', 'variables', 'vars'])
  const state = {}
  if (!hit) return state
  let n = 0
  for (const key of Object.keys(hit.obj)) {
    const at = `${hit.path}.${key}`
    if (
      !VARIABLE_PATTERN.test(key) ||
      FORBIDDEN_VARIABLES.has(key) ||
      RESERVED_VARIABLES.includes(key)
    ) {
      ctx.warn(
        at,
        `"${key}" is not a valid variable name (letters, digits, _; not selected/tab/tabIndex); dropped`,
      )
      continue
    }
    if (n >= LIMITS.stateKeys) {
      ctx.warn(hit.path, `more than ${LIMITS.stateKeys} variables; the rest are dropped`)
      break
    }
    const v = hit.obj[key]
    const clean = (s, max) =>
      cutText(String(s).replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, ''), max)
    if (typeof v === 'string') state[key] = clean(v, LIMITS.send)
    else if (isFiniteNum(v) || typeof v === 'boolean') state[key] = v
    else if (Array.isArray(v) && v.every(isScalar)) {
      if (v.length > LIMITS.stateArray)
        ctx.warn(at, `${v.length} entries; only the first ${LIMITS.stateArray} are kept`)
      state[key] = v.slice(0, LIMITS.stateArray).map((x) => clean(x, LIMITS.label))
    } else {
      ctx.warn(
        at,
        `state values must be text, numbers, booleans or lists of text; got ${describe(v)}; dropped`,
      )
      continue
    }
    n++
  }
  return state
}

/** Tabs: a list, a JSON string, a single tab object, or a `{ "Label": [blocks] }` map. */
function readTabEntries(ctx, hit) {
  let v = hit.v
  if (typeof v === 'string') {
    const parsed = parseNested(v, '[') ?? parseNested(v, '{')
    if (parsed === undefined) {
      ctx.warn(hit.path, `"tabs" must be a list, got text ${q(v, 30)}; ignored`)
      return []
    }
    ctx.warnOnce('json:tabs', hit.path, '"tabs" was a JSON string; parsed it', 'pass real JSON')
    v = parsed
  }
  if (Array.isArray(v)) return v.map((raw, i) => ({ raw, at: `${hit.path}[${i}]` }))
  if (isObj(v)) {
    const single = Object.keys(v).some((k) =>
      ['blocks', 'children', 'label', 'title'].includes(canon(k)),
    )
    if (single) {
      ctx.warnOnce(
        'tabs:single',
        hit.path,
        '"tabs" should be a list but is a single tab object; wrapped it',
        '"tabs": [{"label": …, "blocks": […]}]',
      )
      return [{ raw: v, at: hit.path }]
    }
    ctx.warnOnce(
      'tabs:map',
      hit.path,
      '"tabs" was an object keyed by tab label; read each key as a label',
      '"tabs": [{"label": …, "blocks": […]}]',
    )
    return Object.keys(v).map((k) => {
      const t = v[k]
      const raw = Array.isArray(t)
        ? { label: k, blocks: t }
        : isObj(t)
          ? { label: k, ...t }
          : { label: k, blocks: [] }
      return { raw, at: `${hit.path}.${k}` }
    })
  }
  ctx.warn(hit.path, `"tabs" must be a list, got ${describe(v)}; ignored`)
  return []
}

function normTab(ctx, raw, path, index) {
  const o = asObject(ctx, raw, path)
  if (!o) {
    ctx.warn(
      path,
      `a tab must be an object like {"label": …, "blocks": […]}, got ${describe(raw)}; skipped`,
    )
    return undefined
  }
  const f = new Fields(ctx, o, path, 'tab')
  const tab = { id: '', label: '', hidden: false, blocks: [], links: [] }
  const idHit = f.find(['id', 'key'])
  if (idHit) {
    const id = ctx.cleanId(idHit.v, idHit.path)
    if (id !== undefined) {
      if (ctx.tabIds.has(id)) {
        ctx.error(
          idHit.path,
          `duplicate tab id "${id}" (first used at ${ctx.tabIds.get(id)})`,
          'tab ids must be unique',
        )
      } else ctx.tabIds.set(id, path)
      tab.id = id
    }
  }
  const label = f.str(['label', 'title', 'name', 'text'], { max: LIMITS.tabLabel })
  const icon = f.icon()
  const hidden = f.bool('hidden', false)
  ctx.flagged = []
  const bHit = f.arr(['blocks', 'children', 'items', 'content'], { pred: looksLikeBlocks })
  tab.blocks = bHit ? normBlocks(ctx, bHit.list, bHit.path, 1) : []
  if (!tab.blocks.length) ctx.warn(path, 'tab has no blocks')
  const links = readLinks(ctx, f.arr(['links', 'arrows', 'connections']))
  const sHit = f.find(['selected', 'select', 'initialSelection'])
  let selected
  if (sHit) selected = isScalar(sHit.v) ? ctx.cleanId(sHit.v, sHit.path) : undefined
  f.finish()
  const meta = {
    tab,
    index,
    flagged: ctx.flagged,
    links,
    selected,
    selectedPath: sHit ? sHit.path : path,
    label,
    icon,
    hidden,
    path,
  }
  ctx.tabMetas.push(meta)
  return tab
}

/** Assign final labels / ids / hidden flags once the number of tabs is known. */
function settleTabs(ctx, tabs) {
  for (const meta of ctx.tabMetas) {
    const { tab } = meta
    const single = tabs.length === 1
    tab.hidden = meta.hidden && single
    if (meta.hidden && !single)
      ctx.warn(meta.path, '"hidden" only applies to a board with a single tab; ignored')
    if (meta.label !== undefined) tab.label = meta.label
    else if (!tab.hidden) {
      tab.label = `Tab ${meta.index + 1}`
      ctx.warn(
        meta.path,
        `tab has no "label"; using "${tab.label}"`,
        'every tab needs a short label',
      )
    }
    if (meta.icon !== undefined) tab.icon = meta.icon
    if (!tab.id) {
      let n = meta.index + 1
      while (ctx.tabIds.has(`tab${n}`)) n++
      tab.id = `tab${n}`
      ctx.tabIds.set(tab.id, meta.path)
    }
  }
}

/** Find the board inside common wrappers: `[board]`, `{ "board": {…} }`, a JSON string, … */
function unwrapBoard(ctx, data) {
  let v = data
  const content = ['tabs', 'blocks', 'pages', 'children']
  for (let hop = 0; hop < 3; hop++) {
    if (typeof v === 'string') {
      const inner = parseNested(v, '{') ?? parseNested(v, '[')
      if (inner === undefined) break
      ctx.warnOnce(
        'json:board',
        '',
        'the board was a JSON string inside JSON; parsed it',
        'pass the board as an object',
      )
      v = inner
    } else if (Array.isArray(v) && v.length === 1 && (isObj(v[0]) || typeof v[0] === 'string')) {
      ctx.warnOnce(
        'board:list',
        '',
        'the board was wrapped in a list; used its only element',
        'pass the board object itself',
      )
      v = v[0]
    } else if (isObj(v) && !Object.keys(v).some((k) => content.includes(canon(k)))) {
      const keys = Object.keys(v)
      const wrap = keys.find(
        (k) =>
          ['board', 'spec', 'drawboard', 'arguments', 'args', 'input', 'params', 'data'].includes(
            canon(k),
          ) &&
          (isObj(v[k]) || typeof v[k] === 'string'),
      )
      if (wrap === undefined || keys.length > 2) break
      ctx.warnOnce(
        'board:wrap',
        '',
        `the board was nested under "${wrap}"; used it`,
        'pass the board fields at the top level',
      )
      v = v[wrap]
    } else break
  }
  return v
}

/** Every id-like value anywhere in the raw input (sanitized): derived ids must avoid them. */
function collectReservedIds(data) {
  const out = new Set()
  const stack = [data]
  for (let visited = 0; stack.length && visited < 100000; visited++) {
    const v = stack.pop()
    if (Array.isArray(v)) {
      for (const x of v) if (x !== null && typeof x === 'object') stack.push(x)
    } else if (isObj(v)) {
      for (const k of Object.keys(v)) {
        const x = v[k]
        if (canon(k) === 'id' && (typeof x === 'string' || isFiniteNum(x))) {
          const s = sanitizeId(String(x))
          if (s) out.add(s)
        } else if (x !== null && typeof x === 'object') stack.push(x)
      }
    }
  }
  return out
}

/** Build the (not yet finalized) board from parsed JSON. Returns null for a non-object. */
function buildBoard(ctx, data) {
  const raw = unwrapBoard(ctx, data)
  if (!isObj(raw)) {
    ctx.error(
      '',
      `a board must be a JSON object with "tabs" or "blocks", got ${describe(raw)}`,
      '{"title": "…", "blocks": [{"type": "card", "title": "…"}]}',
    )
    return null
  }
  ctx.reserved = collectReservedIds(raw)
  const f = new Fields(ctx, raw, '', 'board')
  const board = { v: 1 }
  const idHit = f.find('id')
  if (idHit) put(board, 'id', ctx.cleanId(idHit.v, idHit.path))
  put(board, 'title', f.str(['title', 'name'], { max: LIMITS.title }))
  put(board, 'subtitle', f.str(['subtitle', 'meta'], { max: LIMITS.subtitle }))
  put(board, 'icon', f.icon())
  const accent = f.tone('accent', 'brand')
  board.accent = accent === ACCENT_TONE ? 'brand' : accent
  board.detail = f.enumOf(['detail', 'detailMode', 'detailPosition'], ENUMS.detailMode, 'bottom', {
    below: 'bottom',
    right: 'side',
    sidebar: 'side',
    panel: 'side',
    expand: 'inline',
    expanded: 'inline',
  })
  put(
    board,
    'height',
    f.num('height', { min: LIMITS.boardHeight[0], max: LIMITS.boardHeight[1], int: true }),
  )
  put(board, 'footer', f.str(['footer', 'note'], { max: LIMITS.footer }))
  board.animate = f.bool(['animate', 'animation', 'animated'], true)
  board.state = normState(ctx, f)
  ctx.state = board.state

  const tHit = f.find(['tabs', 'pages'])
  const bHit = f.arr(['blocks', 'children', 'content', 'items'], { pred: looksLikeBlocks })
  const lHit = f.arr(['links', 'arrows', 'connections'])
  const tabs = []
  if (tHit) {
    let entries = readTabEntries(ctx, tHit)
    if (entries.length > LIMITS.maxTabs) {
      ctx.warn(tHit.path, `${entries.length} tabs; only the first ${LIMITS.maxTabs} are kept`)
      entries = entries.slice(0, LIMITS.maxTabs)
    }
    for (const e of entries) {
      const tab = normTab(ctx, e.raw, e.at, tabs.length)
      if (tab) tabs.push(tab)
    }
    if (tabs.length && bHit && bHit.list.length) {
      ctx.warn(
        bHit.path,
        '"blocks" is ignored because "tabs" is present',
        'put the blocks inside a tab',
      )
    }
  }
  if (!tabs.length && bHit && bHit.list.length) {
    ctx.flagged = []
    const blocks = normBlocks(ctx, bHit.list, bHit.path, 1)
    const tab = { id: 'main', label: '', hidden: true, blocks, links: [] }
    ctx.tabIds.set('main', 'blocks')
    ctx.tabMetas.push({
      tab,
      index: 0,
      flagged: ctx.flagged,
      links: readLinks(ctx, lHit),
      selected: undefined,
      selectedPath: '',
      label: '',
      icon: undefined,
      hidden: true,
      path: 'blocks',
    })
    tabs.push(tab)
  } else if (tabs.length && lHit) ctx.boardLinks = readLinks(ctx, lHit)
  if (!tabs.length) {
    if (!ctx.errorCount) {
      ctx.error(
        '',
        'the board has no content: it needs "tabs" (each with "blocks") or "blocks"',
        '{"title": "…", "blocks": [{"type": "card", "title": "…"}]}',
      )
    }
  } else if (!tabs.some((t) => t.blocks.length)) {
    ctx.error(tHit ? tHit.path : 'blocks', 'the board has no blocks', 'add at least one block')
  }
  settleTabs(ctx, tabs)
  f.finish()
  board.tabs = tabs
  return board
}

// ---------------------------------------------------------------------------------------------
// Finalization: ids, paths, selection, links, references, variables
// ---------------------------------------------------------------------------------------------

/** `b1…` for blocks, `s1…` for selectable items; never colliding with an existing id. */
function assignAutoIds(ctx) {
  const run = (list, prefix) => {
    let n = 1
    for (const obj of list) {
      while (ctx.ids.has(`${prefix}${n}`)) n++
      obj.id = `${prefix}${n}`
      ctx.ids.set(obj.id, 'auto')
      n++
    }
  }
  run(ctx.autoBlocks, 'b')
  run(ctx.autoItems, 's')
}

const refId = (s) => (ID_PATTERN.test(s) ? s : sanitizeId(s))

function finalize(ctx, board) {
  assignAutoIds(ctx)
  walkBlocks(board, (block, info) => {
    block._path = info.path
  })

  // what each tab contains
  const perTab = new Map()
  for (const tab of board.tabs)
    perTab.set(tab, { ids: new Set(), selectable: new Set(), cards: [] })
  const everyId = new Map()
  const selectable = new Set()
  walkBlocks(board, (block, info) => {
    const m = perTab.get(info.tab)
    if (block.id) {
      m.ids.add(block.id)
      everyId.set(block.id, info.tab.label || info.tab.id)
    }
    if (block.type === 'card' && block.detail) {
      m.selectable.add(block.id)
      selectable.add(block.id)
      m.cards.push(block)
    }
    for (const { item } of blockItems(block)) {
      if (!item.id) continue
      m.ids.add(item.id)
      everyId.set(item.id, info.tab.label || info.tab.id)
      if (item.detail) {
        m.selectable.add(item.id)
        selectable.add(item.id)
      }
    }
  })

  // initial selection per tab
  for (const meta of ctx.tabMetas) {
    const m = perTab.get(meta.tab)
    let sel
    if (meta.selected !== undefined) {
      if (m.selectable.has(meta.selected)) sel = meta.selected
      else {
        ctx.warn(
          meta.selectedPath,
          `selected id "${meta.selected}" is not a selectable item of this tab (a card, list item, row, chip, step or node with a "detail"); ignored`,
        )
      }
    }
    if (sel === undefined && meta.flagged.length) sel = meta.flagged[0].obj.id
    const extra = meta.flagged.filter((x) => x.obj.id !== sel)
    if (extra.length)
      ctx.warn(
        extra[0].path,
        `more than one item is marked selected; "${sel}" is used`,
        'at most one item can be selected at a time',
      )
    if (sel !== undefined) meta.tab.selected = sel
    for (const card of m.cards) card.selected = card.id === sel
  }

  // links per tab (+ top-level links of a board with tabs)
  const toLink = (l) => {
    const out = { from: refId(l.from), to: refId(l.to) }
    put(out, 'label', l.label)
    out.style = l.style
    out.animated = l.animated
    out.arrow = l.arrow
    put(out, 'tone', l.tone)
    out.curve = l.curve
    return out
  }
  const missing = (l, ids) => {
    const miss = [refId(l.from), refId(l.to)].find((x) => !ids.has(x))
    if (miss === undefined) return undefined
    const elsewhere = everyId.get(miss)
    return `link endpoint "${miss}" ${elsewhere ? `is in tab "${elsewhere}", not in this tab` : 'is not an id in this tab'}; link dropped`
  }
  for (const meta of ctx.tabMetas) {
    const ids = perTab.get(meta.tab).ids
    for (const l of meta.links) {
      const why = missing(l, ids)
      if (why)
        ctx.warn(l._at, why, `ids: ${[...ids].slice(0, 8).join(', ')}${ids.size > 8 ? ', …' : ''}`)
      else meta.tab.links.push(toLink(l))
    }
  }
  for (const l of ctx.boardLinks) {
    const tab = board.tabs.find((t) => {
      const ids = perTab.get(t).ids
      return ids.has(refId(l.from)) && ids.has(refId(l.to))
    })
    if (!tab) {
      ctx.warn(
        l._at,
        `link ${q(l.from)} → ${q(l.to)} does not connect two ids of one tab; dropped`,
        'tabs carry their own "links"',
      )
      continue
    }
    ctx.warnOnce(
      'links:moved',
      l._at,
      `top-level "links" with tabs: moved into the tab that holds both ends (tab "${tab.label || tab.id}")`,
      'put "links" inside the tab',
    )
    tab.links.push(toLink(l))
  }
  for (const tab of board.tabs) {
    if (tab.links.length > MAX_TAB_LINKS) {
      ctx.warn(
        `tabs[${board.tabs.indexOf(tab)}].links`,
        `${tab.links.length} links; only the first ${MAX_TAB_LINKS} are kept`,
      )
      tab.links.length = MAX_TAB_LINKS
    }
  }

  // `select` targets of actions
  for (const ref of ctx.selectRefs) {
    if (selectable.has(ref.id)) continue
    ctx.warn(
      ref.path,
      everyId.has(ref.id)
        ? `select target "${ref.id}" has no "detail", so it cannot be selected`
        : `select target "${ref.id}" does not match any item id`,
      'give the card / item a "detail" and use its "id"',
    )
  }

  // variables used by expressions must be declared
  const declared = new Set([...Object.keys(board.state), ...RESERVED_VARIABLES, ...ctx.setKeys])
  walkBlocks(board, (block) => {
    if (CONTROL_TYPES.includes(block.type)) declared.add(block.id)
  })
  const fns = functionNames()
  const unknown = new Map()
  for (const use of ctx.exprUses) {
    for (const id of use.ids) {
      if (declared.has(id) || hasOwn(fns, id)) continue
      const u = unknown.get(id)
      if (u) u.count++
      else unknown.set(id, { path: use.path, count: 1 })
    }
  }
  for (const [id, u] of unknown) {
    ctx.warn(
      u.path,
      `unknown variable "${id}" in an expression${u.count > 1 ? ` (and ${u.count - 1} more place${u.count > 2 ? 's' : ''})` : ''}; declare it in "state" or give a control the id "${id}"`,
      'undeclared variables show \u2014 at runtime',
    )
  }
}

function emptyStats(bytes) {
  return {
    tabs: 0,
    blocks: 0,
    nodes: 0,
    edges: 0,
    links: 0,
    actions: 0,
    controls: 0,
    bytes,
    byType: {},
  }
}

/** @returns {Stats} */
function computeStats(board, bytes) {
  const stats = emptyStats(bytes)
  if (!board || !Array.isArray(board.tabs)) return stats
  stats.tabs = board.tabs.length
  for (const tab of board.tabs) stats.links += tab.links.length
  walkBlocks(board, (block) => {
    stats.blocks++
    stats.byType[block.type] = (stats.byType[block.type] ?? 0) + 1
    if (CONTROL_TYPES.includes(block.type)) stats.controls++
    if (block.type === 'diagram') {
      stats.nodes += block.nodes.length
      stats.edges += block.edges.length
    }
    if (block.type === 'actions') stats.actions += block.items.length
  })
  return stats
}

// ---------------------------------------------------------------------------------------------
// Input handling and public API
// ---------------------------------------------------------------------------------------------

/** Parse board text, repairing code fences, comments and trailing commas. */
function parseLoose(ctx, text) {
  try {
    return JSON.parse(text)
  } catch (first) {
    const fixed = repairJson(text)
    if (fixed !== text) {
      try {
        const v = JSON.parse(fixed)
        ctx.warn(
          '',
          'the board text was not strict JSON (code fence, comments or trailing commas); repaired it',
          'send plain JSON',
        )
        return v
      } catch {
        // fall through to the error below
      }
    }
    ctx.error(
      '',
      `the board is not valid JSON: ${short(first && first.message, 140)}`,
      'pass the board as a JSON object',
    )
    return undefined
  }
}

/**
 * Reduce the input to plain JSON data (this also neutralises frozen / null-prototype objects,
 * getters and class instances). Returns { data, bytes } or { bytes } after recording an error.
 */
function readInput(ctx, raw) {
  let text
  if (typeof raw === 'string') text = raw
  else {
    try {
      text = JSON.stringify(raw)
    } catch (e) {
      ctx.error(
        '',
        `the board cannot be read as JSON data (${short(e && e.message, 100)})`,
        'pass plain JSON: no cycles, BigInt or getters that throw',
      )
      return { bytes: 0 }
    }
    if (text === undefined) {
      ctx.error('', 'no board was given', 'pass the board as a JSON object')
      return { bytes: 0 }
    }
  }
  const bytes = utf8Length(text)
  if (bytes > ctx.maxSpecBytes) {
    ctx.error(
      '',
      `the board is ${bytes} bytes; the limit is ${ctx.maxSpecBytes}`,
      'cut content, or split it over several boards',
    )
    return { bytes }
  }
  const data = typeof raw === 'string' ? parseLoose(ctx, text) : JSON.parse(text)
  return data === undefined ? { bytes } : { data, bytes }
}

/**
 * Validate and normalize a board. Never throws and never mutates `raw`.
 *
 * @param {unknown} raw  the board (object) or its JSON text
 * @param {NormalizeOptions} [options]
 * @returns {{ board: Board | null, issues: Issue[], stats: Stats }}
 *   `board` is null iff any issue has level "error"
 */
export function normalizeBoard(raw, options) {
  let ctx
  try {
    ctx = new Ctx(options)
  } catch {
    ctx = new Ctx(undefined)
  }
  let board = null
  let bytes = 0
  try {
    const input = readInput(ctx, raw)
    bytes = input.bytes
    if ('data' in input) {
      board = buildBoard(ctx, input.data)
      if (board && !ctx.overflow) finalize(ctx, board)
    }
  } catch (e) {
    ctx.error(
      '',
      `internal error while validating the board: ${short(e && e.message, 120)}`,
      'simplify the board and try again',
    )
  }
  let stats
  try {
    stats = computeStats(board, bytes)
  } catch {
    stats = emptyStats(bytes)
  }
  return { board: ctx.errorCount > 0 ? null : board, issues: ctx.issues, stats }
}

/**
 * Format issues for a tool result: errors first, one `path: message (hint)` line each, at most
 * `max` lines plus an "… and N more" line. Lines get an `error` / `warn` tag only when both
 * levels are shown together.
 *
 * @param {Issue[]} issues
 * @param {number} [max]
 * @returns {string}
 */
export function formatIssues(issues, max = 12) {
  const list = Array.isArray(issues) ? issues.filter((i) => i && typeof i === 'object') : []
  const ordered = [
    ...list.filter((i) => i.level === 'error'),
    ...list.filter((i) => i.level !== 'error'),
  ]
  const limit = Number.isFinite(max) && max >= 1 ? Math.floor(max) : 12
  const shown = ordered.slice(0, limit)
  const mixed = shown.some((i) => i.level === 'error') && shown.some((i) => i.level !== 'error')
  const lines = shown.map((i) => {
    const tag = mixed ? (i.level === 'error' ? 'error ' : 'warn ') : ''
    const where = i.path ? `${i.path}: ` : ''
    const line = `${tag}${where}${String(i.message ?? '')}${i.hint ? ` (${i.hint})` : ''}`
    return clipText(line, 400)
  })
  if (ordered.length > shown.length) lines.push(`\u2026 and ${ordered.length - shown.length} more`)
  return lines.join('\n')
}
