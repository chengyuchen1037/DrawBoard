// Rich-text parser for board text (docs/SPEC.md §9): a deliberately small Markdown subset that
// produces DATA (an AST), never HTML. The renderer turns the AST into React elements.
//
//   blocks: paragraphs · # ## ### headings · - * + lists · 1. lists · > quotes · ``` fences · ---
//   inline: `code` · [text](http/https/mailto) · **bold** · *italic* / _italic_ · ~~strike~~ · \ escapes
//
// Everything else is literal text (including HTML tags). Input and output are size-bounded.
import { LIMITS } from './limits.js'

const MAX_NODES = 2000
const MAX_INLINE_DEPTH = 4
const MAX_QUOTE_DEPTH = 2

/**
 * Only absolute http(s) and mailto URLs are links; everything else (javascript:, data:, relative…) is not.
 * @param {unknown} href
 * @returns {string | null}
 */
export function safeUrl(href) {
  if (typeof href !== 'string') return null
  const url = href.trim()
  if (url.length === 0 || url.length > 2000) return null
  return /^(?:https?:\/\/|mailto:)[^\s<>"'`]+$/i.test(url) ? url : null
}

// ---------------------------------------------------------------------------------------------
// Inline
// ---------------------------------------------------------------------------------------------

const ESCAPABLE = new Set('\\`*_{}[]()#+-.!~>|<'.split(''))
const isSpace = (c) => c === undefined || /\s/.test(c)
const isWord = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c)

