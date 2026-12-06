// chart: bar / hbar / line / area / pie / donut as plain SVG. Series values are expressions
// (resolved with b.num), so charts react to variables. Geometry lives in exported pure helpers.
import { useLayoutEffect, useRef, useState } from 'react'
import { useBoard } from '../context.js'
import { tr } from '../strings-extras.js'

const TAU = Math.PI * 2
const finite = (value) => typeof value === 'number' && Number.isFinite(value)
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value))
const n2 = (value) => Math.round(value * 100) / 100
const isObj = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

/** Series colours: tokens cycle in this order unless a series sets its own tone. */
export const TONE_CYCLE = ['brand', 'blue', 'teal', 'amber', 'purple', 'green', 'pink', 'orange']

// ---------------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------------

function niceNum(x, round) {
  const exp = Math.floor(Math.log10(x))
  const fraction = x / 10 ** exp
  let nice
  if (round) nice = fraction < 1.5 ? 1 : fraction < 3 ? 2 : fraction < 7 ? 5 : 10
  else nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10
  return nice * 10 ** exp
}

/**
 * "Nice" axis for the data range [min, max]: round tick values, a step of 1/2/5 × 10ⁿ, and a
 * scale that fully covers the data. Never throws: non-finite input yields 0…1; a flat range is
 * widened.
 * @param {number} min
 * @param {number} max
 * @param {number} [count]  desired number of ticks (≥ 2)
 * @returns {{ min: number, max: number, step: number, ticks: number[] }}
 */
export function niceScale(min, max, count = 5) {
  let lo = Number(min)
  let hi = Number(max)
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = 0
    hi = 1
  }
  if (lo > hi) [lo, hi] = [hi, lo]
  if (lo === hi) {
    if (lo === 0) hi = 1
    else {
      const pad = Math.abs(lo) * 0.1
      lo -= pad
      hi += pad
    }
  }
  const target = Math.max(2, Math.round(Number.isFinite(count) ? count : 5))
  const step = niceNum(niceNum(hi - lo, false) / (target - 1), true)
  const niceMin = Math.floor(lo / step + 1e-9) * step
  const niceMax = Math.ceil(hi / step - 1e-9) * step
  const ticks = []
  for (let i = 0; i < 200; i += 1) {
    const value = Number((niceMin + i * step).toPrecision(12))
    if (value > niceMax + step * 1e-9) break
    ticks.push(value)
  }
  return {
    min: Number(niceMin.toPrecision(12)),
    max: Number(niceMax.toPrecision(12)),
    step: Number(step.toPrecision(12)),
    ticks,
  }
}

/** Trim float noise for tooltips and tick labels (up to 6 decimals). */
export function trimValue(value) {
  if (!finite(value)) return '—'
  const text = String(Number(value.toFixed(6)))
  return text.includes('e') ? value.toFixed(2) : text
}

/** Compact tick label: 1500 → "1.5k", 2e6 → "2M", 0.25 → "0.25". */
export function formatCompact(value) {
  if (!finite(value)) return '—'
  const abs = Math.abs(value)
  const t = (x) => String(Number(x.toFixed(2)))
  if (abs >= 1e9) return `${t(value / 1e9)}B`
  if (abs >= 1e6) return `${t(value / 1e6)}M`
  if (abs >= 1e3) return `${t(value / 1e3)}k`
  return t(value)
}

/** Value + unit for tooltips (`12 ms`, `40%`). */
export function withUnit(text, unit) {
  if (!unit) return text
  return /^[%°‰]/.test(unit) ? `${text}${unit}` : `${text} ${unit}`
}

/**
 * SVG path through `points` (`null` entries break the line). `smooth` uses a monotone cubic
 * spline, so the curve never overshoots the data.
 * @param {({ x: number, y: number } | null)[]} points
 * @param {boolean} [smooth]
 * @returns {string}
 */
