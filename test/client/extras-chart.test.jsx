// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { renderBlocks } from './helpers/extras-render.jsx'
import {
  areaPath,
  arcPath,
  formatCompact,
  linePath,
  niceScale,
  pieSlices,
  seriesTone,
  stackBounds,
  trimValue,
  valueExtent,
  withUnit,
} from '../../src/client/board/blocks/chart.jsx'

describe('niceScale', () => {
  it('rounds the range to nice ticks', () => {
    const scale = niceScale(0, 97)
    expect(scale.min).toBe(0)
    expect(scale.max).toBe(100)
    expect(scale.ticks).toEqual([0, 20, 40, 60, 80, 100])
    expect(niceScale(0, 1).ticks).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1])
  })

  it('covers the data, including negatives and reversed input', () => {
    const scale = niceScale(-5, 12)
    expect(scale.min).toBeLessThanOrEqual(-5)
    expect(scale.max).toBeGreaterThanOrEqual(12)
    expect(scale.ticks).toContain(0)
    expect(niceScale(12, -5)).toEqual(scale)
  })

  it('has no float noise in the ticks', () => {
    for (const tick of niceScale(0, 0.7, 8).ticks) {
      expect(String(tick).length).toBeLessThan(8)
    }
  })

  it('survives flat and non-finite ranges', () => {
    expect(niceScale(3, 3).max).toBeGreaterThan(niceScale(3, 3).min)
    expect(niceScale(0, 0).ticks.length).toBeGreaterThan(1)
    expect(niceScale(NaN, 5).ticks.length).toBeGreaterThan(1)
    expect(niceScale(Infinity, 1).min).toBe(0)
    expect(niceScale(0, 10, 1).ticks.length).toBeGreaterThan(1)
    const huge = niceScale(0, 1e15)
    expect(huge.ticks.length).toBeLessThan(20)
  })
})

describe('formatting helpers', () => {
  it('formatCompact / trimValue / withUnit', () => {
    expect(formatCompact(1500)).toBe('1.5k')
    expect(formatCompact(2_000_000)).toBe('2M')
    expect(formatCompact(0.25)).toBe('0.25')
    expect(formatCompact(NaN)).toBe('—')
    expect(trimValue(0.1 + 0.2)).toBe('0.3')
    expect(withUnit('12', 'ms')).toBe('12 ms')
    expect(withUnit('40', '%')).toBe('40%')
    expect(withUnit('40', '')).toBe('40')
  })

  it('seriesTone cycles through tokens', () => {
    expect(seriesTone(0)).toBe('brand')
    expect(seriesTone(8)).toBe('brand')
    expect(seriesTone(1)).not.toBe(seriesTone(0))
    expect(seriesTone(3, 'red')).toBe('red')
  })
})

