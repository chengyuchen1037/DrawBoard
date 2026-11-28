// Content blocks (SPEC §5): text, heading, kv, list, table, code, chips, callout, divider.
// Selectable items (list items, table rows, chips) go through useSelectable()/the board's detail
// index; everything dynamic goes through useBoard() (text/value/bool/num/tone).
import { useEffect, useMemo, useRef, useState } from 'react'
import { ENUMS } from '../../../shared/limits.js'
import { insideInteractive, useBoard, useSelectable } from '../context.js'
import { Icon } from '../icons.jsx'
import { RichText } from '../rich-text.jsx'

const isObject = (value) => value !== null && typeof value === 'object'
const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback)

/** `data-tone` value only when the tone actually colours something (neutral/unset → none). */
function toneAttr(b, tone) {
  if (tone === undefined || tone === null || tone === '') return undefined
  const resolved = b.tone(tone)
  return resolved === 'neutral' ? undefined : resolved
}

// ---------------------------------------------------------------------------------------------
// text, heading, divider
// ---------------------------------------------------------------------------------------------

/** @param {{ block: any }} props */
export function TextBlock({ block }) {
  const b = useBoard()
  return (
    <div
      className="dbd-text"
      data-size={pick(block.size, ENUMS.textSize, 'md')}
      data-align={pick(block.align, ENUMS.textAlign, 'start')}
      data-muted={block.muted ? 'true' : undefined}
      data-mono={block.mono ? 'true' : undefined}
      data-tone={toneAttr(b, block.tone)}
    >
      <RichText text={b.text(block.text)} />
    </div>
  )
}

/** @param {{ block: any }} props */
export function HeadingBlock({ block }) {
  const b = useBoard()
  const level = [1, 2, 3].includes(block.level) ? block.level : 2
  const badge = b.text(block.badge)
  return (
    <div className="dbd-heading" role="heading" aria-level={3 + level} data-level={level}>
      {block.icon ? (
        <span className="dbd-heading-icon">
          <Icon name={block.icon} size={level === 1 ? 20 : 17} />
        </span>
      ) : null}
      <span className="dbd-heading-text">{b.text(block.text)}</span>
      {badge ? <span className="dbd-badge">{badge}</span> : null}
    </div>
  )
}

