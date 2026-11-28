// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderBlocks, stubReducedMotion } from './helpers/extras-render.jsx'
import {
  deltaSign,
  progressRatio,
  progressReadout,
  sparkPoints,
  stepStatus,
} from '../../src/client/board/blocks/metrics.jsx'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('pure helpers', () => {
  it('sparkPoints scales into the box and ignores junk', () => {
    expect(sparkPoints([1])).toBe('')
    expect(sparkPoints(undefined)).toBe('')
    expect(sparkPoints([NaN, 'x', null])).toBe('')
    const points = sparkPoints([0, 5, 10], 80, 28, 2).split(' ')
    expect(points).toHaveLength(3)
    expect(points[0]).toBe('2,26') // min → bottom-left
    expect(points[2]).toBe('78,2') // max → top-right
    // a flat series is drawn on the middle line instead of dividing by zero
    expect(
      sparkPoints([3, 3, 3])
        .split(' ')
        .every((p) => p.endsWith(',14')),
    ).toBe(true)
  })

  it('deltaSign', () => {
    expect(deltaSign('+3%')).toBe('up')
    expect(deltaSign('-3%')).toBe('down')
    expect(deltaSign('−3%')).toBe('down')
    expect(deltaSign('3%')).toBe('flat')
    expect(deltaSign(undefined)).toBe('flat')
  })

  it('progressRatio / progressReadout', () => {
    expect(progressRatio(50, 200)).toBe(0.25)
    expect(progressRatio(500, 100)).toBe(1)
    expect(progressRatio(-5, 100)).toBe(0)
    expect(progressRatio(NaN, 100)).toBeNaN()
    expect(progressRatio(10, 0)).toBe(0.1) // bad max falls back to 100
    expect(progressReadout(25, 100)).toBe('25%')
    expect(progressReadout(3, 12, 'fraction')).toBe('3 / 12')
    expect(progressReadout(0.1 + 0.2, 1, 'value')).toBe('0.3')
    expect(progressReadout(NaN, 100)).toBe('—')
  })

  it('stepStatus: explicit wins, otherwise derived from current', () => {
    expect(stepStatus('', 0, 2)).toBe('done')
    expect(stepStatus('', 2, 2)).toBe('active')
    expect(stepStatus('', 3, 2)).toBe('todo')
    expect(stepStatus('error', 0, 2)).toBe('error')
    expect(stepStatus('Completed', 5, 0)).toBe('done')
    expect(stepStatus('weird', 1, 1)).toBe('active')
    expect(stepStatus('', 1, NaN)).toBe('todo')
  })
})