describe('path geometry', () => {
  it('linePath breaks the line at gaps', () => {
    const d = linePath([{ x: 0, y: 0 }, { x: 10, y: 5 }, null, { x: 30, y: 1 }, { x: 40, y: 2 }])
    expect(d.match(/M/g)).toHaveLength(2)
    expect(linePath([])).toBe('')
    expect(linePath([null, null])).toBe('')
    expect(linePath([{ x: 5, y: 5 }])).toContain('M5 5')
  })

  it('smooth linePath is a monotone spline: control points never overshoot', () => {
    const pts = [0, 0, 10, 10, 0].map((v, i) => ({ x: i * 10, y: 100 - v }))
    const d = linePath(pts, true)
    expect(d).toContain('C')
    const ys = [...d.matchAll(/C([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/g)].flatMap((m) => [
      Number(m[2]),
      Number(m[4]),
    ])
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(90 - 1e-6)
    expect(Math.max(...ys)).toBeLessThanOrEqual(100 + 1e-6)
  })

  it('areaPath closes down to the baseline', () => {
    const d = areaPath(
      [
        { x: 0, y: 10 },
        { x: 10, y: 4 },
      ],
      50,
    )
    expect(d.endsWith('Z')).toBe(true)
    expect(d).toContain('L10 50')
    expect(d).toContain('L0 50')
  })

  it('arcPath handles slices, donuts, full circles and nonsense', () => {
    const slice = arcPath(50, 50, 40, 0, Math.PI / 2)
    expect(slice.startsWith('M50 10')).toBe(true) // 12 o'clock
    expect(slice).toContain('L50 50')
    expect(arcPath(50, 50, 40, 0, Math.PI / 2, 20)).not.toContain('L50 50')
    expect(arcPath(50, 50, 40, 0, Math.PI * 2).match(/A/g)?.length).toBeGreaterThanOrEqual(2)
    expect(arcPath(50, 50, 40, 1, 1)).toBe('')
    expect(arcPath(50, 50, 0, 0, 1)).toBe('')
    expect(arcPath(50, 50, 40, 0, 1)).not.toMatch(/NaN/)
  })

  it('pieSlices skips non-positive and non-finite values', () => {
    const slices = pieSlices([1, -3, NaN, 3])
    expect(slices.map((s) => s.index)).toEqual([0, 3])
    expect(slices[0].fraction).toBeCloseTo(0.25)
    expect(slices[1].a1).toBeCloseTo(Math.PI * 2)
    expect(pieSlices([0, 0])).toEqual([])
    expect(pieSlices([])).toEqual([])
  })

  it('stackBounds stacks positives up and negatives down', () => {
    const bounds = stackBounds([
      [2, -1],
      [3, -2],
      [NaN, 4],
    ])
    expect(bounds[0][0]).toEqual({ from: 0, to: 2 })
    expect(bounds[1][0]).toEqual({ from: 2, to: 5 })
    expect(bounds[2][0]).toEqual({ from: 5, to: 5 }) // NaN counts as 0
    expect(bounds[1][1]).toEqual({ from: -1, to: -3 })
    expect(bounds[2][1]).toEqual({ from: 0, to: 4 })
  })

  it('valueExtent includes zero when asked and is null without data', () => {
    expect(valueExtent([[5, 9]])).toEqual({ min: 0, max: 9 })
    expect(valueExtent([[5, 9]], { zero: false })).toEqual({ min: 5, max: 9 })
    expect(
      valueExtent(
        [
          [1, 2],
          [3, 4],
        ],
        { stacked: true },
      ),
    ).toEqual({ min: 0, max: 6 })
    expect(valueExtent([[NaN]])).toBeNull()
    expect(valueExtent([])).toBeNull()
  })
})

describe('ChartBlock', () => {
  const bar = (extra = {}) => ({
    type: 'chart',
    id: 'c',
    kind: 'bar',
    title: 'Latency',
    unit: 'ms',
    labels: ['p50', 'p90', 'p99'],
    series: [
      { name: 'before', data: [120, 340, 900] },
      { name: 'after', data: [80, 150, 400], tone: 'green' },
    ],
    ...extra,
  })
  const svg = () => document.querySelector('svg.dbd-chart-svg')

  it('is an image with a data summary, a title and a legend', () => {
    renderBlocks(bar())
    const img = screen.getByRole('img')
    const label = img.getAttribute('aria-label')
    expect(label).toContain('Bar chart')
    expect(label).toContain('“Latency”')
    expect(label).toContain('p99 900 ms')
    expect(label).toContain('before:')
    expect(document.querySelector('.dbd-chart-title').textContent).toBe('Latency')
    expect(document.querySelector('.dbd-chart-unit').textContent).toBe('ms')
    expect(svg().getAttribute('viewBox')).toBe('0 0 600 180')
    const legend = [...document.querySelectorAll('.dbd-chart-legend-item')]
    expect(legend.map((li) => li.textContent)).toEqual(['before', 'after'])
    expect(legend[1].querySelector('.dbd-chart-swatch').getAttribute('data-tone')).toBe('green')
  })

  it('draws one bar per value with tooltips, grid and tick labels', () => {
    renderBlocks(bar())
    const bars = document.querySelectorAll('rect.dbd-chart-bar')
    expect(bars).toHaveLength(6)
    expect(bars[0].querySelector('title').textContent).toBe('p50 · before: 120 ms')
    expect(bars[5].getAttribute('data-tone')).toBe('green')
    expect(document.querySelectorAll('.dbd-chart-grid').length).toBeGreaterThan(2)
    const ticks = [...document.querySelectorAll('.dbd-chart-tick')].map((t) => t.textContent)
    expect(ticks).toContain('p90')
    expect(ticks).toContain('0')
  })

  it('grid:false hides grid lines; legend:false hides the legend; single series has no legend', () => {
    const { unmount } = renderBlocks(bar({ grid: false, legend: false }))
    expect(document.querySelectorAll('.dbd-chart-grid')).toHaveLength(0)
    expect(document.querySelector('.dbd-chart-legend')).toBeNull()
    unmount()
    renderBlocks(bar({ series: [{ name: 'only', data: [1, 2, 3] }] }))
    expect(document.querySelector('.dbd-chart-legend')).toBeNull()
  })

  it('height is clamped to 80–400', () => {
    renderBlocks(bar({ height: 999 }))
    expect(svg().getAttribute('viewBox')).toBe('0 0 600 400')
  })

  it('series data reacts to variables', () => {
    renderBlocks([
      { type: 'slider', id: 'target', label: 'Target', min: 0, max: 1000, value: 100 },
      bar({ series: [{ name: 's', data: [10, '{{ target }}'] }], labels: ['a', 'b'] }),
    ])
    const heightOf = (i) =>
      Number(document.querySelectorAll('rect.dbd-chart-bar')[i].getAttribute('height'))
    const before = heightOf(0)
    fireEvent.change(screen.getByRole('slider'), { target: { value: '500' } })
    expect(heightOf(0)).toBeLessThan(before) // the scale grew with the new maximum
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('b 500')
  })

  it('NaN values become gaps instead of errors', () => {
    renderBlocks(
      bar({
        series: [{ name: 's', data: [5, '{{ 1 / 0 }}', 'junk', 7] }],
        labels: ['a', 'b', 'c', 'd'],
      }),
    )
    expect(document.querySelectorAll('rect.dbd-chart-bar')).toHaveLength(2)
    expect(document.body.innerHTML).not.toContain('NaN')
  })

  it('shows "No data" for empty or all-NaN charts', () => {
    const { unmount } = renderBlocks({ type: 'chart', kind: 'line', series: [] })
    expect(document.querySelector('.dbd-chart-empty').textContent).toBe('No data')
    expect(svg()).toBeNull()
    unmount()
    renderBlocks({ type: 'chart', kind: 'bar', series: [{ data: ['x', null] }] })
    expect(document.querySelector('.dbd-chart-empty')).not.toBeNull()
  })

  it('stacked bars: one segment per value, stacked on the same column', () => {
    renderBlocks(bar({ stacked: true }))
    const rects = [...document.querySelectorAll('rect.dbd-chart-bar')]
    expect(rects).toHaveLength(6)
    // rects are ordered series-major: [s0c0, s0c1, s0c2, s1c0, …]; column 0 = rects 0 and 3
    const [lower, upper] = [rects[0], rects[3]]
    expect(lower.getAttribute('x')).toBe(upper.getAttribute('x'))
    expect(lower.getAttribute('width')).toBe(upper.getAttribute('width'))
    // …and the second segment sits right on top of the first
    expect(Number(upper.getAttribute('y')) + Number(upper.getAttribute('height'))).toBeCloseTo(
      Number(lower.getAttribute('y')),
      1,
    )
  })

  it('hbar uses horizontal bars with category labels on the left', () => {
    renderBlocks(bar({ kind: 'hbar' }))
    const rects = document.querySelectorAll('rect.dbd-chart-bar')
    expect(rects[0].getAttribute('data-orient')).toBe('h')
    const label = [...document.querySelectorAll('.dbd-chart-tick')].find(
      (t) => t.textContent === 'p50',
    )
    expect(label.getAttribute('text-anchor')).toBe('end')
  })

  it('line draws a path and a dot per point; hover highlights', () => {
    renderBlocks(bar({ kind: 'line', smooth: true }))
    expect(document.querySelectorAll('path.dbd-chart-line')).toHaveLength(2)
    expect(document.querySelector('path.dbd-chart-line').getAttribute('d')).toContain('C')
    const dots = document.querySelectorAll('circle.dbd-chart-dot')
    expect(dots).toHaveLength(6)
    fireEvent.mouseEnter(dots[0])
    expect(document.querySelectorAll('[data-dim="true"]').length).toBeGreaterThan(0)
    expect(dots[0].hasAttribute('data-dim')).toBe(false)
    fireEvent.mouseLeave(dots[0])
    expect(document.querySelectorAll('[data-dim="true"]')).toHaveLength(0)
  })

  it('area fills under each line; stacked areas are marked', () => {
    renderBlocks(bar({ kind: 'area', stacked: true }))
    const areas = document.querySelectorAll('path.dbd-chart-area')
    expect(areas).toHaveLength(2)
    expect(areas[0].getAttribute('data-stacked')).toBe('true')
    expect(areas[0].getAttribute('d').endsWith('Z')).toBe(true)
  })

  it('legend hover dims the other series', () => {
    renderBlocks(bar())
    const items = document.querySelectorAll('.dbd-chart-legend-item')
    fireEvent.mouseEnter(items[0])
    const bars = [...document.querySelectorAll('rect.dbd-chart-bar')]
    expect(bars.filter((r) => r.hasAttribute('data-dim'))).toHaveLength(3)
    expect(bars[0].hasAttribute('data-dim')).toBe(false)
  })

  it('pie: a slice per positive value, legend with value and percentage', () => {
    renderBlocks({
      type: 'chart',
      kind: 'pie',
      unit: 'GB',
      labels: ['a', 'b', 'c'],
      series: [{ data: [1, 3, -2] }],
    })
    expect(document.querySelectorAll('path.dbd-chart-slice')).toHaveLength(2)
    const legend = [...document.querySelectorAll('.dbd-chart-legend-item')].map(
      (li) => li.textContent,
    )
    expect(legend[0]).toContain('25%')
    expect(legend[1]).toContain('3 GB')
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('Pie chart')
    expect(document.body.innerHTML).not.toContain('NaN')
  })

  it('donut shows the total in the middle', () => {
    renderBlocks({
      type: 'chart',
      kind: 'donut',
      labels: ['a', 'b'],
      series: [{ data: [1500, 500] }],
      height: 220,
    })
    expect(document.querySelector('.dbd-chart-total-value').textContent).toBe('2k')
    expect(document.querySelector('.dbd-chart-total-label').textContent).toBe('Total')
  })

  it('a pie with a single value is a full circle', () => {
    renderBlocks({ type: 'chart', kind: 'pie', labels: ['only'], series: [{ data: [5] }] })
    const d = document.querySelector('path.dbd-chart-slice').getAttribute('d')
    expect(d).not.toMatch(/NaN/)
    expect(d.match(/A/g).length).toBeGreaterThanOrEqual(2)
  })

  it('tolerates garbage blocks', () => {
    renderBlocks({
      type: 'chart',
      kind: 'nonsense',
      series: [null, 4, { data: 'x' }, { data: [1, 2] }],
    })
    expect(document.querySelector('.dbd-chart')).not.toBeNull()
    renderBlocks({ type: 'chart' })
    expect(document.querySelectorAll('.dbd-chart').length).toBe(2)
  })
})