export function linePath(points, smooth = false) {
  let d = ''
  let run = []
  const flush = () => {
    if (run.length === 0) return
    d += `${d ? ' ' : ''}M${n2(run[0].x)} ${n2(run[0].y)}`
    if (run.length === 1) {
      d += ` L${n2(run[0].x)} ${n2(run[0].y)}`
    } else if (!smooth || run.length < 3) {
      for (let i = 1; i < run.length; i += 1) d += ` L${n2(run[i].x)} ${n2(run[i].y)}`
    } else {
      const count = run.length
      const dx = []
      const slope = []
      for (let i = 0; i < count - 1; i += 1) {
        dx.push(run[i + 1].x - run[i].x || 1e-6)
        slope.push((run[i + 1].y - run[i].y) / dx[i])
      }
      const tangent = [slope[0]]
      for (let i = 1; i < count - 1; i += 1) {
        tangent.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2)
      }
      tangent.push(slope[count - 2])
      for (let i = 0; i < count - 1; i += 1) {
        if (slope[i] === 0) {
          tangent[i] = 0
          tangent[i + 1] = 0
          continue
        }
        const a = tangent[i] / slope[i]
        const b = tangent[i + 1] / slope[i]
        const norm = Math.hypot(a, b)
        if (norm > 3) {
          tangent[i] = (3 * a * slope[i]) / norm
          tangent[i + 1] = (3 * b * slope[i]) / norm
        }
      }
      for (let i = 0; i < count - 1; i += 1) {
        const third = dx[i] / 3
        d +=
          ` C${n2(run[i].x + third)} ${n2(run[i].y + tangent[i] * third)}` +
          ` ${n2(run[i + 1].x - third)} ${n2(run[i + 1].y - tangent[i + 1] * third)}` +
          ` ${n2(run[i + 1].x)} ${n2(run[i + 1].y)}`
      }
    }
    run = []
  }
  for (const point of points) {
    if (point && finite(point.x) && finite(point.y)) run.push(point)
    else flush()
  }
  flush()
  return d
}

/**
 * Closed area between a line through `points` and the horizontal `baseline` (one subpath per
 * unbroken run).
 */
export function areaPath(points, baseline, smooth = false) {
  const parts = []
  let run = []
  const flush = () => {
    if (run.length === 0) return
    parts.push(
      `${linePath(run, smooth)} L${n2(run[run.length - 1].x)} ${n2(baseline)}` +
        ` L${n2(run[0].x)} ${n2(baseline)} Z`,
    )
    run = []
  }
  for (const point of points) {
    if (point && finite(point.x) && finite(point.y)) run.push(point)
    else flush()
  }
  flush()
  return parts.join(' ')
}

/**
 * Pie / donut slice path. Angles in radians, 0 = 12 o'clock, clockwise. A full circle is drawn
 * as two half arcs (a single arc cannot start and end at the same point).
 */
export function arcPath(cx, cy, radius, a0, a1, inner = 0) {
  const point = (angle, r) => [cx + r * Math.sin(angle), cy - r * Math.cos(angle)]
  const span = a1 - a0
  if (!(span > 0) || !(radius > 0)) return ''
  const full = span >= TAU - 1e-4
  const end = full ? a0 + Math.PI : a1
  const large = end - a0 > Math.PI ? 1 : 0
  const [x0, y0] = point(a0, radius)
  const [x1, y1] = point(end, radius)
  const f = (v) => n2(v)
  let d = `M${f(x0)} ${f(y0)} A${f(radius)} ${f(radius)} 0 ${large} 1 ${f(x1)} ${f(y1)}`
  if (full) {
    const [x2, y2] = point(a0 + TAU - 1e-3, radius)
    d += ` A${f(radius)} ${f(radius)} 0 0 1 ${f(x2)} ${f(y2)}`
  }
  if (inner > 0 && inner < radius) {
    const [xi1, yi1] = point(full ? a0 + TAU - 1e-3 : end, inner)
    const [xi0, yi0] = point(a0, inner)
    d += ` L${f(xi1)} ${f(yi1)} A${f(inner)} ${f(inner)} 0 ${full ? 1 : large} 0 ${f(xi0)} ${f(yi0)} Z`
  } else {
    d += full ? ' Z' : ` L${f(cx)} ${f(cy)} Z`
  }
  return d
}

/**
 * Slice angles for pie data: negative / non-finite values are skipped (zero-width slices).
 * @param {number[]} values
 * @returns {{ index: number, value: number, a0: number, a1: number, fraction: number }[]}
 */
export function pieSlices(values) {
  const usable = values.map((value) => (finite(value) && value > 0 ? value : 0))
  const total = usable.reduce((sum, value) => sum + value, 0)
  if (!(total > 0)) return []
  let angle = 0
  const slices = []
  usable.forEach((value, index) => {
    if (value <= 0) return
    const span = (value / total) * TAU
    slices.push({ index, value, a0: angle, a1: angle + span, fraction: value / total })
    angle += span
  })
  return slices
}

