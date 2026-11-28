// Rich text: the small Markdown subset of SPEC §9, rendered as React elements.
// The parser (src/shared/markdown.js) only ever produces an AST, never HTML; this file maps the
// AST to elements. Text is always a React text child, so `<img onerror=…>` in a string is shown
// as text; links go through safeUrl() (http/https/mailto) and open in a new tab with
// rel="noopener noreferrer". Callers pass already-interpolated text (`b.text(...)`).
import { useMemo } from 'react'
import { parseBlocks, parseInline, safeUrl } from '../../shared/markdown.js'

const MAX_DEPTH = 12

/** MdInline[] → React children. */
function renderInline(nodes, depth = 0) {
  if (!Array.isArray(nodes) || depth > MAX_DEPTH) return null
  return nodes.map((node, index) => {
    switch (node?.t) {
      case 'text':
        return typeof node.v === 'string' ? node.v : ''
      case 'b':
        return <strong key={index}>{renderInline(node.c, depth + 1)}</strong>
      case 'i':
        return <em key={index}>{renderInline(node.c, depth + 1)}</em>
      case 's':
        return <s key={index}>{renderInline(node.c, depth + 1)}</s>
      case 'code':
        return (
          <code key={index} className="dbd-rt-code">
            {typeof node.v === 'string' ? node.v : ''}
          </code>
        )
      case 'br':
        return <br key={index} />
      case 'a': {
        const href = typeof node.href === 'string' ? safeUrl(node.href) : null
        if (!href) return <span key={index}>{renderInline(node.c, depth + 1)}</span>
        return (
          <a key={index} className="dbd-rt-a" href={href} target="_blank" rel="noopener noreferrer">
            {renderInline(node.c, depth + 1)}
          </a>
        )
      }
      default:
        return null
    }
  })
}

/** MdBlock[] → React elements. */
function renderBlocks(blocks, depth = 0) {
  if (!Array.isArray(blocks) || depth > MAX_DEPTH) return null
  return blocks.map((block, index) => {
    switch (block?.type) {
      case 'p':
        return (
          <p key={index} className="dbd-rt-p">
            {renderInline(block.children)}
          </p>
        )
      case 'h': {
        const level = [1, 2, 3].includes(block.level) ? block.level : 2
        return (
          <div
            key={index}
            className="dbd-rt-h"
            data-level={level}
            role="heading"
            aria-level={Math.min(6, level + 3)}
          >
            {renderInline(block.children)}
          </div>
        )
      }
      case 'ul':
      case 'ol': {
        const Tag = block.type
        return (
          <Tag key={index} className="dbd-rt-list">
            {(Array.isArray(block.items) ? block.items : []).map((item, i) => (
              <li key={i}>{renderInline(item)}</li>
            ))}
          </Tag>
        )
      }
      case 'code':
        return (
          <pre key={index} className="dbd-rt-pre" data-lang={block.lang || undefined}>
            <code>{typeof block.text === 'string' ? block.text : ''}</code>
          </pre>
        )
      case 'quote':
        return (
          <blockquote key={index} className="dbd-rt-quote">
            {renderBlocks(block.children, depth + 1)}
          </blockquote>
        )
      case 'hr':
        return <hr key={index} className="dbd-rt-hr" />
      default:
        return null
    }
  })
}

/**
 * Render rich text.
 * @param {object} props
 * @param {string} [props.text]       the (already interpolated) source
 * @param {boolean} [props.inline]    inline marks only, no paragraphs/lists (for cells, kv values, badges)
 * @param {string} [props.className]
 */
export function RichText({ text, inline = false, className }) {
  const source =
    typeof text === 'string' ? text : text === undefined || text === null ? '' : String(text)
  const tree = useMemo(() => {
    if (source === '') return null
    try {
      return inline ? parseInline(source) : parseBlocks(source)
    } catch {
      return undefined
    }
  }, [source, inline])

  if (source === '') return null
  const cls = className ? `dbd-rt ${className}` : 'dbd-rt'
  if (inline) {
    // A parser failure degrades to the literal text rather than blanking the block.
    return <span className={`${cls} dbd-rt-inline`}>{tree ? renderInline(tree) : source}</span>
  }
  return (
    <div className={cls}>{tree ? renderBlocks(tree) : <p className="dbd-rt-p">{source}</p>}</div>
  )
}

export default RichText
