// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { COMPONENTS, renderBlocks } from './helpers/extras-render.jsx'
import { DiagramBlock, arrowPoints, nodeStatus } from '../../src/client/board/blocks/diagram.jsx'
import { layoutDiagram } from '../../src/shared/layout.js'

COMPONENTS.diagram = DiagramBlock

const base = (extra = {}) => ({
  type: 'diagram',
  id: 'arch',
  direction: 'LR',
  nodes: [
    {
      id: 'api',
      label: 'API',
      sub: 'FastAPI',
      icon: 'api',
      tone: 'blue',
      detail: { text: 'The API' },
    },
    { id: 'q', label: 'Queue', shape: 'pill' },
    { id: 'w', label: 'Worker', shape: 'db', badge: 'x3' },
  ],
  edges: [
    { from: 'api', to: 'q', label: 'enqueue', animated: true },
    { from: 'q', to: 'w', style: 'dashed' },
  ],
  ...extra,
})

const nodeEl = (id) => document.querySelector(`g.dbd-dg-node[data-dbd-id="${id}"]`)
const edges = () => [...document.querySelectorAll('g.dbd-dg-edge')]

describe('helpers', () => {
  it('nodeStatus canonicalizes names and aliases', () => {
    expect(nodeStatus('ok')).toBe('ok')
    expect(nodeStatus('Healthy')).toBe('ok')
    expect(nodeStatus('failed')).toBe('error')
    expect(nodeStatus('in-progress')).toBe('')
    expect(nodeStatus('busy')).toBe('running')
    expect(nodeStatus(undefined)).toBe('')
    expect(nodeStatus('nonsense')).toBe('')
  })

  it('arrowPoints puts the tip at the end and the base behind it', () => {
    const points = arrowPoints(100, 50, 0, 10, 5).split(' ')
    expect(points[0]).toBe('100,50')
    expect(points[1]).toBe('90,55')
    expect(points[2]).toBe('90,45')
    // pointing down (90°): the base sits above the tip
    const down = arrowPoints(10, 10, 90, 10, 5).split(' ')
    expect(down[1].split(',').map(Number)[1]).toBeCloseTo(0, 5)
    expect(arrowPoints(NaN, 1, 0)).not.toBe('')
  })
})

