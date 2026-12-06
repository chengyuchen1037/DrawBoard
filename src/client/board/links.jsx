// Links overlay: arrows between blocks that carry an id (SPEC §7). Anchors are found in the
// laid-out DOM (`[data-dbd-id]` inside the body container), measured with getBoundingClientRect
// relative to the container and drawn in an absolutely positioned, pointer-events:none SVG that
// scrolls with the content. Missing/hidden endpoints are skipped silently.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useBoard } from './context.js'

const HEAD_SIZE = 8

const num = (value, fallback = 0) => (Number.isFinite(value) ? value : fallback)
const round = (value) => Math.round(value * 100) / 100
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value))

/** Accept `{x,y,w,h}` or DOMRect-like `{left,top,width,height}`. */
function normRect(rect) {
  const r = rect ?? {}
  const x = num(r.x ?? r.left)
  const y = num(r.y ?? r.top)
  return { x, y, w: Math.max(0, num(r.w ?? r.width)), h: Math.max(0, num(r.h ?? r.height)) }
}

/**
 * Route a link between two rectangles (container-relative `{x, y, w, h}`).
 * The link leaves the facing sides along the axis with the larger gap; when the rectangles
 * overlap on the other axis the ends share the middle of the overlap so aligned blocks get a
 * straight arrow. `smooth` draws a cubic curve with axis-aligned end tangents, `straight` a line.
 * `start`/`end` are the true tips (`angle` = direction of travel, radians); `insetStart` /
 * `insetEnd` shorten the drawn line (to leave room for arrowheads) without moving the tips.
 *
 * @param {{x:number,y:number,w:number,h:number}} rectA
 * @param {{x:number,y:number,w:number,h:number}} rectB
 * @param {'smooth'|'straight'} [curve]
 * @param {{ insetStart?: number, insetEnd?: number }} [options]
 * @returns {{ d: string, start: {x:number,y:number,angle:number}, end: {x:number,y:number,angle:number},
 *             mid: {x:number,y:number}, axis: 'x'|'y' }}
 */
export function routeLink(rectA, rectB, curve = 'smooth', options = {}) {
  const a = normRect(rectA)
  const b = normRect(rectB)
  const insetStart = Math.max(0, num(options.insetStart))
  const insetEnd = Math.max(0, num(options.insetEnd))
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 }
  const bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w))
  const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h))
  const horizontal =
    gapX > gapY || (gapX === gapY && Math.abs(bc.x - ac.x) >= Math.abs(bc.y - ac.y))

  let sx
  let sy
  let ex
  let ey
  let dir
  if (horizontal) {
    dir = bc.x >= ac.x ? 1 : -1
    sx = dir > 0 ? a.x + a.w : a.x
    ex = dir > 0 ? b.x : b.x + b.w
    const lo = Math.max(a.y, b.y)
    const hi = Math.min(a.y + a.h, b.y + b.h)
    if (hi - lo >= 8) {
      sy = ey = (lo + hi) / 2
    } else {
      sy = ac.y
      ey = bc.y
    }
  } else {
    dir = bc.y >= ac.y ? 1 : -1
    sy = dir > 0 ? a.y + a.h : a.y
    ey = dir > 0 ? b.y : b.y + b.h
    const lo = Math.max(a.x, b.x)
    const hi = Math.min(a.x + a.w, b.x + b.w)
    if (hi - lo >= 8) {
      sx = ex = (lo + hi) / 2
    } else {
      sx = ac.x
      ex = bc.x
    }
  }

  let startAngle
  let endAngle
  let d
  let mid
  if (curve === 'straight') {
    const angle = Math.atan2(ey - sy, ex - sx)
    startAngle = endAngle = angle
    const x1 = sx + Math.cos(angle) * insetStart
    const y1 = sy + Math.sin(angle) * insetStart
    const x2 = ex - Math.cos(angle) * insetEnd
    const y2 = ey - Math.sin(angle) * insetEnd
    d = `M${round(x1)} ${round(y1)}L${round(x2)} ${round(y2)}`
    mid = { x: round((sx + ex) / 2), y: round((sy + ey) / 2) }
  } else if (horizontal) {
    startAngle = endAngle = dir > 0 ? 0 : Math.PI
    const x1 = sx + dir * insetStart
    const x2 = ex - dir * insetEnd
    const k = clamp(Math.abs(x2 - x1) * 0.5, 14, 140)
    d = `M${round(x1)} ${round(sy)}C${round(x1 + dir * k)} ${round(sy)} ${round(x2 - dir * k)} ${round(ey)} ${round(x2)} ${round(ey)}`
    mid = {
      x: round((x1 + 3 * (x1 + dir * k) + 3 * (x2 - dir * k) + x2) / 8),
      y: round((sy + 3 * sy + 3 * ey + ey) / 8),
    }
  } else {
    startAngle = endAngle = dir > 0 ? Math.PI / 2 : -Math.PI / 2
    const y1 = sy + dir * insetStart
    const y2 = ey - dir * insetEnd
    const k = clamp(Math.abs(y2 - y1) * 0.5, 14, 140)
    d = `M${round(sx)} ${round(y1)}C${round(sx)} ${round(y1 + dir * k)} ${round(ex)} ${round(y2 - dir * k)} ${round(ex)} ${round(y2)}`
    mid = {
      x: round((sx + 3 * sx + 3 * ex + ex) / 8),
      y: round((y1 + 3 * (y1 + dir * k) + 3 * (y2 - dir * k) + y2) / 8),
    }
  }
  return {
    d,
    start: { x: round(sx), y: round(sy), angle: startAngle },
    end: { x: round(ex), y: round(ey), angle: endAngle },
    mid,
    axis: horizontal ? 'x' : 'y',
  }
}

