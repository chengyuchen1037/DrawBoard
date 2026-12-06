// Safe expression engine for `{{ … }}` templates (docs/SPEC.md §8).
//
// A hand-written tokenizer + Pratt parser + AST interpreter: no eval, no `Function`, no property
// access, no assignment, no loops. Scopes are plain objects read through own-property lookups only.
// `evaluate()` and `interpolate()` never throw — failures yield `undefined` (shown as "—").
import { LIMITS } from './limits.js'

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key)
const CONSTANTS = Object.freeze({ PI: Math.PI, E: Math.E })

// ---------------------------------------------------------------------------------------------
// Value helpers
// ---------------------------------------------------------------------------------------------

const NUMERIC = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/

/** Number coercion: numbers, booleans and decimal strings; everything else (incl. '' / null) is NaN. */
function toNum(value) {
  if (typeof value === 'number') return value
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'string') {
    const text = value.trim()
    return NUMERIC.test(text) ? Number(text) : Number.NaN
  }
  return Number.NaN
}

/** Truthiness: JS rules, except that empty arrays are falsy and NaN is falsy. */
function truthy(value) {
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'number') return value !== 0 && !Number.isNaN(value)
  return Boolean(value)
}

/**
 * Format a value for display (numbers ≤ 6 decimals without float noise; null/undefined/NaN/∞ → "—").
 * @param {unknown} value
 * @returns {string}
 */
export function formatValue(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '—'
    if (Math.abs(value) >= 1e15) return String(value)
    return String(Number(value.toFixed(6)))
  }
  if (value === null || value === undefined) return '—'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (Array.isArray(value)) return value.map(formatValue).join(', ')
  return String(value)
}

/** Text used when concatenating with `+` (nullish → '' instead of "—"). */
function toStr(value) {
  return value === null || value === undefined ? '' : formatValue(value)
}

function looseEquals(a, b) {
  if (a === null || a === undefined || b === null || b === undefined) {
    return (a === null || a === undefined) && (b === null || b === undefined)
  }
  if (Array.isArray(a) || Array.isArray(b)) return toStr(a) === toStr(b)
  const x = toNum(a)
  const y = toNum(b)
  if (!Number.isNaN(x) && !Number.isNaN(y)) return x === y
  return String(a) === String(b)
}

function compare(a, b) {
  const x = toNum(a)
  const y = toNum(b)
  if (!Number.isNaN(x) && !Number.isNaN(y)) return x < y ? -1 : x > y ? 1 : 0
  if (a === null || a === undefined || b === null || b === undefined) return Number.NaN
  const s = String(a)
  const t = String(b)
  return s < t ? -1 : s > t ? 1 : 0
}

const flatNumbers = (args) => args.flat(1).map(toNum)
const digits = (value, fallback) => {
  const n = toNum(value)
  return Number.isFinite(n) ? Math.min(20, Math.max(0, Math.trunc(n))) : fallback
}
const trimZeros = (n, d) => String(Number(n.toFixed(d)))
const pad2 = (n) => String(n).padStart(2, '0')

/**
 * `s` with every `from` replaced by `to`. The result is built piece by piece and cut off at the
 * string limit (truncated, like every other over-long result), so an amplifying replace of a long
 * `s` or `to` never allocates much more than that limit.
 */
function replaceText(s, from, to) {
  if (from === '') return clip(s)
  let out = ''
  let at = 0
  while (out.length <= LIMITS.interpolatedChars) {
    const hit = s.indexOf(from, at)
    if (hit < 0) return clip(out + s.slice(at))
    out += s.slice(at, hit) + to
    at = hit + from.length
  }
  return clip(out)
}