describe('DiagramBlock', () => {
  it('draws nodes, labels, edges, arrowheads and an edge label', () => {
    renderBlocks(base())
    expect(document.querySelectorAll('g.dbd-dg-node')).toHaveLength(3)
    expect(nodeEl('api').textContent).toContain('API')
    expect(nodeEl('api').textContent).toContain('FastAPI')
    expect(edges()).toHaveLength(2)
    expect(document.querySelectorAll('polygon.dbd-dg-edge-head')).toHaveLength(2)
    expect(document.querySelector('.dbd-dg-edge-label text').textContent).toBe('enqueue')
    expect(edges()[0].getAttribute('data-animated')).toBe('true')
    expect(edges()[1].getAttribute('data-style')).toBe('dashed')
    expect(edges()[0].querySelector('title').textContent).toBe('api → q (enqueue)')
  })

  it('sizes the svg from the layout', () => {
    const block = base()
    renderBlocks(block)
    const layout = layoutDiagram(block)
    const svg = document.querySelector('svg.dbd-dg-svg')
    expect(svg.getAttribute('viewBox')).toBe(
      `0 0 ${Math.ceil(layout.width)} ${Math.ceil(layout.height)}`,
    )
    expect(svg.style.maxWidth).toBe(`${Math.ceil(layout.width)}px`)
    expect(svg.style.minWidth).toBe(`${Math.round(Math.ceil(layout.width) * 0.6)}px`)
    expect(svg.getAttribute('aria-label')).toContain('3 nodes')
    expect(svg.getAttribute('aria-label')).toContain('2 connections')
  })

  it('honours the height cap', () => {
    renderBlocks(base({ height: 150 }))
    expect(document.querySelector('svg.dbd-dg-svg').style.maxHeight).toBe('150px')
  })

  it('renders every shape with its own outline element', () => {
    const shapes = ['box', 'round', 'pill', 'circle', 'diamond', 'db']
    renderBlocks({
      type: 'diagram',
      nodes: shapes.map((shape) => ({ id: shape, label: shape, shape })),
      edges: [],
    })
    const outline = (shape) => nodeEl(shape).querySelector('.dbd-dg-shape')
    expect(outline('box').tagName).toBe('rect')
    expect(outline('round').tagName).toBe('rect')
    expect(Number(outline('pill').getAttribute('rx'))).toBeGreaterThan(
      Number(outline('box').getAttribute('rx')),
    )
    expect(outline('circle').tagName).toBe('circle')
    expect(outline('diamond').tagName).toBe('polygon')
    expect(outline('db').tagName).toBe('path')
    expect(nodeEl('db').querySelector('.dbd-dg-cap')).not.toBeNull()
    expect(document.body.innerHTML).not.toContain('NaN')
  })

  it('arrow: both draws two heads, none draws no head', () => {
    renderBlocks({
      type: 'diagram',
      nodes: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
        { id: 'c', label: 'C' },
      ],
      edges: [
        { from: 'a', to: 'b', arrow: 'both' },
        { from: 'b', to: 'c', arrow: 'none' },
      ],
    })
    const [both, none] = edges()
    expect(both.querySelectorAll('polygon')).toHaveLength(2)
    expect(none.querySelectorAll('polygon')).toHaveLength(0)
  })

  it('edge tones and node tones become data-tone', () => {
    renderBlocks({
      type: 'diagram',
      nodes: [
        { id: 'a', label: 'A', tone: 'ok' },
        { id: 'b', label: 'B' },
      ],
      edges: [{ from: 'a', to: 'b', tone: 'warn' }],
    })
    expect(nodeEl('a').getAttribute('data-tone')).toBe('green')
    expect(nodeEl('b').hasAttribute('data-tone')).toBe(false)
    expect(edges()[0].getAttribute('data-tone')).toBe('amber')
  })

  it('shows built-in icons as svg and emoji as text; badges and status dots', () => {
    renderBlocks({
      type: 'diagram',
      nodes: [
        { id: 'a', label: 'A', icon: 'db', badge: 'v2', status: 'failed' },
        { id: 'b', label: 'B', icon: '🔥' },
        { id: 'c', label: 'C', icon: 'nonexistent-name' },
      ],
      edges: [],
    })
    expect(nodeEl('a').querySelector('svg[data-icon="db"]')).not.toBeNull()
    expect(nodeEl('a').querySelector('.dbd-dg-badge text').textContent).toBe('v2')
    expect(nodeEl('a').getAttribute('data-status')).toBe('error')
    expect(nodeEl('a').querySelector('circle.dbd-dg-status')).not.toBeNull()
    expect(nodeEl('b').querySelector('text.dbd-dg-icon-text').textContent).toBe('🔥')
    expect(nodeEl('c').querySelector('.dbd-dg-icon')).toBeNull()
    expect(nodeEl('b').querySelector('circle.dbd-dg-status')).toBeNull()
  })

  it('status, highlight and pulse react to variables; labels re-layout', () => {
    renderBlocks([
      { type: 'slider', id: 'n', label: 'N', min: 0, max: 5, value: 0 },
      {
        type: 'diagram',
        nodes: [
          {
            id: 'a',
            label: 'Step {{ n }}',
            status: '{{ n > 1 ? "ok" : "running" }}',
            highlight: '{{ n == 3 }}',
            pulse: '{{ n >= 4 }}',
          },
          { id: 'b', label: 'B' },
        ],
        edges: [{ from: 'a', to: 'b' }],
      },
    ])
    expect(nodeEl('a').textContent).toContain('Step 0')
    expect(nodeEl('a').getAttribute('data-status')).toBe('running')
    expect(nodeEl('a').hasAttribute('data-highlight')).toBe(false)
    fireEvent.change(screen.getByRole('slider'), { target: { value: '3' } })
    expect(nodeEl('a').textContent).toContain('Step 3')
    expect(nodeEl('a').getAttribute('data-status')).toBe('ok')
    expect(nodeEl('a').getAttribute('data-highlight')).toBe('true')
    expect(nodeEl('a').hasAttribute('data-pulse')).toBe(false)
    fireEvent.change(screen.getByRole('slider'), { target: { value: '4' } })
    expect(nodeEl('a').getAttribute('data-pulse')).toBe('true')
    expect(nodeEl('a').hasAttribute('data-highlight')).toBe(false)
  })

  it('nodes with a detail are selectable buttons; others are plain groups', async () => {
    const user = userEvent.setup()
    renderBlocks(base())
    const api = nodeEl('api')
    expect(api.getAttribute('role')).toBe('button')
    expect(api.getAttribute('tabindex')).toBe('0')
    expect(api.getAttribute('aria-pressed')).toBe('false')
    expect(api.getAttribute('aria-label')).toBe('API, FastAPI')
    expect(nodeEl('q').getAttribute('role')).toBe('group')
    expect(nodeEl('q').hasAttribute('tabindex')).toBe(false)
    await user.click(api)
    expect(screen.getByTestId('dbd-selected').textContent).toBe('api')
    expect(api.getAttribute('aria-pressed')).toBe('true')
    expect(api.getAttribute('data-selected')).toBe('true')
    api.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByTestId('dbd-selected').textContent).toBe('')
    await user.keyboard(' ')
    expect(screen.getByTestId('dbd-selected').textContent).toBe('api')
    await user.click(nodeEl('q')) // no detail: nothing happens
    expect(screen.getByTestId('dbd-selected').textContent).toBe('api')
  })

  it('hovering or focusing a node dims the unrelated edges', () => {
    renderBlocks({
      type: 'diagram',
      nodes: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
        { id: 'c', label: 'C' },
        { id: 'd', label: 'D' },
      ],
      edges: [
        { from: 'a', to: 'b', label: 'ab' },
        { from: 'c', to: 'd', label: 'cd' },
      ],
    })
    const [ab, cd] = edges()
    fireEvent.mouseEnter(nodeEl('a'))
    expect(ab.hasAttribute('data-dim')).toBe(false)
    expect(cd.getAttribute('data-dim')).toBe('true')
    expect(document.querySelectorAll('.dbd-dg-edge-label[data-dim="true"]')).toHaveLength(1)
    fireEvent.mouseLeave(nodeEl('a'))
    expect(document.querySelectorAll('[data-dim]')).toHaveLength(0)
    fireEvent.focus(nodeEl('d'))
    expect(ab.getAttribute('data-dim')).toBe('true')
    expect(cd.hasAttribute('data-dim')).toBe(false)
  })

  it('handles cycles, self-loops and parallel edges', () => {
    renderBlocks({
      type: 'diagram',
      direction: 'TB',
      nodes: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
      ],
      edges: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'a' },
        { from: 'a', to: 'a', label: 'retry' },
        { from: 'a', to: 'b', style: 'dotted' },
      ],
    })
    expect(edges()).toHaveLength(4)
    expect(document.body.innerHTML).not.toContain('NaN')
  })

  it('shows a note for empty or garbage diagrams and skips bad entries', () => {
    const { unmount } = renderBlocks({ type: 'diagram', nodes: [], edges: [] })
    expect(document.querySelector('.dbd-dg-empty').textContent).toBe('Nothing to show')
    unmount()
    renderBlocks({
      type: 'diagram',
      nodes: [
        null,
        7,
        { label: 'no id' },
        { id: 'a', label: 'A' },
        { id: 'a', label: 'dup' },
        { id: 'b' },
      ],
      edges: [null, { from: 'a', to: 'missing' }, { from: 'a', to: 'b' }, 'x'],
    })
    expect(document.querySelectorAll('g.dbd-dg-node')).toHaveLength(2)
    expect(edges()).toHaveLength(1)
    expect(nodeEl('b').textContent).toContain('b') // label falls back to the id
  })

  it('lays out a big graph', () => {
    const nodes = Array.from({ length: 60 }, (_, i) => ({ id: `n${i}`, label: `Node ${i}` }))
    const list = Array.from({ length: 150 }, (_, i) => ({
      from: `n${i % 60}`,
      to: `n${(i * 7 + 3) % 60}`,
    }))
    renderBlocks({ type: 'diagram', nodes, edges: list })
    expect(document.querySelectorAll('g.dbd-dg-node')).toHaveLength(60)
    expect(document.body.innerHTML).not.toContain('NaN')
  })
})