/** Triangle with its tip at (x, y) pointing along `angle`. */
export function arrowHead(x, y, angle, size = HEAD_SIZE) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const bx = x - cos * size
  const by = y - sin * size
  const half = size * 0.55
  const lx = bx - sin * half
  const ly = by + cos * half
  const rx = bx + sin * half
  const ry = by - cos * half
  return `M${round(x)} ${round(y)}L${round(lx)} ${round(ly)}L${round(rx)} ${round(ry)}z`
}

const STYLES = ['solid', 'dashed', 'dotted']
const ARROWS = ['end', 'both', 'none']

/** Measure every drawable link inside `container`. Pure with respect to React state. */
function measureLinks(container, links, labelOf, toneOf) {
  const rootRect = container.getBoundingClientRect()
  const scale =
    container.offsetWidth > 0 && rootRect.width > 0 ? rootRect.width / container.offsetWidth : 1
  const rel = (el) => {
    const r = el.getBoundingClientRect()
    return {
      x: (r.left - rootRect.left) / scale,
      y: (r.top - rootRect.top) / scale,
      w: r.width / scale,
      h: r.height / scale,
    }
  }
  /** @type {Map<string, Element>} first (outermost) element per id; no selector escaping needed */
  const anchors = new Map()
  for (const el of container.querySelectorAll('[data-dbd-id]')) {
    const id = el.getAttribute('data-dbd-id')
    if (id && !anchors.has(id)) anchors.set(id, el)
  }

  const items = []
  links.forEach((link, index) => {
    if (!link || typeof link !== 'object' || link.from === link.to) return
    const fromEl = anchors.get(link.from)
    const toEl = anchors.get(link.to)
    if (!fromEl || !toEl) return
    const a = rel(fromEl)
    const b = rel(toEl)
    if ((a.w <= 0 && a.h <= 0) || (b.w <= 0 && b.h <= 0)) return // hidden endpoint
    const arrow = ARROWS.includes(link.arrow) ? link.arrow : 'end'
    const curve = link.curve === 'straight' ? 'straight' : 'smooth'
    const route = routeLink(a, b, curve, {
      insetStart: arrow === 'both' ? HEAD_SIZE * 0.85 : 0,
      insetEnd: arrow === 'none' ? 0 : HEAD_SIZE * 0.85,
    })
    const label = labelOf(link.label)
    items.push({
      key: `${index}:${link.from}>${link.to}`,
      from: link.from,
      to: link.to,
      d: route.d,
      headEnd: arrow === 'none' ? '' : arrowHead(route.end.x, route.end.y, route.end.angle),
      headStart:
        arrow === 'both'
          ? arrowHead(route.start.x, route.start.y, route.start.angle + Math.PI)
          : '',
      label,
      // Labels sit above horizontal links and beside vertical ones, never on top of the arrow.
      labelAt:
        route.axis === 'x'
          ? { x: route.mid.x, y: round(route.mid.y - 9), anchor: 'middle' }
          : { x: round(route.mid.x + 9), y: route.mid.y, anchor: 'start' },
      style: STYLES.includes(link.style) ? link.style : 'solid',
      animated: link.animated === true,
      tone: toneOf(link.tone),
    })
  })
  const w = Math.round(rootRect.width / scale)
  const tall = Math.round(rootRect.height / scale)
  const sig = `${w}x${tall}|${items.map((i) => `${i.key}=${i.d}${i.headEnd}${i.headStart}${i.label}`).join('|')}`
  return { w, h: tall, items, sig }
}

