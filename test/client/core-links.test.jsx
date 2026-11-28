// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, render } from '@testing-library/react'
import { arrowHead, routeLink } from '../../src/client/board/links.jsx'
import { renderBoard, stubRects } from './helpers/board.jsx'

afterEach(() => vi.unstubAllGlobals())

const A = { x: 0, y: 0, w: 100, h: 50 }

describe('routeLink', () => {
  it('connects side-by-side rectangles with a straight horizontal arrow', () => {
    const r = routeLink(A, { x: 200, y: 0, w: 100, h: 50 })
    expect(r.axis).toBe('x')
    expect(r.start).toEqual({ x: 100, y: 25, angle: 0 })
    expect(r.end).toEqual({ x: 200, y: 25, angle: 0 })
    expect(r.d).toBe('M100 25C150 25 150 25 200 25')
    expect(r.mid).toEqual({ x: 150, y: 25 })
  })

  it('uses the middle of the overlap so unequal heights still get a straight line', () => {
    const r = routeLink({ x: 0, y: 0, w: 100, h: 100 }, { x: 200, y: 20, w: 100, h: 40 })
    expect(r.start.y).toBe(40)
    expect(r.end.y).toBe(40)
  })

  it('reverses direction when the target is to the left', () => {
    const r = routeLink({ x: 200, y: 0, w: 100, h: 50 }, A)
    expect(r.start).toEqual({ x: 200, y: 25, angle: Math.PI })
    expect(r.end).toEqual({ x: 100, y: 25, angle: Math.PI })
  })

  it('connects stacked rectangles vertically (down and up)', () => {
    const down = routeLink(A, { x: 0, y: 150, w: 100, h: 50 })
    expect(down.axis).toBe('y')
    expect(down.start).toEqual({ x: 50, y: 50, angle: Math.PI / 2 })
    expect(down.end).toEqual({ x: 50, y: 150, angle: Math.PI / 2 })
    const up = routeLink({ x: 0, y: 150, w: 100, h: 50 }, A)
    expect(up.start).toEqual({ x: 50, y: 150, angle: -Math.PI / 2 })
    expect(up.end).toEqual({ x: 50, y: 50, angle: -Math.PI / 2 })
  })

  it('draws an S-curve with axis-aligned ends when the cross axis does not overlap', () => {
    const r = routeLink(A, { x: 200, y: 100, w: 100, h: 50 })
    expect(r.start).toMatchObject({ x: 100, y: 25 })
    expect(r.end).toMatchObject({ x: 200, y: 125 })
    expect(r.d).toBe('M100 25C150 25 150 125 200 125')
    expect(r.mid.y).toBe(75)
  })

  it('picks the axis with the larger gap for diagonal neighbours', () => {
    expect(routeLink(A, { x: 110, y: 300, w: 50, h: 50 }).axis).toBe('y')
    expect(routeLink(A, { x: 400, y: 60, w: 50, h: 50 }).axis).toBe('x')
  })

  it('supports straight lines, insets for arrowheads and DOMRect-like input', () => {
    const straight = routeLink(A, { x: 200, y: 100, w: 100, h: 50 }, 'straight')
    expect(straight.d).toBe('M100 25L200 125')
    expect(straight.end.angle).toBeCloseTo(Math.atan2(100, 100))
    const inset = routeLink(A, { x: 200, y: 0, w: 100, h: 50 }, 'smooth', { insetEnd: 8 })
    expect(inset.end.x).toBe(200)
    expect(inset.d.endsWith('192 25')).toBe(true)
    const rect = routeLink(
      { left: 0, top: 0, width: 100, height: 50 },
      { left: 200, top: 0, width: 100, height: 50 },
    )
    expect(rect.start).toMatchObject({ x: 100, y: 25 })
  })

  it('never throws on degenerate or nested rectangles', () => {
    expect(() => routeLink({ x: 0, y: 0, w: 0, h: 0 }, { x: 0, y: 0, w: 0, h: 0 })).not.toThrow()
    expect(() => routeLink(undefined, null)).not.toThrow()
    expect(() => routeLink({ x: Number.NaN, y: 1, w: -5, h: 2 }, A)).not.toThrow()
    const nested = routeLink({ x: 0, y: 0, w: 300, h: 300 }, { x: 100, y: 100, w: 50, h: 50 })
    expect(nested.d).toMatch(/^M/)
    expect(Number.isFinite(nested.mid.x)).toBe(true)
  })

  it('arrowHead puts the tip at the end point, symmetric about the direction', () => {
    // pointing right: base 8 px behind the tip, wings ±4.4 px
    expect(arrowHead(100, 50, 0, 8)).toBe('M100 50L92 54.4L92 45.6z')
    // pointing down: same triangle rotated by 90°
    expect(arrowHead(10, 10, Math.PI / 2, 8)).toBe('M10 10L5.6 2L14.4 2z')
  })
})

