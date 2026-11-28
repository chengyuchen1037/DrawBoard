// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { renderBlocks, stubReducedMotion } from './helpers/extras-render.jsx'
import { playerRange, snapPlayerValue } from '../../src/client/board/blocks/player.jsx'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const player = (extra = {}) => ({ type: 'player', id: 'phase', max: 4, ...extra })
const click = (name) => fireEvent.click(screen.getByRole('button', { name }))
const tick = (ms) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })

describe('playerRange / snapPlayerValue', () => {
  it('normalizes bounds, step and interval', () => {
    expect(playerRange({ max: 4 })).toEqual({ min: 0, max: 4, step: 1, interval: 1200, total: 5 })
    expect(playerRange({ min: 2, max: 9, step: 3, interval: 10 })).toMatchObject({
      step: 3,
      interval: 300,
      total: 3,
    })
    expect(playerRange({ min: 5, max: 1 }).max).toBe(5) // inverted → single position
    expect(playerRange({ max: 'x', step: 0, interval: 99999 })).toMatchObject({
      max: 0,
      step: 1,
      interval: 10000,
    })
  })

  it('snaps to the step grid inside the bounds', () => {
    const r = { min: 0, max: 10, step: 3 }
    expect(snapPlayerValue(4, r)).toBe(3)
    expect(snapPlayerValue(50, r)).toBe(9)
    expect(snapPlayerValue(-5, r)).toBe(0)
    expect(snapPlayerValue(NaN, r)).toBe(0)
  })
})

describe('player controls', () => {
  it('renders labelled buttons, a scrubber and the default position label', () => {
    renderBlocks(player())
    for (const name of ['First step', 'Previous step', 'Play', 'Next step', 'Last step']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
    const scrub = screen.getByRole('slider', { name: 'Position' })
    expect(scrub.getAttribute('max')).toBe('4')
    const status = screen.getByRole('status')
    expect(status.getAttribute('aria-live')).toBe('polite')
    expect(status.textContent).toBe('1 / 5')
  })

  it('steps, jumps and clamps; the variable follows', () => {
    const view = renderBlocks([
      player({ value: 1 }),
      { type: 'expr', id: 'e', text: 'phase={{ phase }}' },
    ])
    expect(view.vars().phase).toBe(1)
    click('Next step')
    click('Next step')
    expect(view.vars().phase).toBe(3)
    expect(screen.getByTestId('expr').textContent).toBe('phase=3')
    click('Last step')
    expect(view.vars().phase).toBe(4)
    click('Next step') // already at the end
    expect(view.vars().phase).toBe(4)
    expect(screen.getByRole('button', { name: 'Next step' }).getAttribute('aria-disabled')).toBe(
      'true',
    )
    click('First step')
    expect(view.vars().phase).toBe(0)
    click('Previous step')
    expect(view.vars().phase).toBe(0)
    expect(screen.getByRole('status').textContent).toBe('1 / 5')
  })

  it('honours step and min', () => {
    const view = renderBlocks(player({ min: 10, max: 20, step: 5 }))
    expect(view.vars().phase).toBe(10)
    click('Next step')
    expect(view.vars().phase).toBe(15)
    expect(screen.getByRole('status').textContent).toBe('2 / 3')
    click('Next step')
    click('Next step')
    expect(view.vars().phase).toBe(20)
  })

  it('the label is an expression', () => {
    renderBlocks(player({ label: 'Step {{ phase + 1 }} of 5' }))
    expect(screen.getByRole('status').textContent).toBe('Step 1 of 5')
    click('Next step')
    expect(screen.getByRole('status').textContent).toBe('Step 2 of 5')
    expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toBe('Step 2 of 5')
  })

  it('the scrubber sets the variable', () => {
    const view = renderBlocks(player())
    fireEvent.change(screen.getByRole('slider'), { target: { value: '3' } })
    expect(view.vars().phase).toBe(3)
  })
})

describe('player playback', () => {
  it('plays on an interval, then pauses on demand', () => {
    vi.useFakeTimers()
    const view = renderBlocks(player({ interval: 500 }))
    click('Play')
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    tick(500)
    expect(view.vars().phase).toBe(1)
    tick(1000)
    expect(view.vars().phase).toBe(3)
    click('Pause')
    tick(5000)
    expect(view.vars().phase).toBe(3)
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
  })

  it('loops back to the start (loop default) and stops at the end when loop is false', () => {
    vi.useFakeTimers()
    const looping = renderBlocks(player({ max: 2, interval: 300 }))
    click('Play')
    tick(300 * 3)
    expect(looping.vars().phase).toBe(0) // 0 → 1 → 2 → 0
    looping.unmount()

    const once = renderBlocks(player({ max: 2, interval: 300, loop: false }))
    click('Play')
    tick(300 * 5)
    expect(once.vars().phase).toBe(2)
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument() // stopped by itself
  })

  it('pressing play at the end of a non-looping player restarts it', () => {
    vi.useFakeTimers()
    const view = renderBlocks(player({ max: 2, interval: 300, loop: false, value: 2 }))
    click('Play')
    expect(view.vars().phase).toBe(0)
    tick(300)
    expect(view.vars().phase).toBe(1)
  })

  it('scrubbing or stepping pauses playback', () => {
    vi.useFakeTimers()
    const view = renderBlocks(player({ interval: 400 }))
    click('Play')
    tick(400)
    fireEvent.change(screen.getByRole('slider'), { target: { value: '3' } })
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
    tick(4000)
    expect(view.vars().phase).toBe(3)
    click('Play')
    click('Previous step')
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
  })

  it('autoplay starts by itself when motion is allowed', () => {
    vi.useFakeTimers()
    const view = renderBlocks(player({ autoplay: true, interval: 300 }))
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    tick(300)
    expect(view.vars().phase).toBe(1)
  })

  it('autoplay never runs under reduced motion', () => {
    vi.useFakeTimers()
    stubReducedMotion(true)
    const view = renderBlocks(player({ autoplay: true, interval: 300 }))
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
    tick(3000)
    expect(view.vars().phase).toBe(0)
  })

  it('clears its timer on unmount', () => {
    vi.useFakeTimers()
    const view = renderBlocks(player({ autoplay: true, interval: 300 }))
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    view.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