/** Function whitelist: name → [min args, max args, implementation]. */
const TABLE = {
  // math
  abs: [1, 1, (x) => Math.abs(toNum(x))],
  ceil: [1, 1, (x) => Math.ceil(toNum(x))],
  floor: [1, 1, (x) => Math.floor(toNum(x))],
  round: [
    1,
    2,
    (x, d) => {
      const f = 10 ** digits(d, 0)
      return Math.round(toNum(x) * f) / f
    },
  ],
  sqrt: [1, 1, (x) => Math.sqrt(toNum(x))],
  pow: [2, 2, (x, y) => toNum(x) ** toNum(y)],
  exp: [1, 1, (x) => Math.exp(toNum(x))],
  log: [1, 1, (x) => Math.log(toNum(x))],
  log2: [1, 1, (x) => Math.log2(toNum(x))],
  log10: [1, 1, (x) => Math.log10(toNum(x))],
  sin: [1, 1, (x) => Math.sin(toNum(x))],
  cos: [1, 1, (x) => Math.cos(toNum(x))],
  tan: [1, 1, (x) => Math.tan(toNum(x))],
  sign: [1, 1, (x) => Math.sign(toNum(x))],
  hypot: [1, 8, (...a) => Math.hypot(...flatNumbers(a))],
  min: [1, 16, (...a) => (a.length ? Math.min(...flatNumbers(a)) : Number.NaN)],
  max: [1, 16, (...a) => (a.length ? Math.max(...flatNumbers(a)) : Number.NaN)],
  clamp: [3, 3, (x, lo, hi) => Math.min(Math.max(toNum(x), toNum(lo)), toNum(hi))],
  // formatting
  fixed: [
    1,
    2,
    (x, d) => {
      const n = toNum(x)
      return Number.isFinite(n) ? n.toFixed(digits(d, 0)) : '—'
    },
  ],
  pct: [
    1,
    2,
    (x, d) => {
      const n = toNum(x)
      return Number.isFinite(n) ? `${(n * 100).toFixed(digits(d, 0))}%` : '—'
    },
  ],
  si: [
    1,
    2,
    (x, d) => {
      const n = toNum(x)
      if (!Number.isFinite(n)) return '—'
      const places = digits(d, 1)
      const abs = Math.abs(n)
      const units = [
        [1e12, 'T'],
        [1e9, 'G'],
        [1e6, 'M'],
        [1e3, 'k'],
      ]
      for (const [size, suffix] of units) {
        if (abs >= size) return `${trimZeros(n / size, places)}${suffix}`
      }
      return trimZeros(n, places)
    },
  ],
  bytes: [
    1,
    2,
    (x, d) => {
      let n = toNum(x)
      if (!Number.isFinite(n)) return '—'
      const places = digits(d, 1)
      const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB']
      let i = 0
      while (Math.abs(n) >= 1024 && i < units.length - 1) {
        n /= 1024
        i += 1
      }
      return `${i === 0 ? String(Math.round(n)) : trimZeros(n, places)} ${units[i]}`
    },
  ],
  dur: [
    1,
    1,
    (x) => {
      const n = toNum(x)
      if (!Number.isFinite(n) || n < 0) return '—'
      if (n < 60) return `${trimZeros(n, 1)}s`
      const total = Math.round(n)
      const s = total % 60
      const m = Math.floor(total / 60) % 60
      const h = Math.floor(total / 3600)
      return h > 0 ? `${h}h ${pad2(m)}m ${pad2(s)}s` : `${m}m ${pad2(s)}s`
    },
  ],
  num: [1, 1, (x) => toNum(x)],
  str: [1, 1, (x) => toStr(x)],
  // text / arrays
  len: [1, 1, (x) => (typeof x === 'string' || Array.isArray(x) ? x.length : Number.NaN)],
  upper: [1, 1, (x) => toStr(x).toUpperCase()],
  lower: [1, 1, (x) => toStr(x).toLowerCase()],
  trim: [1, 1, (x) => toStr(x).trim()],
  includes: [
    2,
    2,
    (x, y) =>
      Array.isArray(x) ? x.some((item) => looseEquals(item, y)) : toStr(x).includes(toStr(y)),
  ],
  startsWith: [2, 2, (x, y) => toStr(x).startsWith(toStr(y))],
  endsWith: [2, 2, (x, y) => toStr(x).endsWith(toStr(y))],
  join: [
    1,
    2,
    (x, sep) =>
      (Array.isArray(x) ? x.map(toStr) : [toStr(x)]).join(sep === undefined ? ', ' : toStr(sep)),
  ],
  replace: [3, 3, (s, from, to) => replaceText(toStr(s), toStr(from), toStr(to))],
  sum: [1, 32, (...a) => flatNumbers(a).reduce((acc, n) => acc + n, 0)],
  avg: [
    1,
    32,
    (...a) => {
      const nums = flatNumbers(a)
      return nums.length ? nums.reduce((acc, n) => acc + n, 0) / nums.length : Number.NaN
    },
  ],
  count: [1, 1, (x) => (Array.isArray(x) ? x.length : x === null || x === undefined ? 0 : 1)],
  if: [3, 3, (c, a, b) => (truthy(c) ? a : b)],
}