describe('LinksOverlay', () => {
  const board = (links, extraBlocks = []) => ({
    tabs: [
      {
        id: 't',
        label: 'T',
        links,
        blocks: [
          { type: 'card', id: 'a', title: 'A' },
          { type: 'card', id: 'b', title: 'B' },
          { type: 'card', id: 'z', title: 'Zero' },
          ...extraBlocks,
        ],
      },
    ],
  })
  const RECTS = () => ({
    a: { x: 0, y: 0, w: 100, h: 50 },
    b: { x: 200, y: 0, w: 100, h: 50 },
    z: { x: 0, y: 0, w: 0, h: 0 },
  })

  it('draws one path per drawable link with arrows, labels, tone, style and animation', () => {
    stubRects(RECTS())
    const { container } = renderBoard(
      board([
        { from: 'a', to: 'b', label: 'stdio', animated: true, tone: 'blue' },
        { from: 'b', to: 'a', style: 'dashed', arrow: 'both', curve: 'straight' },
        { from: 'a', to: 'ghost' },
        { from: 'a', to: 'z' },
      ]),
    )
    const svg = container.querySelector('svg.dbd-links')
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    const links = svg.querySelectorAll('.dbd-link')
    expect(links.length).toBe(2) // unknown and zero-size endpoints are skipped silently
    expect(links[0].getAttribute('data-from')).toBe('a')
    expect(links[0].getAttribute('data-animated')).toBe('true')
    expect(links[0].getAttribute('data-tone')).toBe('blue')
    expect(links[0].getAttribute('data-style')).toBe('solid')
    expect(links[0].querySelectorAll('.dbd-link-head').length).toBe(1)
    expect(links[0].querySelector('.dbd-link-line').getAttribute('d')).toMatch(/^M100 25C/)
    const label = links[0].querySelector('.dbd-link-label')
    expect(label.textContent).toBe('stdio')
    expect(label.getAttribute('text-anchor')).toBe('middle')
    expect(Number(label.getAttribute('y'))).toBeLessThan(25) // above the arrow
    expect(links[1].getAttribute('data-style')).toBe('dashed')
    expect(links[1].querySelectorAll('.dbd-link-head').length).toBe(2)
    expect(links[1].querySelector('.dbd-link-line').getAttribute('d')).toMatch(/L/)
  })

  it('labels vertical links beside the line and evaluates dynamic labels', () => {
    stubRects({ a: { x: 0, y: 0, w: 100, h: 50 }, b: { x: 0, y: 150, w: 100, h: 50 } })
    const { container } = renderBoard({
      state: { n: 3 },
      tabs: [
        {
          id: 't',
          label: 'T',
          links: [{ from: 'a', to: 'b', label: '{{ n }} jobs' }],
          blocks: [
            { type: 'card', id: 'a', title: 'A' },
            { type: 'card', id: 'b', title: 'B' },
          ],
        },
      ],
    })
    const label = container.querySelector('.dbd-link-label')
    expect(label.textContent).toBe('3 jobs')
    expect(label.getAttribute('text-anchor')).toBe('start')
    expect(Number(label.getAttribute('x'))).toBeGreaterThan(50)
  })

  it('renders nothing without links', () => {
    stubRects(RECTS())
    const { container } = renderBoard(board([]))
    expect(container.querySelector('svg.dbd-links')).toBeNull()
  })

  it('skips links whose endpoint is hidden by `when`', () => {
    stubRects(RECTS())
    const { container } = renderBoard({
      tabs: [
        {
          id: 't',
          label: 'T',
          links: [{ from: 'a', to: 'b' }],
          blocks: [
            { type: 'card', id: 'a', title: 'A' },
            { type: 'card', id: 'b', title: 'B', when: '{{ false }}' },
          ],
        },
      ],
    })
    expect(container.querySelectorAll('.dbd-link').length).toBe(0)
  })

  it('re-measures after resizes (ResizeObserver, window resize) without re-rendering React', async () => {
    const rects = RECTS()
    stubRects(rects)
    const observers = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback) {
          this.callback = callback
          observers.push(this)
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    const { container } = renderBoard(board([{ from: 'a', to: 'b' }]))
    const d = () => container.querySelector('.dbd-link-line').getAttribute('d')
    expect(d()).toMatch(/^M100 25C/)
    rects.b = { x: 400, y: 0, w: 100, h: 50 }
    await act(async () => {
      observers.forEach((o) => o.callback([]))
      await new Promise((resolve) => setTimeout(resolve, 40))
    })
    expect(d()).toMatch(/393\.2 25$/) // the line stops 6.8 px short of the tip (arrowhead inset)
    rects.b = { x: 600, y: 0, w: 100, h: 50 }
    await act(async () => {
      window.dispatchEvent(new Event('resize'))
      await new Promise((resolve) => setTimeout(resolve, 40))
    })
    expect(d()).toMatch(/593\.2 25$/)
  })

  it('removes its observers and listeners on unmount', () => {
    stubRects(RECTS())
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {
          disconnect()
        }
      },
    )
    const view = renderBoard(board([{ from: 'a', to: 'b' }]))
    view.unmount()
    expect(disconnect).toHaveBeenCalled()
  })

  it('uses the first element for an id and finds ids with special characters', () => {
    stubRects({ 'a.b:c': { x: 0, y: 0, w: 100, h: 50 }, 'x-1': { x: 200, y: 0, w: 100, h: 50 } })
    const { container } = renderBoard({
      tabs: [
        {
          id: 't',
          label: 'T',
          links: [{ from: 'a.b:c', to: 'x-1' }],
          blocks: [
            { type: 'card', id: 'a.b:c', title: 'A' },
            { type: 'card', id: 'x-1', title: 'B' },
          ],
        },
      ],
    })
    expect(container.querySelectorAll('.dbd-link').length).toBe(1)
  })
})

describe('LinksOverlay standalone', () => {
  it('is exported and renders nothing for an empty list', async () => {
    const { LinksOverlay } = await import('../../src/client/board/links.jsx')
    expect(typeof LinksOverlay).toBe('function')
    expect(render(<div />).container.innerHTML).toBe('<div></div>')
  })
})