/** @param {{ block: any }} props */
export function DividerBlock({ block }) {
  const b = useBoard()
  const label = b.text(block.label)
  return (
    <div
      className="dbd-divider"
      role="separator"
      aria-label={label || undefined}
      data-labeled={label ? 'true' : undefined}
    >
      {label ? <span className="dbd-divider-label">{label}</span> : null}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// kv
// ---------------------------------------------------------------------------------------------

function kvItems(items) {
  if (Array.isArray(items)) return items.filter(isObject)
  if (isObject(items)) return Object.entries(items).map(([k, v]) => ({ k, v }))
  return []
}

/** @param {{ block: any }} props */
export function KvBlock({ block }) {
  const b = useBoard()
  const items = kvItems(block.items)
  const cols = [1, 2, 3].includes(block.cols) ? block.cols : 1
  return (
    <dl className="dbd-kv" data-cols={cols}>
      {items.map((item, index) => (
        <div className="dbd-kv-row" key={index}>
          <dt className="dbd-kv-k">{b.text(item.k)}</dt>
          <dd
            className="dbd-kv-v"
            data-mono={item.mono ? 'true' : undefined}
            data-tone={toneAttr(b, item.tone)}
          >
            <RichText inline text={b.text(item.v)} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

// ---------------------------------------------------------------------------------------------
// list
// ---------------------------------------------------------------------------------------------

function ListItem({ item }) {
  const b = useBoard()
  const { props } = useSelectable(item.id, item.detail !== undefined)
  return (
    <li className="dbd-li">
      <div
        className="dbd-item"
        data-dbd-id={item.id}
        data-tone={toneAttr(b, item.tone)}
        data-has-icon={item.icon ? 'true' : undefined}
        {...props}
      >
        {item.icon ? (
          <span className="dbd-item-icon">
            <Icon name={item.icon} size={15} />
          </span>
        ) : null}
        <span className="dbd-item-text">
          <RichText inline text={b.text(item.text)} />
        </span>
      </div>
    </li>
  )
}

/** @param {{ block: any }} props */
export function ListBlock({ block }) {
  const items = (Array.isArray(block.items) ? block.items : [])
    .map((raw) => (typeof raw === 'string' ? { text: raw } : raw))
    .filter(isObject)
  const Tag = block.ordered === true ? 'ol' : 'ul'
  return (
    <Tag className="dbd-list" role="list" data-dense={block.dense ? 'true' : undefined}>
      {items.map((item, index) => (
        <ListItem key={typeof item.id === 'string' ? item.id : `#${index}`} item={item} />
      ))}
    </Tag>
  )
}

// ---------------------------------------------------------------------------------------------
// table
// ---------------------------------------------------------------------------------------------

/** Numeric value of a cell for sorting ("1,200", "12%", "530 ms" → number), else null. */
function sortNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const match =
    /^\s*([-+\u2212]?\d[\d,]*(?:\.\d+)?(?:e[-+]?\d+)?|[-+\u2212]?\.\d+)\s*[%a-zA-Z\u00b5\u00b0/]{0,8}\s*$/.exec(
      value,
    )
  if (!match) return null
  const number = Number(match[1].replace(/,/g, '').replace('\u2212', '-'))
  return Number.isFinite(number) ? number : null
}

/** Numeric-aware comparison: numbers by value (before text), text by natural order. */
export function compareCells(a, b) {
  const na = sortNumber(a)
  const nb = sortNumber(b)
  if (na !== null && nb !== null) return na - nb
  if (na !== null) return -1
  if (nb !== null) return 1
  return String(a ?? '').localeCompare(String(b ?? ''), undefined, {
    numeric: true,
    sensitivity: 'base',
  })
}

function tableColumns(block) {
  return (Array.isArray(block.columns) ? block.columns : []).map((col) => {
    const c = isObject(col) ? col : { label: typeof col === 'string' ? col : '' }
    return {
      label: typeof c.label === 'string' ? c.label : '',
      align: pick(c.align, ENUMS.tableAlign, 'start'),
      mono: c.mono === true,
      tone: c.tone,
      width: c.width,
      key: c.key,
    }
  })
}

function tableRows(block, columns) {
  return (Array.isArray(block.rows) ? block.rows : []).map((row) => {
    if (Array.isArray(row)) return { cells: row }
    if (!isObject(row)) return { cells: [] }
    const cells = Array.isArray(row.cells)
      ? row.cells
      : columns.map((col) => (col.key !== undefined ? row[col.key] : undefined))
    return { cells, id: row.id, detail: row.detail, tone: row.tone }
  })
}

function cssWidth(width) {
  if (typeof width === 'number' && Number.isFinite(width) && width > 0) return `${width}px`
  if (typeof width === 'string' && /^[\d.]+(px|%|em|rem|ch|fr)?$/.test(width.trim())) {
    return /^[\d.]+$/.test(width.trim()) ? `${width.trim()}px` : width.trim()
  }
  return undefined
}

function TableRow({ row, texts, columns }) {
  const b = useBoard()
  const { props } = useSelectable(row.id, row.detail !== undefined, 'row')
  return (
    <tr className="dbd-tr" data-dbd-id={row.id} data-tone={toneAttr(b, row.tone)} {...props}>
      {texts.map((text, ci) => {
        const col = columns[ci]
        return (
          <td
            key={ci}
            className="dbd-td"
            data-align={col?.align}
            data-mono={col?.mono ? 'true' : undefined}
            data-tone={toneAttr(b, col?.tone)}
          >
            <RichText inline text={text} />
          </td>
        )
      })}
    </tr>
  )
}

/** @param {{ block: any }} props */
export function TableBlock({ block }) {
  const b = useBoard()
  const [sort, setSort] = useState({ col: -1, dir: 'none' })
  const columns = useMemo(() => tableColumns(block), [block])
  const rows = useMemo(() => tableRows(block, columns), [block, columns])
  const colCount = Math.max(columns.length, ...rows.map((row) => row.cells.length), 0)
  const sortable = block.sortable === true
  const showHeader = columns.some((col) => col.label !== '')

  // Display text and sort keys are evaluated once per render from the authored cells.
  const texts = rows.map((row) =>
    Array.from({ length: colCount }, (_, ci) => b.text(row.cells[ci])),
  )
  const keys = rows.map((row) =>
    Array.from({ length: colCount }, (_, ci) => b.value(row.cells[ci])),
  )
  let order = rows.map((_, index) => index)
  if (sortable && sort.col >= 0 && sort.dir !== 'none') {
    const sign = sort.dir === 'asc' ? 1 : -1
    order = order.sort((i, j) => sign * compareCells(keys[i][sort.col], keys[j][sort.col]) || i - j)
  }

  const cycle = (ci) =>
    setSort((prev) => {
      if (prev.col !== ci) return { col: ci, dir: 'asc' }
      if (prev.dir === 'asc') return { col: ci, dir: 'desc' }
      return { col: -1, dir: 'none' }
    })

  const caption = b.text(block.caption)
  return (
    <div className="dbd-table-wrap">
      <table
        className="dbd-table"
        data-dense={block.dense ? 'true' : undefined}
        data-striped={block.striped === false ? undefined : 'true'}
      >
        {caption ? <caption className="dbd-table-caption">{caption}</caption> : null}
        <colgroup>
          {Array.from({ length: colCount }, (_, ci) => (
            <col key={ci} style={{ width: cssWidth(columns[ci]?.width) }} />
          ))}
        </colgroup>
        {showHeader ? (
          <thead>
            <tr>
              {Array.from({ length: colCount }, (_, ci) => {
                const col = columns[ci]
                const label = b.text(col?.label)
                const active = sort.col === ci && sort.dir !== 'none'
                return (
                  <th
                    key={ci}
                    scope="col"
                    className="dbd-th"
                    data-align={col?.align}
                    aria-sort={
                      sortable
                        ? active
                          ? sort.dir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                        : undefined
                    }
                  >
                    {sortable ? (
                      <button
                        type="button"
                        className="dbd-th-btn"
                        title={b.t('table.sortBy', { label })}
                        onClick={() => cycle(ci)}
                      >
                        <span>{label}</span>
                        <span
                          className="dbd-sort"
                          data-dir={active ? sort.dir : undefined}
                          aria-hidden="true"
                        />
                      </button>
                    ) : (
                      label
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {order.map((index) => (
            <TableRow
              key={typeof rows[index].id === 'string' ? rows[index].id : `#${index}`}
              row={rows[index]}
              texts={texts[index]}
              columns={columns}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// code
// ---------------------------------------------------------------------------------------------

/** Copy text: Clipboard API first, then a hidden textarea + execCommand. */
export async function copyText(text) {
  try {
    if (globalThis.navigator?.clipboard?.writeText) {
      await globalThis.navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const doc = globalThis.document
    const area = doc.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'
    doc.body.appendChild(area)
    area.select()
    const ok = doc.execCommand('copy')
    area.remove()
    return Boolean(ok)
  } catch {
    return false
  }
}

/** @param {{ block: any }} props */
export function CodeBlock({ block }) {
  const b = useBoard()
  const code = typeof block.code === 'string' ? block.code : ''
  const [state, setState] = useState('idle')
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async () => {
    const ok = await copyText(code)
    setState(ok ? 'copied' : 'failed')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setState('idle'), 1600)
  }

  const title = b.text(block.title)
  const lang = typeof block.lang === 'string' ? block.lang : ''
  const showCopy = block.copy !== false
  const maxHeight =
    typeof block.maxHeight === 'number' && Number.isFinite(block.maxHeight)
      ? Math.min(800, Math.max(80, block.maxHeight))
      : undefined
  const copyLabel =
    state === 'copied'
      ? b.t('code.copied')
      : state === 'failed'
        ? b.t('code.copyFailed')
        : b.t('code.copy')

  return (
    <figure
      className="dbd-code"
      data-wrap={block.wrap ? 'true' : undefined}
      data-lang={lang || undefined}
    >
      {title || lang || showCopy ? (
        <figcaption className="dbd-code-head">
          <span className="dbd-code-title">{title || lang}</span>
          {title && lang ? <span className="dbd-code-lang">{lang}</span> : null}
          {showCopy ? (
            <button
              type="button"
              className="dbd-code-copy"
              data-state={state}
              aria-label={b.t('code.copyLabel')}
              onClick={copy}
            >
              {copyLabel}
            </button>
          ) : null}
        </figcaption>
      ) : null}
      <pre
        className="dbd-code-pre"
        style={maxHeight ? { maxHeight: `${maxHeight}px` } : undefined}
        tabIndex={maxHeight ? 0 : undefined}
      >
        <code>{code}</code>
      </pre>
      <span className="dbd-sr" role="status">
        {state === 'idle' ? '' : copyLabel}
      </span>
    </figure>
  )
}

// ---------------------------------------------------------------------------------------------
// chips
// ---------------------------------------------------------------------------------------------

function sameScalar(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i])
    )
  }
  return a === b
}

function Chip({ item }) {
  const b = useBoard()
  const { selectable, selected } = useSelectable(item.id, item.detail !== undefined)
  const setMap = isObject(item.set) ? item.set : null
  const hasSet = setMap !== null && Object.keys(setMap).length > 0
  const active =
    hasSet && Object.keys(setMap).every((key) => sameScalar(b.vars[key], b.value(setMap[key])))
  const interactive = selectable || hasSet

  const activate = () => {
    if (hasSet) {
      const patch = {}
      for (const key of Object.keys(setMap)) patch[key] = b.value(setMap[key])
      b.setVars(patch)
    }
    if (selectable) b.toggleSelect(item.id)
  }
  const onClick = (event) => {
    if (!insideInteractive(event.target, event.currentTarget)) activate()
  }
  const onKeyDown = (event) => {
    if (event.target !== event.currentTarget) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    if (event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    activate()
  }

  const interactiveProps = interactive
    ? {
        role: 'button',
        tabIndex: 0,
        'aria-pressed': selected || active,
        'data-selectable': selectable ? 'true' : undefined,
        'data-selected': selectable ? (selected ? 'true' : 'false') : undefined,
        'data-active': hasSet ? (active ? 'true' : 'false') : undefined,
        onClick,
        onKeyDown,
      }
    : {}

  return (
    <span
      className="dbd-chip"
      data-dbd-id={item.id}
      data-tone={toneAttr(b, item.tone)}
      data-interactive={interactive ? 'true' : undefined}
      {...interactiveProps}
    >
      {item.icon ? <Icon name={item.icon} size={13} /> : null}
      <span className="dbd-chip-label">{b.text(item.label)}</span>
    </span>
  )
}

/** @param {{ block: any }} props */
export function ChipsBlock({ block }) {
  const items = (Array.isArray(block.items) ? block.items : [])
    .map((raw) => (typeof raw === 'string' ? { label: raw } : raw))
    .filter(isObject)
  return (
    <div className="dbd-chips" role="group">
      {items.map((item, index) => (
        <Chip key={typeof item.id === 'string' ? item.id : `#${index}`} item={item} />
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// callout
// ---------------------------------------------------------------------------------------------

const CALLOUTS = {
  info: { tone: 'blue', icon: 'info' },
  success: { tone: 'green', icon: 'check' },
  warn: { tone: 'amber', icon: 'alert' },
  error: { tone: 'red', icon: 'alert' },
  tip: { tone: 'teal', icon: 'bolt' },
  neutral: { tone: 'neutral', icon: 'info' },
}

/** @param {{ block: any }} props */
export function CalloutBlock({ block }) {
  const b = useBoard()
  const kind = pick(block.tone, ENUMS.calloutTone, 'info')
  const meta = CALLOUTS[kind]
  const title = b.text(block.title)
  const text = b.text(block.text)
  const icon = block.icon || meta.icon
  return (
    <div
      className="dbd-callout"
      role="note"
      aria-label={b.t(`callout.${kind}`)}
      data-kind={kind}
      data-tone={meta.tone}
    >
      <span className="dbd-callout-icon">
        <Icon name={icon} size={17} />
      </span>
      <div className="dbd-callout-body">
        {title ? <div className="dbd-callout-title">{title}</div> : null}
        {text ? (
          <div className="dbd-callout-text">
            <RichText text={text} />
          </div>
        ) : null}
      </div>
    </div>
  )
}