/** The whitelist as plain functions (exported for tests and docs). */
export const FUNCTIONS = Object.freeze(
  Object.fromEntries(Object.entries(TABLE).map(([name, [, , fn]]) => [name, fn])),
)
export const FUNCTION_NAMES = Object.freeze(Object.keys(TABLE))

// ---------------------------------------------------------------------------------------------
// Tokenizer
// ---------------------------------------------------------------------------------------------

const OPERATORS = [
  '===',
  '!==',
  '??',
  '||',
  '&&',
  '==',
  '!=',
  '<=',
  '>=',
  '**',
  '<',
  '>',
  '+',
  '-',
  '*',
  '/',
  '%',
  '!',
  '(',
  ')',
  ',',
  '?',
  ':',
]

function tokenize(source) {
  const tokens = []
  let i = 0
  while (i < source.length) {
    const c = source[i]
    if (/\s/.test(c)) {
      i += 1
      continue
    }
    const numeric = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(source.slice(i, i + 40))
    if (numeric && (/\d/.test(c) || (c === '.' && /\d/.test(source[i + 1] ?? '')))) {
      tokens.push({ k: 'num', v: Number(numeric[0]) })
      i += numeric[0].length
      continue
    }
    if (c === "'" || c === '"') {
      let out = ''
      let j = i + 1
      let closed = false
      while (j < source.length) {
        const d = source[j]
        if (d === '\\' && j + 1 < source.length) {
          const e = source[j + 1]
          out += e === 'n' ? '\n' : e === 't' ? '\t' : e
          j += 2
          continue
        }
        if (d === c) {
          closed = true
          break
        }
        out += d
        j += 1
      }
      if (!closed) throw new Error('unterminated string')
      tokens.push({ k: 'str', v: out })
      i = j + 1
      continue
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(i, i + 80))
    if (id) {
      tokens.push({ k: 'id', v: id[0] })
      i += id[0].length
      continue
    }
    const op = OPERATORS.find((candidate) => source.startsWith(candidate, i))
    if (!op) throw new Error(`unexpected character "${c}"`)
    tokens.push({ k: 'op', v: op })
    i += op.length
  }
  return tokens
}

// ---------------------------------------------------------------------------------------------
// Parser (Pratt)
// ---------------------------------------------------------------------------------------------

/** operator → [binding power, right-associative] */
const INFIX = {
  '??': [2],
  '||': [3],
  '&&': [4],
  '==': [5],
  '!=': [5],
  '===': [5],
  '!==': [5],
  '<': [6],
  '<=': [6],
  '>': [6],
  '>=': [6],
  '+': [7],
  '-': [7],
  '*': [8],
  '/': [8],
  '%': [8],
  '**': [10, true],
}
const UNARY_BP = 9