/**
 * Cumulative bounds for stacked series: `out[s][i] = { from, to }` (positives stack up from 0,
 * negatives down from 0; non-finite values count as 0).
 * @param {number[][]} matrix  matrix[series][category]
 */
export function stackBounds(matrix) {
  const count = matrix.reduce((max, row) => Math.max(max, row.length), 0)
  const up = new Array(count).fill(0)
  const down = new Array(count).fill(0)
  return matrix.map((row) =>
    Array.from({ length: count }, (_, i) => {
      const value = finite(row[i]) ? row[i] : 0
      if (value >= 0) {
        const from = up[i]
        up[i] += value
        return { from, to: up[i] }
      }
      const from = down[i]
      down[i] += value
      return { from, to: down[i] }
    }),
  )
}

/**
 * Value extent of a chart (always includes 0 when `zero`), as input for niceScale.
 * @param {number[][]} matrix
 * @param {{ stacked?: boolean, zero?: boolean }} [options]
 * @returns {{ min: number, max: number } | null}  null when there is no finite value
 */
export function valueExtent(matrix, { stacked = false, zero = true } = {}) {
  let min = Infinity
  let max = -Infinity
  const take = (value) => {
    if (!finite(value)) return
    if (value < min) min = value
    if (value > max) max = value
  }
  if (stacked) {
    for (const row of stackBounds(matrix)) {
      for (const { from, to } of row) {
        take(from)
        take(to)
      }
    }
  } else {
    for (const row of matrix) row.forEach(take)
  }
  if (min > max) return null
  if (zero) {
    min = Math.min(min, 0)
    max = Math.max(max, 0)
  }
  return { min, max }
}

/** Series colour tone: the series' own (resolved) tone, else the cycle. */
export function seriesTone(index, tone) {
  return tone || TONE_CYCLE[index % TONE_CYCLE.length]
}

function truncate(text, max) {
  const chars = Array.from(String(text))
  return chars.length > max ? `${chars.slice(0, Math.max(1, max - 1)).join('')}…` : chars.join('')
}

// ---------------------------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------------------------