describe('stats', () => {
  const stats = {
    type: 'stats',
    items: [
      {
        label: 'Latency',
        value: 120,
        unit: 'ms',
        delta: '-8%',
        hint: 'vs last week',
        spark: [5, 3, 4, 2],
      },
      { label: 'Errors', value: '{{ n * 2 }}', delta: '+4', icon: 'alert' },
      { label: 'Cost', value: '7', delta: '+1', tone: 'amber' },
      { label: 'Broken', value: '{{ 1 / 0 }}' },
    ],
  }

  it('renders label, value, unit, delta sign, hint and sparkline', () => {
    renderBlocks([{ type: 'slider', id: 'n', label: 'N', min: 0, max: 20, value: 3 }, stats])
    const cards = document.querySelectorAll('.dbd-stat')
    expect(cards).toHaveLength(4)
    const first = cards[0]
    expect(first.querySelector('.dbd-stat-label')).toHaveTextContent('Latency')
    expect(first.querySelector('.dbd-stat-value')).toHaveTextContent('120')
    expect(first.querySelector('.dbd-stat-unit')).toHaveTextContent('ms')
    expect(first.querySelector('.dbd-stat-delta')).toHaveTextContent('-8%')
    expect(first.getAttribute('data-sign')).toBe('down')
    expect(first.querySelector('.dbd-stat-hint')).toHaveTextContent('vs last week')
    expect(first.querySelector('svg.dbd-stat-spark polyline')).toBeInTheDocument()
    expect(cards[1].getAttribute('data-sign')).toBe('up')
  })

  it('an explicit tone overrides the delta colouring', () => {
    renderBlocks(stats)
    const cards = document.querySelectorAll('.dbd-stat')
    expect(cards[2].getAttribute('data-tone')).toBe('amber')
    expect(cards[2].getAttribute('data-sign')).toBe('tone')
  })

  it('values react to variables and NaN/Infinity show a dash', () => {
    renderBlocks([{ type: 'slider', id: 'n', label: 'N', min: 0, max: 20, value: 3 }, stats])
    const cards = document.querySelectorAll('.dbd-stat')
    expect(cards[1].querySelector('.dbd-stat-value')).toHaveTextContent('6')
    fireEvent.change(screen.getByRole('slider'), { target: { value: '10' } })
    expect(cards[1].querySelector('.dbd-stat-value')).toHaveTextContent('20')
    expect(cards[3].querySelector('.dbd-stat-value')).toHaveTextContent('—')
  })

  it('tolerates garbage items', () => {
    renderBlocks({ type: 'stats', items: [null, 3, { label: 'ok', value: 1 }] })
    expect(document.querySelectorAll('.dbd-stat')).toHaveLength(1)
  })
})

describe('progress', () => {
  it('is a progressbar with value, bounds and a readout', () => {
    renderBlocks({ type: 'progress', label: 'Upload', value: 40, max: 80, hint: 'almost' })
    const bar = screen.getByRole('progressbar', { name: 'Upload' })
    expect(bar.getAttribute('aria-valuenow')).toBe('40')
    expect(bar.getAttribute('aria-valuemin')).toBe('0')
    expect(bar.getAttribute('aria-valuemax')).toBe('80')
    expect(bar.getAttribute('aria-valuetext')).toBe('50%')
    expect(document.querySelector('.dbd-progress-fill').style.width).toBe('50%')
    expect(screen.getByText('almost')).toBeInTheDocument()
  })

  it('formats as value and fraction', () => {
    renderBlocks([
      { type: 'progress', label: 'A', value: 3, max: 12, format: 'fraction' },
      { type: 'progress', label: 'B', value: 7, format: 'value' },
    ])
    expect(screen.getByRole('progressbar', { name: 'A' }).getAttribute('aria-valuetext')).toBe(
      '3 / 12',
    )
    expect(screen.getByRole('progressbar', { name: 'B' }).getAttribute('aria-valuetext')).toBe('7')
  })

  it('reacts to variables', () => {
    renderBlocks([
      { type: 'slider', id: 'n', label: 'N', min: 0, max: 100, value: 10 },
      { type: 'progress', label: 'P', value: '{{ n }}' },
    ])
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('10')
    fireEvent.change(screen.getByRole('slider'), { target: { value: '65' } })
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('65')
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe('65%')
  })

  it('ring and segments variants', () => {
    renderBlocks([
      { type: 'progress', id: 'r', label: 'Ring', value: 25, variant: 'ring' },
      { type: 'progress', id: 's', label: 'Seg', value: 30, variant: 'segments', segments: 10 },
    ])
    expect(document.querySelector('svg.dbd-progress-ring')).toBeInTheDocument()
    expect(document.querySelector('.dbd-progress-ring-text').textContent).toBe('25%')
    const segs = document.querySelectorAll('[data-dbd-id="s"] .dbd-progress-segment')
    expect(segs).toHaveLength(10)
    expect([...segs].filter((s) => s.getAttribute('data-on') === 'true')).toHaveLength(3)
  })

  it('NaN is indeterminate: no aria-valuenow, dash readout', () => {
    renderBlocks({ type: 'progress', label: 'Bad', value: '{{ 1 / 0 }}' })
    const bar = screen.getByRole('progressbar')
    expect(bar.hasAttribute('aria-valuenow')).toBe(false)
    expect(bar.getAttribute('aria-valuetext')).toBe('—')
    expect(document.querySelector('.dbd-progress-readout').textContent).toBe('—')
  })

  it('animated stripes need motion', () => {
    const { unmount } = renderBlocks({ type: 'progress', label: 'A', value: 30, animated: true })
    expect(document.querySelector('.dbd-progress-fill').getAttribute('data-animated')).toBe('true')
    unmount()
    stubReducedMotion(true)
    renderBlocks({ type: 'progress', label: 'A', value: 30, animated: true })
    expect(document.querySelector('.dbd-progress-fill').hasAttribute('data-animated')).toBe(false)
  })
})