function parse(source) {
  const tokens = tokenize(source)
  const identifiers = new Set()
  let pos = 0
  let nodes = 0
  let depth = 0

  const peek = () => tokens[pos]
  const next = () => tokens[pos++]
  const isOp = (token, value) => token?.k === 'op' && token.v === value
  const node = (value) => {
    nodes += 1
    if (nodes > LIMITS.expressionNodes) throw new Error('expression is too complex')
    return value
  }
  const enter = () => {
    depth += 1
    if (depth > LIMITS.expressionDepth) throw new Error('expression is nested too deeply')
  }
  const expect = (value) => {
    if (!isOp(peek(), value)) throw new Error(`expected "${value}"`)
    pos += 1
  }

  function ternary() {
    enter()
    const cond = binary(2)
    if (isOp(peek(), '?')) {
      pos += 1
      const a = ternary()
      expect(':')
      const b = ternary()
      depth -= 1
      return node({ t: 'cond', c: cond, a, b })
    }
    depth -= 1
    return cond
  }

  function binary(minBp) {
    let left = prefix()
    for (;;) {
      const token = peek()
      if (token?.k !== 'op' || !hasOwn(INFIX, token.v)) break
      const [bp, right] = INFIX[token.v]
      if (bp < minBp) break
      pos += 1
      const rhs = binary(right ? bp : bp + 1)
      const logical = token.v === '&&' || token.v === '||' || token.v === '??'
      left = node({ t: logical ? 'log' : 'bin', op: token.v, a: left, b: rhs })
    }
    return left
  }

  function prefix() {
    enter()
    const token = next()
    if (!token) throw new Error('unexpected end of expression')
    let result
    if (token.k === 'num') result = node({ t: 'lit', v: token.v })
    else if (token.k === 'str') result = node({ t: 'lit', v: token.v })
    else if (token.k === 'id') {
      if (token.v === 'true') result = node({ t: 'lit', v: true })
      else if (token.v === 'false') result = node({ t: 'lit', v: false })
      else if (token.v === 'null') result = node({ t: 'lit', v: null })
      else if (isOp(peek(), '(')) {
        if (!hasOwn(TABLE, token.v)) throw new Error(`unknown function "${token.v}"`)
        pos += 1
        const args = []
        if (!isOp(peek(), ')')) {
          for (;;) {
            args.push(ternary())
            if (isOp(peek(), ',')) pos += 1
            else break
          }
        }
        expect(')')
        const [min, max] = TABLE[token.v]
        if (args.length < min || args.length > max) {
          throw new Error(
            `${token.v}() takes ${min === max ? min : `${min}–${max}`} argument(s), got ${args.length}`,
          )
        }
        result = node({ t: 'call', name: token.v, args })
      } else {
        if (!hasOwn(CONSTANTS, token.v)) identifiers.add(token.v)
        result = node({ t: 'id', name: token.v })
      }
    } else if (token.k === 'op' && token.v === '(') {
      result = ternary()
      expect(')')
    } else if (token.k === 'op' && (token.v === '!' || token.v === '-' || token.v === '+')) {
      result = node({ t: 'un', op: token.v, a: binary(UNARY_BP) })
    } else {
      throw new Error(`unexpected "${token.v}"`)
    }
    depth -= 1
    return result
  }

  const ast = ternary()
  if (pos < tokens.length) throw new Error(`unexpected "${tokens[pos].v}"`)
  return { ast, identifiers: [...identifiers] }
}

// ---------------------------------------------------------------------------------------------
// Interpreter
// ---------------------------------------------------------------------------------------------