/** Container width in px (ResizeObserver); `fallback` where nothing can be measured (SSR, tests). */
function useMeasuredWidth(fallback) {
  const ref = useRef(null)
  const [width, setWidth] = useState(fallback)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const apply = (value) => {
      if (finite(value) && value > 0) setWidth(clamp(Math.round(value), 200, 1600))
    }
    apply(el.getBoundingClientRect?.().width)
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver((entries) => apply(entries[0]?.contentRect?.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, width]
}

/** Resolve the block into plain numbers: `{ kind, labels, series: [{ name, tone, data }] }`. */
function resolveChart(b, block) {
  const kind = ['bar', 'hbar', 'line', 'area', 'pie', 'donut'].includes(block.kind)
    ? block.kind
    : 'bar'
  const rawSeries = (Array.isArray(block.series) ? block.series : []).filter(isObj).slice(0, 8)
  const series = rawSeries.map((entry, index) => ({
    name: entry.name !== undefined ? b.text(entry.name) : '',
    tone: entry.tone ? b.tone(entry.tone) : undefined,
    data: (Array.isArray(entry.data) ? entry.data : [])
      .slice(0, 200)
      .map((value) => b.num(value, NaN)),
  }))
  const count = Math.max(0, ...series.map((entry) => entry.data.length))
  const given = (Array.isArray(block.labels) ? block.labels : [])
    .slice(0, 100)
    .map((label) => b.text(label))
  const length = Math.max(given.length, count)
  const labels = Array.from({ length }, (_, i) =>
    given[i] !== undefined && given[i] !== '' ? given[i] : '',
  )
  return { kind, series, labels, count: length }
}

/** Bar / line / area / pie charts drawn as SVG. */
export function ChartBlock({ block }) {
  const b = useBoard()
  const [measureRef, width] = useMeasuredWidth(600)
  const [hover, setHover] = useState(null)
  const { kind, series, labels, count } = resolveChart(b, block)
  const height = Number.isInteger(block.height) ? clamp(block.height, 80, 400) : 180
  const title = b.text(block.title)
  const unit = b.text(block.unit)
  const stacked = block.stacked === true && (kind === 'bar' || kind === 'hbar' || kind === 'area')
  const pie = kind === 'pie' || kind === 'donut'
  const showGrid = block.grid !== false
  const smooth = block.smooth === true
  const matrix = series.map((entry) => entry.data)
  const extent = pie ? null : valueExtent(matrix, { stacked, zero: kind !== 'line' })
  const pieValues = pie && series[0] ? series[0].data : []
  const slices = pie ? pieSlices(pieValues) : []
  const empty = pie ? slices.length === 0 : !extent
  const legendDefault = series.length > 1 || pie
  const showLegend = !empty && (block.legend === undefined ? legendDefault : block.legend !== false)
  const labelOf = (i) => labels[i] || tr(b, 'chart.point', { n: i + 1 })
  const nameOf = (s) => series[s]?.name || tr(b, 'chart.series', { n: s + 1 })
  const toneOf = (s) => seriesTone(s, series[s]?.tone)
  const fmt = (value) => withUnit(trimValue(value), unit)
  const dim = (s, i) => hover !== null && !(hover.s === s && (hover.i === null || hover.i === i))
  const hoverProps = (s, i) => ({
    onMouseEnter: () => setHover({ s, i }),
    onMouseLeave: () => setHover(null),
  })

  // ---- accessible summary --------------------------------------------------------------------
  let data = tr(b, 'chart.noData')
  if (!empty) {
    if (pie) {
      const total = slices.reduce((sum, slice) => sum + slice.value, 0)
      data = slices
        .slice(0, 12)
        .map(
          (slice) =>
            `${labelOf(slice.index)} ${fmt(slice.value)} (${Math.round((slice.value / total) * 100)}%)`,
        )
        .join(', ')
    } else {
      data = series
        .slice(0, 4)
        .map((entry, s) => {
          const points = entry.data
            .slice(0, 12)
            .map((value, i) => `${labelOf(i)} ${fmt(value)}`)
            .join(', ')
          return series.length > 1 ? `${nameOf(s)}: ${points}` : points
        })
        .join('; ')
    }
  }
  const summary = tr(b, 'chart.summary', {
    kind: tr(b, `chart.kind.${kind}`),
    title: title ? ` “${title}”` : '',
    data,
  })

  // ---- geometry ------------------------------------------------------------------------------
  const W = width
  const H = height
  let body = null
  if (!empty && !pie) {
    const horizontal = kind === 'hbar'
    const scale = niceScale(
      extent.min,
      extent.max,
      horizontal ? 5 : clamp(Math.round(H / 38), 3, 7),
    )
    const tickText = scale.ticks.map(formatCompact)
    const longestTick = Math.max(...tickText.map((text) => text.length))
    const longestLabel = Math.max(0, ...labels.map((label) => Array.from(label).length))
    const left = horizontal
      ? clamp(Math.min(longestLabel, 18) * 6.2 + 16, 36, W * 0.38)
      : clamp(longestTick * 6.4 + 14, 30, 84)
    const hasLabels = labels.some(Boolean)
    const plot = {
      x0: left,
      x1: W - 12,
      y0: 8,
      y1: H - (horizontal ? 22 : hasLabels ? 24 : 8),
    }
    const pw = Math.max(10, plot.x1 - plot.x0)
    const ph = Math.max(10, plot.y1 - plot.y0)
    const span = scale.max - scale.min || 1
    const vx = (value) => plot.x0 + ((value - scale.min) / span) * pw // value → x (horizontal)
    const vy = (value) => plot.y1 - ((value - scale.min) / span) * ph // value → y (vertical)
    const bandCount = Math.max(1, count)
    const band = (horizontal ? ph : pw) / bandCount
    const stack = stacked ? stackBounds(matrix) : null
    const perGroup = stacked ? 1 : Math.max(1, series.length)
    const groupSize = band * (perGroup > 1 ? 0.78 : 0.62)
    const barSize = Math.max(1, groupSize / perGroup - (perGroup > 1 ? 1.5 : 0))
    // show every k-th category label so neighbours never touch (width ≈ 6.2 px per character)
    const labelNeed = horizontal ? 16 : Math.min(longestLabel, 14) * 6.2 + 14
    const labelEvery = Math.max(1, Math.ceil(labelNeed / band))
    const maxChars = horizontal
      ? Math.floor((left - 14) / 6.2)
      : Math.max(4, Math.floor((band * labelEvery - 8) / 6.2))

    const grid = scale.ticks.map((tick, k) => (
      <g key={`g${k}`}>
        {showGrid ? (
          <line
            className="dbd-chart-grid"
            data-zero={tick === 0 ? 'true' : undefined}
            x1={horizontal ? n2(vx(tick)) : plot.x0}
            x2={horizontal ? n2(vx(tick)) : plot.x1}
            y1={horizontal ? plot.y0 : n2(vy(tick))}
            y2={horizontal ? plot.y1 : n2(vy(tick))}
          />
        ) : null}
        <text
          className="dbd-chart-tick"
          x={horizontal ? n2(vx(tick)) : plot.x0 - 6}
          y={horizontal ? plot.y1 + 15 : n2(vy(tick))}
          textAnchor={horizontal ? 'middle' : 'end'}
          dominantBaseline={horizontal ? undefined : 'central'}
        >
          {tickText[k]}
        </text>
      </g>
    ))

    const categoryLabels = labels.map((label, i) => {
      if (!label || i % labelEvery !== 0) return null
      const c = (horizontal ? plot.y0 : plot.x0) + (i + 0.5) * band
      return (
        <text
          key={`l${i}`}
          className="dbd-chart-tick"
          x={horizontal ? plot.x0 - 8 : n2(c)}
          y={horizontal ? n2(c) : plot.y1 + 16}
          textAnchor={horizontal ? 'end' : 'middle'}
          dominantBaseline={horizontal ? 'central' : undefined}
        >
          {truncate(label, maxChars)}
        </text>
      )
    })

    const marks = []
    if (kind === 'bar' || kind === 'hbar') {
      series.forEach((entry, s) => {
        const color = toneOf(s)
        entry.data.forEach((value, i) => {
          if (!finite(value)) return
          const from = stack ? stack[s][i].from : 0
          const to = stack ? stack[s][i].to : value
          const start = (horizontal ? plot.y0 : plot.x0) + i * band + (band - groupSize) / 2
          const offset = stacked ? 0 : s * (groupSize / perGroup) + (perGroup > 1 ? 0.75 : 0)
          const a = horizontal ? vx(from) : vy(from)
          const z = horizontal ? vx(to) : vy(to)
          const rect = horizontal
            ? { x: Math.min(a, z), y: start + offset, width: Math.abs(z - a), height: barSize }
            : { x: start + offset, y: Math.min(a, z), width: barSize, height: Math.abs(z - a) }
          marks.push(
            <rect
              key={`b${s}:${i}`}
              className="dbd-chart-bar"
              data-tone={color}
              data-dim={dim(s, i) ? 'true' : undefined}
              data-orient={horizontal ? 'h' : 'v'}
              x={n2(rect.x)}
              y={n2(rect.y)}
              width={n2(rect.width)}
              height={n2(rect.height)}
              rx="2"
              {...hoverProps(s, i)}
            >
              <title>{`${labelOf(i)} · ${nameOf(s)}: ${fmt(value)}`}</title>
            </rect>,
          )
        })
      })
    } else {
      const baseline = clamp(vy(0), plot.y0, plot.y1)
      const pointsOf = (entry, s) =>
        Array.from({ length: bandCount }, (_, i) => {
          const value = entry.data[i]
          if (!finite(value)) return null
          const top = stack ? stack[s][i].to : value
          return { x: plot.x0 + (i + 0.5) * band, y: vy(top) }
        })
      if (kind === 'area') {
        // stacked areas are opaque tints drawn back to front, so the bands stay distinct
        const order = series.map((_, s) => s)
        if (stacked) order.reverse()
        for (const s of order) {
          marks.push(
            <path
              key={`a${s}`}
              className="dbd-chart-area"
              data-tone={toneOf(s)}
              data-stacked={stacked ? 'true' : undefined}
              data-dim={hover !== null && hover.s !== s ? 'true' : undefined}
              d={areaPath(pointsOf(series[s], s), baseline, smooth)}
            />,
          )
        }
      }
      series.forEach((entry, s) => {
        const color = toneOf(s)
        const points = pointsOf(entry, s)
        const faded = hover !== null && hover.s !== s
        marks.push(
          <g key={`s${s}`} data-tone={color} data-dim={faded ? 'true' : undefined}>
            <path
              className="dbd-chart-line"
              d={linePath(points, smooth)}
              pathLength="1"
              fill="none"
            />
            {count <= 60
              ? points.map((point, i) =>
                  point ? (
                    <circle
                      key={i}
                      className="dbd-chart-dot"
                      data-active={hover?.s === s && hover.i === i ? 'true' : undefined}
                      cx={n2(point.x)}
                      cy={n2(point.y)}
                      r={hover?.s === s && hover.i === i ? 5 : 3}
                      {...hoverProps(s, i)}
                    >
                      <title>{`${labelOf(i)} · ${nameOf(s)}: ${fmt(entry.data[i])}`}</title>
                    </circle>
                  ) : null,
                )
              : null}
          </g>,
        )
      })
    }
    body = (
      <>
        {grid}
        {categoryLabels}
        {marks}
      </>
    )
  } else if (!empty && pie) {
    const cx = W / 2
    const cy = H / 2
    const radius = Math.max(24, Math.min(W / 2 - 8, H / 2 - 6))
    const inner = kind === 'donut' ? radius * 0.62 : 0
    const total = slices.reduce((sum, slice) => sum + slice.value, 0)
    body = (
      <>
        {slices.map((slice) => (
          <path
            key={slice.index}
            className="dbd-chart-slice"
            data-tone={toneOf(slice.index)}
            data-dim={dim(0, slice.index) ? 'true' : undefined}
            d={arcPath(cx, cy, radius, slice.a0, slice.a1, inner)}
            {...hoverProps(0, slice.index)}
          >
            <title>{`${labelOf(slice.index)}: ${fmt(slice.value)} (${Math.round(slice.fraction * 100)}%)`}</title>
          </path>
        ))}
        {kind === 'donut' && inner >= 26 ? (
          <g className="dbd-chart-total" textAnchor="middle" pointerEvents="none">
            <text className="dbd-chart-total-value" x={cx} y={cy - 2}>
              {withUnit(formatCompact(total), unit)}
            </text>
            <text className="dbd-chart-total-label" x={cx} y={cy + 14}>
              {tr(b, 'chart.total')}
            </text>
          </g>
        ) : null}
      </>
    )
  }

  // ---- legend --------------------------------------------------------------------------------
  const total = pie ? slices.reduce((sum, slice) => sum + slice.value, 0) : 0
  const legendItems = !showLegend
    ? []
    : pie
      ? slices.map((slice) => ({
          key: slice.index,
          s: 0,
          i: slice.index,
          tone: toneOf(slice.index),
          text: labelOf(slice.index),
          meta: `${fmt(slice.value)} · ${Math.round((slice.value / total) * 100)}%`,
        }))
      : series.map((_, s) => ({ key: s, s, i: null, tone: toneOf(s), text: nameOf(s), meta: '' }))

  return (
    <figure className="dbd-chart" data-kind={kind} data-empty={empty ? 'true' : undefined}>
      {title || unit ? (
        <figcaption className="dbd-chart-head">
          {title ? <span className="dbd-chart-title">{title}</span> : null}
          {unit ? <span className="dbd-chart-unit">{unit}</span> : null}
        </figcaption>
      ) : null}
      <div className="dbd-chart-plot" ref={measureRef}>
        {empty ? (
          <div className="dbd-chart-empty" role="img" aria-label={summary} style={{ height: H }}>
            {tr(b, 'chart.noData')}
          </div>
        ) : (
          <svg
            className="dbd-chart-svg"
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            role="img"
            aria-label={summary}
            focusable="false"
            preserveAspectRatio="xMidYMid meet"
          >
            {body}
          </svg>
        )}
      </div>
      {legendItems.length > 0 ? (
        <ul className="dbd-chart-legend" aria-label={tr(b, 'chart.legend')}>
          {legendItems.map((item) => (
            <li
              key={item.key}
              className="dbd-chart-legend-item"
              data-dim={
                hover !== null && !(hover.s === item.s && (item.i === null || hover.i === item.i))
                  ? 'true'
                  : undefined
              }
              onMouseEnter={() => setHover({ s: item.s, i: item.i })}
              onMouseLeave={() => setHover(null)}
            >
              <span className="dbd-chart-swatch" data-tone={item.tone} aria-hidden="true" />
              <span className="dbd-chart-legend-text">{item.text}</span>
              {item.meta ? <span className="dbd-chart-legend-meta">{item.meta}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </figure>
  )
}