describe('steps', () => {
  const steps = (extra = {}) => ({
    type: 'steps',
    id: 'flow',
    current: '{{ n }}',
    items: [
      { title: 'Clean text', id: 's0' },
      {
        title: 'Lexicon',
        text: 'Apply the **lexicon**',
        id: 's1',
        detail: { text: 'Lexicon details' },
      },
      { title: 'ASR check', status: 'error', id: 's2' },
      { title: 'Ship', badge: 'v2', id: 's3' },
    ],
    ...extra,
  })
  const slider = { type: 'slider', id: 'n', label: 'N', min: 0, max: 3, value: 1 }
  const statuses = () =>
    [...document.querySelectorAll('.dbd-step')].map((el) => el.getAttribute('data-status'))

  it('derives statuses from current; explicit status wins', () => {
    renderBlocks([slider, steps()])
    expect(statuses()).toEqual(['done', 'active', 'error', 'todo'])
    fireEvent.change(screen.getByRole('slider'), { target: { value: '3' } })
    expect(statuses()).toEqual(['done', 'done', 'error', 'active'])
  })

  it('marks the active step for assistive tech and exposes a status per item', () => {
    renderBlocks([slider, steps()])
    const active = document.querySelector('.dbd-step[data-status="active"]')
    expect(active.getAttribute('aria-current')).toBe('step')
    expect(active.textContent).toContain('in progress')
    expect(document.querySelectorAll('.dbd-step')[0].textContent).toContain('done')
    expect(screen.getByText('v2')).toBeInTheDocument()
  })

  it('orientation defaults to horizontal up to 6 items and vertical beyond', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ title: `S${i}` }))
    const { unmount } = renderBlocks(steps())
    expect(document.querySelector('.dbd-steps').getAttribute('data-orientation')).toBe('horizontal')
    unmount()
    renderBlocks({ type: 'steps', items: many })
    expect(document.querySelector('.dbd-steps').getAttribute('data-orientation')).toBe('vertical')
  })

  it('items with a detail are selectable buttons (click + keyboard); others are not', async () => {
    const user = userEvent.setup()
    renderBlocks([slider, steps()])
    const item = document.querySelector('[data-dbd-id="s1"]')
    expect(item.getAttribute('role')).toBe('button')
    expect(item.getAttribute('tabindex')).toBe('0')
    expect(item.getAttribute('aria-pressed')).toBe('false')
    expect(document.querySelector('[data-dbd-id="s0"]').hasAttribute('role')).toBe(false)
    await user.click(item)
    expect(screen.getByTestId('dbd-selected').textContent).toBe('s1')
    expect(item.getAttribute('aria-pressed')).toBe('true')
    item.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByTestId('dbd-selected').textContent).toBe('')
    await user.keyboard(' ')
    expect(screen.getByTestId('dbd-selected').textContent).toBe('s1')
  })

  it('works without current and with garbage input', () => {
    renderBlocks({ type: 'steps', items: [{ title: 'A' }, null, { title: 'B' }] })
    expect(statuses()).toEqual(['todo', 'todo'])
    const { container } = renderBlocks({ type: 'steps', items: undefined })
    expect(within(container).queryAllByRole('listitem')).toHaveLength(0)
  })
})