const EMPTY = { w: 0, h: 0, items: [], sig: '' }

/**
 * @param {object} props
 * @param {any[]} props.links         the tab's normalized links
 * @param {{ current: HTMLElement | null }} props.containerRef  the (position: relative) body content element
 */
export function LinksOverlay({ links, containerRef }) {
  const b = useBoard()
  const [view, setView] = useState(EMPTY)
  const svgRef = useRef(null)
  const latest = useRef({ links, text: b.text, tone: b.tone })
  const sig = useRef('')
  const list = Array.isArray(links) ? links : []

  // The overlay is a child of the container: on the first commit the parent's ref is not attached
  // yet (refs attach parent-last), but our own <svg>'s parentElement already is the container.
  const containerOf = useCallback(
    () => containerRef?.current ?? svgRef.current?.parentElement ?? null,
    [containerRef],
  )

  const measure = useCallback(() => {
    const el = containerOf()
    const current = latest.current
    if (!el || current.links.length === 0) {
      if (sig.current !== '') {
        sig.current = ''
        setView(EMPTY)
      }
      return
    }
    const next = measureLinks(
      el,
      current.links,
      (label) => (label === undefined || label === null ? '' : current.text(label)),
      (tone) => {
        const resolved = tone === undefined || tone === null ? 'neutral' : current.tone(tone)
        return resolved === 'neutral' ? undefined : resolved
      },
    )
    if (next.sig !== sig.current) {
      sig.current = next.sig
      setView(next)
    }
  }, [containerOf])

  // Every render may have changed the layout: measure after the DOM is committed. The signature
  // diff makes this cheap and keeps it from looping (setView only when something moved).
  useLayoutEffect(() => {
    latest.current = { links: list, text: b.text, tone: b.tone }
    measure()
  })

  const linkCount = list.length
  useEffect(() => {
    const el = containerOf()
    if (!el || linkCount === 0) return undefined
    let frame = 0
    const raf = globalThis.requestAnimationFrame ?? ((fn) => setTimeout(fn, 16))
    const caf = globalThis.cancelAnimationFrame ?? clearTimeout
    const schedule = () => {
      if (frame) return
      frame = raf(() => {
        frame = 0
        measure()
      })
    }
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null
    const observeAnchors = () => {
      if (!resize) return
      for (const anchor of el.querySelectorAll('[data-dbd-id]')) resize.observe(anchor)
    }
    resize?.observe(el)
    observeAnchors()
    const mutation =
      typeof MutationObserver === 'function'
        ? new MutationObserver((records) => {
            const svg = svgRef.current
            if (svg && records.every((record) => svg.contains(record.target))) return
            observeAnchors()
            schedule()
          })
        : null
    mutation?.observe(el, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'open', 'aria-expanded', 'data-open'],
    })
    const win = el.ownerDocument?.defaultView ?? globalThis
    win.addEventListener?.('resize', schedule)
    el.addEventListener('animationend', schedule)
    el.addEventListener('transitionend', schedule)
    try {
      el.ownerDocument?.fonts?.ready?.then(schedule)
    } catch {
      // fonts API is optional
    }
    measure()
    return () => {
      if (frame) caf(frame)
      resize?.disconnect()
      mutation?.disconnect()
      win.removeEventListener?.('resize', schedule)
      el.removeEventListener('animationend', schedule)
      el.removeEventListener('transitionend', schedule)
    }
  }, [containerOf, linkCount, measure])

  // Rendered (empty) whenever there are links so the first layout pass can find the container.
  if (linkCount === 0) return null
  return (
    <svg
      ref={svgRef}
      className="dbd-links"
      width={view.w}
      height={view.h}
      viewBox={`0 0 ${view.w} ${view.h}`}
      aria-hidden="true"
      focusable="false"
    >
      {view.items.map((item) => (
        <g
          key={item.key}
          className="dbd-link"
          data-tone={item.tone}
          data-style={item.style}
          data-animated={item.animated ? 'true' : undefined}
          data-from={item.from}
          data-to={item.to}
        >
          <path className="dbd-link-line" d={item.d} fill="none" />
          {item.headEnd ? <path className="dbd-link-head" d={item.headEnd} /> : null}
          {item.headStart ? <path className="dbd-link-head" d={item.headStart} /> : null}
          {item.label ? (
            <text
              className="dbd-link-label"
              x={item.labelAt.x}
              y={item.labelAt.y}
              textAnchor={item.labelAt.anchor}
              dominantBaseline="central"
            >
              {item.label}
            </text>
          ) : null}
        </g>
      ))}
    </svg>
  )
}

export default LinksOverlay