function run(ast, scope) {
  switch (ast.t) {
    case 'lit':
      return ast.v
    case 'id':
      if (hasOwn(CONSTANTS, ast.name)) return CONSTANTS[ast.name]
      return scope && hasOwn(scope, ast.name) ? scope[ast.name] : undefined
    case 'un': {
      const v = run(ast.a, scope)
      return ast.op === '!' ? !truthy(v) : ast.op === '-' ? -toNum(v) : toNum(v)
    }
    case 'log': {
      const left = run(ast.a, scope)
      if (ast.op === '&&') return truthy(left) ? run(ast.b, scope) : left
      if (ast.op === '||') return truthy(left) ? left : run(ast.b, scope)
      return left === null || left === undefined ? run(ast.b, scope) : left
    }
    case 'cond':
      return truthy(run(ast.c, scope)) ? run(ast.a, scope) : run(ast.b, scope)
    case 'call':
      // every string a function returns is clipped, so no intermediate result can grow unbounded
      return clip(TABLE[ast.name][2](...ast.args.map((arg) => run(arg, scope))))
    default: {
      const a = run(ast.a, scope)
      const b = run(ast.b, scope)
      switch (ast.op) {
        case '+':
          return typeof a === 'string' || typeof b === 'string'
            ? clip(toStr(a) + toStr(b))
            : toNum(a) + toNum(b)
        case '-':
          return toNum(a) - toNum(b)
        case '*':
          return toNum(a) * toNum(b)
        case '/':
          return toNum(a) / toNum(b)
        case '%':
          return toNum(a) % toNum(b)
        case '**':
          return toNum(a) ** toNum(b)
        case '==':
          return looseEquals(a, b)
        case '!=':
          return !looseEquals(a, b)
        case '===':
          return a === b
        case '!==':
          return a !== b
        case '<':
          return compare(a, b) < 0
        case '<=':
          return compare(a, b) <= 0
        case '>':
          return compare(a, b) > 0
        case '>=':
          return compare(a, b) >= 0
        default:
          return undefined
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Compile / evaluate
// ---------------------------------------------------------------------------------------------

const CACHE_SIZE = 500
const compiled = new Map()

/**
 * Parse an expression (cached).
 * @param {string} source
 * @returns {{ ok: true, ast: object, identifiers: string[] } | { ok: false, error: string }}
 */
export function compile(source) {
  if (typeof source !== 'string') return { ok: false, error: 'expression must be a string' }
  const hit = compiled.get(source)
  if (hit) {
    compiled.delete(source)
    compiled.set(source, hit)
    return hit
  }
  let result
  if (source.length > LIMITS.expressionChars) {
    result = { ok: false, error: `expression is longer than ${LIMITS.expressionChars} characters` }
  } else if (source.trim() === '') {
    result = { ok: false, error: 'empty expression' }
  } else {
    try {
      result = { ok: true, ...parse(source) }
    } catch (error) {
      result = { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }
  compiled.set(source, result)
  if (compiled.size > CACHE_SIZE) compiled.delete(compiled.keys().next().value)
  return result
}

/**
 * Cut a string to the interpolation limit. Applied to the final result and to every intermediate
 * one (function results and `+`).
 */
function clip(value) {
  return typeof value === 'string' && value.length > LIMITS.interpolatedChars
    ? value.slice(0, LIMITS.interpolatedChars)
    : value
}

/**
 * Evaluate one expression (no braces). Never throws; returns `undefined` on any error.
 * @param {string} source
 * @param {Record<string, any>} [scope]
 * @returns {any}
 */
export function evaluate(source, scope) {
  const program = compile(source)
  if (!program.ok) return undefined
  try {
    return clip(run(program.ast, scope))
  } catch {
    return undefined
  }
}

// ---------------------------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------------------------

const templates = new Map()

/**
 * Split a template into literal and `{{ expr }}` parts (quote-aware; `\{{` escapes).
 * @returns {{ parts: Array<{ lit?: string, expr?: string }>, unterminated: boolean }}
 */
function splitTemplate(template) {
  const hit = templates.get(template)
  if (hit) return hit
  const parts = []
  let literal = ''
  let unterminated = false
  let i = 0
  while (i < template.length) {
    if (template.startsWith('\\{{', i)) {
      literal += '{{'
      i += 3
      continue
    }
    if (!template.startsWith('{{', i)) {
      literal += template[i]
      i += 1
      continue
    }
    let j = i + 2
    let quote = ''
    let end = -1
    while (j < template.length) {
      const c = template[j]
      if (quote) {
        if (c === '\\') j += 1
        else if (c === quote) quote = ''
      } else if (c === "'" || c === '"') quote = c
      else if (c === '}' && template[j + 1] === '}') {
        end = j
        break
      }
      j += 1
    }
    if (end < 0) {
      unterminated = true
      literal += template.slice(i)
      i = template.length
      break
    }
    if (literal) parts.push({ lit: literal })
    literal = ''
    parts.push({ expr: template.slice(i + 2, end) })
    i = end + 2
  }
  if (literal) parts.push({ lit: literal })
  const result = { parts, unterminated }
  templates.set(template, result)
  if (templates.size > CACHE_SIZE) templates.delete(templates.keys().next().value)
  return result
}

/**
 * Does `value` contain template syntax?
 * @param {unknown} value
 */
export function isDynamic(value) {
  return typeof value === 'string' && value.includes('{{')
}

/**
 * Expand `{{ expr }}` segments. Non-strings and strings without `{{` are returned unchanged; a
 * string that is exactly one expression keeps the expression's type; otherwise the result is text.
 * @param {unknown} template
 * @param {Record<string, any>} [scope]
 * @returns {any}
 */
export function interpolate(template, scope) {
  if (typeof template !== 'string' || !template.includes('{{')) return template
  const { parts } = splitTemplate(template)
  const exprs = parts.filter((part) => part.expr !== undefined)
  if (
    exprs.length === 1 &&
    parts.every((part) => part.expr !== undefined || part.lit.trim() === '')
  ) {
    return evaluate(exprs[0].expr, scope)
  }
  let out = ''
  for (const part of parts) {
    out += part.expr === undefined ? part.lit : formatValue(evaluate(part.expr, scope))
    if (out.length > LIMITS.interpolatedChars) return out.slice(0, LIMITS.interpolatedChars)
  }
  return out
}

const FALSY_TEXT = new Set(['', 'false', '0', 'null', 'undefined', '—', 'nan'])

/**
 * Resolve a boolean-ish value: booleans pass through; strings are interpolated first.
 * @param {unknown} value
 * @param {Record<string, any>} [scope]
 * @param {boolean} [fallback]
 */
export function resolveBool(value, scope, fallback = false) {
  if (typeof value === 'boolean') return value
  if (value === undefined || value === null) return fallback
  const out = typeof value === 'string' ? interpolate(value, scope) : value
  if (typeof out === 'string') return !FALSY_TEXT.has(out.trim().toLowerCase())
  if (out === undefined || out === null) return false
  return truthy(out)
}

/**
 * Resolve a number: numbers pass through (if finite); strings are interpolated and coerced.
 * @param {unknown} value
 * @param {Record<string, any>} [scope]
 * @param {number} [fallback]
 */
export function resolveNumber(value, scope, fallback = 0) {
  const out = typeof value === 'string' ? interpolate(value, scope) : value
  const n = typeof out === 'number' ? out : typeof out === 'string' ? toNum(out) : Number.NaN
  return Number.isFinite(n) ? n : fallback
}

/**
 * Diagnose a template for the validator: every syntax problem plus the variables it references.
 * @param {string} template
 * @returns {{ errors: string[], identifiers: string[] }}
 */
export function checkTemplate(template) {
  const errors = []
  const identifiers = new Set()
  if (typeof template !== 'string' || !template.includes('{{')) return { errors, identifiers: [] }
  const { parts, unterminated } = splitTemplate(template)
  if (unterminated) errors.push('unterminated "{{" (missing "}}")')
  for (const part of parts) {
    if (part.expr === undefined) continue
    const program = compile(part.expr)
    if (!program.ok) errors.push(`{{ ${part.expr.trim()} }}: ${program.error}`)
    else for (const name of program.identifiers) identifiers.add(name)
  }
  return { errors, identifiers: [...identifiers] }
}