/** Index of the closing `delim` for an opener at `from`, honouring flanking rules; -1 if none. */
function findClose(text, from, delim) {
  let i = from
  while (i < text.length) {
    if (text[i] === '\\') {
      i += 2
      continue
    }
    if (text[i] === '`') {
      const run = /^`+/.exec(text.slice(i))[0]
      const end = text.indexOf(run, i + run.length)
      i = end < 0 ? i + run.length : end + run.length
      continue
    }
    if (text.startsWith(delim, i) && i > from) {
      const before = text[i - 1]
      const after = text[i + delim.length]
      const single = delim.length === 1
      const notRun = !single || (text[i + 1] !== delim && text[i - 1] !== delim)
      const flank = !isSpace(before)
      const wordOk = delim !== '_' || !isWord(after)
      if (flank && notRun && wordOk) return i
    }
    i += 1
  }
  return -1
}

function inlineNodes(text, depth, budget) {
  const out = []
  let buffer = ''
  const flush = () => {
    if (buffer) {
      out.push({ t: 'text', v: buffer })
      budget.nodes += 1
      buffer = ''
    }
  }
  const push = (node) => {
    flush()
    out.push(node)
    budget.nodes += 1
  }
  let i = 0
  while (i < text.length) {
    if (budget.nodes >= MAX_NODES) {
      buffer += text.slice(i)
      break
    }
    const c = text[i]
    if (c === '\\' && i + 1 < text.length && ESCAPABLE.has(text[i + 1])) {
      buffer += text[i + 1]
      i += 2
      continue
    }
    if (c === '\n') {
      push({ t: 'br' })
      i += 1
      continue
    }
    if (c === '`') {
      const run = /^`+/.exec(text.slice(i))[0]
      const end = text.indexOf(run, i + run.length)
      if (end > i + run.length - 1 && end >= 0) {
        const inner = text.slice(i + run.length, end).replace(/\n/g, ' ')
        push({
          t: 'code',
          v:
            inner.length > 2 && inner.startsWith(' ') && inner.endsWith(' ')
              ? inner.slice(1, -1)
              : inner,
        })
        i = end + run.length
        continue
      }
      buffer += run
      i += run.length
      continue
    }
    if (c === '[') {
      const close = findBracket(text, i)
      if (close > 0 && text[close + 1] === '(') {
        const end = findParen(text, close + 1)
        if (end > 0) {
          const href = safeUrl(
            text
              .slice(close + 2, end)
              .trim()
              .split(/\s+/)[0],
          )
          const label = text.slice(i + 1, close)
          const children =
            depth < MAX_INLINE_DEPTH
              ? inlineNodes(label, depth + 1, budget)
              : [{ t: 'text', v: label }]
          if (href) push({ t: 'a', href, c: children })
          else {
            flush()
            out.push(...children)
          }
          i = end + 1
          continue
        }
      }
    }
    if ((c === '*' || c === '_' || c === '~') && depth < MAX_INLINE_DEPTH) {
      const delim = text.startsWith(c.repeat(2), i) ? c.repeat(2) : c
      const usable = delim === '~' ? false : true
      const opensOk =
        usable && !isSpace(text[i + delim.length]) && (c !== '_' || !isWord(text[i - 1]))
      if (opensOk) {
        const close = findClose(text, i + delim.length, delim)
        if (close > 0) {
          const inner = inlineNodes(text.slice(i + delim.length, close), depth + 1, budget)
          const t = c === '~' ? 's' : delim.length === 2 ? 'b' : 'i'
          push({ t, c: inner })
          i = close + delim.length
          continue
        }
      }
      buffer += delim
      i += delim.length
      continue
    }
    buffer += c
    i += 1
  }
  flush()
  return out
}

/** Index of the `)` matching the `(` at `from` (nesting-aware), or -1. */
function findParen(text, from) {
  let level = 0
  for (let i = from; i < text.length; i += 1) {
    if (text[i] === '(') level += 1
    else if (text[i] === ')') {
      level -= 1
      if (level === 0) return i
    }
  }
  return -1
}

/** Index of the `]` matching the `[` at `from` (nesting-aware), or -1. */
function findBracket(text, from) {
  let level = 0
  for (let i = from; i < text.length; i += 1) {
    if (text[i] === '\\') i += 1
    else if (text[i] === '[') level += 1
    else if (text[i] === ']') {
      level -= 1
      if (level === 0) return i
    }
  }
  return -1
}

/**
 * Parse inline markup.
 * @param {string} text
 * @returns {Array<{t:'text',v:string}|{t:'b'|'i'|'s',c:any[]}|{t:'code',v:string}|{t:'a',href:string,c:any[]}|{t:'br'}>}
 */
export function parseInline(text) {
  if (typeof text !== 'string' || text === '') return []
  const source = text.replace(/\r\n?/g, '\n').slice(0, LIMITS.richTextChars)
  return inlineNodes(source, 0, { nodes: 0 })
}

// ---------------------------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------------------------

const FENCE = /^\s*```\s*([\w+#.-]*)\s*$/
const HR = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/
const HEADING = /^\s{0,3}(#{1,3})\s+(.*?)\s*#*\s*$/
// `HEADING` backtracks cubically on a long run of whitespace (`# a` + thousands of spaces + `x`).
// Measured on Node 24, the worst line of exactly this many characters costs about 1 ms (400
// characters: about 6.5 ms, 800: about 44 ms, 2,400: about 1 s). A line longer than this is never a
// heading and is read as plain paragraph text.
const MAX_HEADING_LINE = 200
const BULLET = /^(\s*)[-*+]\s+(.*)$/
const ORDERED = /^(\s*)\d+[.)]\s+(.*)$/
const QUOTE = /^\s{0,3}>\s?(.*)$/

/** The match of an ATX heading line, or null (always null for lines over MAX_HEADING_LINE). */
function matchHeading(line) {
  return line.length > MAX_HEADING_LINE ? null : HEADING.exec(line)
}

function startsBlock(line) {
  return (
    FENCE.test(line) ||
    HR.test(line) ||
    matchHeading(line) !== null ||
    BULLET.test(line) ||
    ORDERED.test(line) ||
    QUOTE.test(line)
  )
}

function blockNodes(lines, depth, budget) {
  const blocks = []
  let i = 0
  const add = (block) => {
    budget.nodes += 1
    blocks.push(block)
  }
  while (i < lines.length && budget.nodes < MAX_NODES) {
    const line = lines[i]
    if (line.trim() === '') {
      i += 1
      continue
    }
    const fence = FENCE.exec(line)
    if (fence) {
      const body = []
      i += 1
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        body.push(lines[i])
        i += 1
      }
      i += 1 // closing fence (or EOF)
      add({ type: 'code', lang: fence[1] || '', text: body.join('\n') })
      continue
    }
    if (HR.test(line)) {
      add({ type: 'hr' })
      i += 1
      continue
    }
    const heading = matchHeading(line)
    if (heading) {
      add({ type: 'h', level: heading[1].length, children: inlineNodes(heading[2], 0, budget) })
      i += 1
      continue
    }
    if (QUOTE.test(line)) {
      const inner = []
      while (i < lines.length && QUOTE.test(lines[i])) {
        inner.push(QUOTE.exec(lines[i])[1])
        i += 1
      }
      add({
        type: 'quote',
        children:
          depth < MAX_QUOTE_DEPTH
            ? blockNodes(inner, depth + 1, budget)
            : [{ type: 'p', children: inlineNodes(inner.join('\n'), 0, budget) }],
      })
      continue
    }
    const bullet = BULLET.exec(line)
    const ordered = bullet ? null : ORDERED.exec(line)
    if (bullet || ordered) {
      const pattern = bullet ? BULLET : ORDERED
      const items = []
      while (i < lines.length) {
        const match = pattern.exec(lines[i])
        if (match && !HR.test(lines[i])) {
          items.push([match[2]])
          i += 1
          continue
        }
        // indented continuation of the previous item
        if (items.length > 0 && /^\s{2,}\S/.test(lines[i]) && !startsBlock(lines[i].trim())) {
          items[items.length - 1].push(lines[i].trim())
          i += 1
          continue
        }
        break
      }
      add({
        type: bullet ? 'ul' : 'ol',
        items: items.map((parts) => inlineNodes(parts.join('\n'), 0, budget)),
      })
      continue
    }
    const paragraph = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      (paragraph.length === 0 || !startsBlock(lines[i]))
    ) {
      // trimEnd, not /\s+$/: that pattern is quadratic on a long run of whitespace before text
      paragraph.push(lines[i].trimEnd())
      i += 1
    }
    add({ type: 'p', children: inlineNodes(paragraph.join('\n'), 0, budget) })
  }
  return blocks
}

/**
 * Parse block-level markup.
 * @param {string} text
 * @returns {Array<object>} `{type:'p'|'h'|'ul'|'ol'|'code'|'quote'|'hr', …}` nodes
 */
export function parseBlocks(text) {
  if (typeof text !== 'string' || text === '') return []
  const source = text.replace(/\r\n?/g, '\n').slice(0, LIMITS.richTextChars)
  return blockNodes(source.split('\n'), 0, { nodes: 0 })
}

// ---------------------------------------------------------------------------------------------
// Plain text
// ---------------------------------------------------------------------------------------------

function inlinePlain(nodes) {
  return nodes
    .map((node) => {
      if (node.t === 'text' || node.t === 'code') return node.v
      if (node.t === 'br') return ' '
      return inlinePlain(node.c ?? [])
    })
    .join('')
}

function blockPlain(block) {
  switch (block.type) {
    case 'p':
    case 'h':
      return inlinePlain(block.children)
    case 'ul':
      return block.items.map((item) => `• ${inlinePlain(item)}`).join('\n')
    case 'ol':
      return block.items.map((item, index) => `${index + 1}. ${inlinePlain(item)}`).join('\n')
    case 'code':
      return block.text
    case 'quote':
      return block.children.map(blockPlain).join('\n')
    default:
      return ''
  }
}

/**
 * Strip all markup (for tooltips, aria-labels and copying).
 * @param {string} text
 * @returns {string}
 */
export function plainText(text) {
  return parseBlocks(text)
    .map(blockPlain)
    .filter((part) => part !== '')
    .join('\n')
}
