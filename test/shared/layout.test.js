import { describe, expect, it } from 'vitest'
import { estimateWidth, layoutDiagram } from '../../src/shared/layout.js'

const node = (id, extra = {}) => ({ id, label: id, shape: 'box', ...extra })
const edge = (from, to, extra = {}) => ({
  from,
  to,
  style: 'solid',
  animated: false,
  arrow: 'end',
  tone: 'neutral',
  ...extra,
})
const diagram = (nodes, edges = [], extra = {}) => ({
  type: 'diagram',
  direction: 'LR',
  curve: 'smooth',
  nodes: nodes.map((n) => (typeof n === 'string' ? node(n) : n)),
  edges,
  ...extra,
})

const rectOf = (n) => ({ l: n.x, t: n.y, r: n.x + n.w, b: n.y + n.h })
const overlaps = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5
function expectNoOverlap(layout) {
  for (let i = 0; i < layout.nodes.length; i += 1) {
    for (let j = i + 1; j < layout.nodes.length; j += 1) {
      expect(
        overlaps(rectOf(layout.nodes[i]), rectOf(layout.nodes[j])),
        `${layout.nodes[i].id} vs ${layout.nodes[j].id}`,
      ).toBe(false)
    }
  }
}
function onBoundary(n, p, tolerance = 1.5) {
  const inside =
    p.x >= n.x - tolerance &&
    p.x <= n.x + n.w + tolerance &&
    p.y >= n.y - tolerance &&
    p.y <= n.y + n.h + tolerance
  const edgeHit =
    Math.abs(p.x - n.x) <= tolerance ||
    Math.abs(p.x - (n.x + n.w)) <= tolerance ||
    Math.abs(p.y - n.y) <= tolerance ||
    Math.abs(p.y - (n.y + n.h)) <= tolerance
  return inside && edgeHit
}

describe('basic shapes of graphs', () => {
  it('lays out a single node inside its margin', () => {
    const layout = layoutDiagram(diagram(['a']))
    expect(layout.nodes).toHaveLength(1)
    expect(layout.nodes[0]).toMatchObject({ id: 'a', x: 16, y: 16 })
    expect(layout.width).toBeCloseTo(layout.nodes[0].w + 32, 0)
    expect(layout.height).toBeCloseTo(layout.nodes[0].h + 32, 0)
    expect(layout.edges).toEqual([])
  })

  it('ranks a chain left to right with edges that end on the node boundaries', () => {
    const layout = layoutDiagram(diagram(['a', 'b', 'c'], [edge('a', 'b'), edge('b', 'c')]))
    const [a, b, c] = layout.nodes
    expect(a.cx).toBeLessThan(b.cx)
    expect(b.cx).toBeLessThan(c.cx)
    expectNoOverlap(layout)
    const [ab, bc] = layout.edges
    expect(ab).toMatchObject({
      id: 'e1',
      from: 'a',
      to: 'b',
      style: 'solid',
      arrow: 'end',
      animated: false,
    })
    expect(ab.path.startsWith('M')).toBe(true)
    expect(onBoundary(a, ab.start)).toBe(true)
    expect(onBoundary(b, ab.end)).toBe(true)
    expect(onBoundary(b, bc.start)).toBe(true)
    expect(onBoundary(c, bc.end)).toBe(true)
    expect(Math.abs(ab.end.angle)).toBeLessThan(5) // pointing right
  })

  it('handles fork/join (diamond) graphs without overlaps', () => {
    const layout = layoutDiagram(
      diagram(
        ['s', 'l', 'r', 't'],
        [edge('s', 'l'), edge('s', 'r'), edge('l', 't'), edge('r', 't')],
      ),
    )
    const byId = Object.fromEntries(layout.nodes.map((n) => [n.id, n]))
    expect(byId.s.cx).toBeLessThan(byId.l.cx)
    expect(byId.l.cx).toBeCloseTo(byId.r.cx, 0)
    expect(byId.l.cy).not.toBeCloseTo(byId.r.cy, 0)
    expect(byId.t.cx).toBeGreaterThan(byId.l.cx)
    expectNoOverlap(layout)
  })

  it('threads long edges through dummy positions so they do not cross nodes', () => {
    const layout = layoutDiagram(
      diagram(
        ['a', 'b', 'c', 'd'],
        [edge('a', 'b'), edge('b', 'c'), edge('c', 'd'), edge('a', 'd', { label: 'skip' })],
      ),
    )
    const skip = layout.edges.find((e) => e.id === 'e4')
    expect(skip.points.length).toBeGreaterThan(2)
    expect(skip.label).toBe('skip')
    expect(skip.labelAt).toEqual({ x: expect.any(Number), y: expect.any(Number) })
    const middle = layout.nodes.filter((n) => n.id === 'b' || n.id === 'c')
    for (const p of skip.points.slice(1, -1)) {
      for (const m of middle)
        expect(p.y < m.y - 1 || p.y > m.y + m.h + 1 || p.x < m.x || p.x > m.x + m.w).toBe(true)
    }
  })

  it('supports cycles by routing the back edge', () => {
    const layout = layoutDiagram(
      diagram(['a', 'b', 'c'], [edge('a', 'b'), edge('b', 'c'), edge('c', 'a')]),
    )
    expect(layout.nodes.map((n) => n.id)).toEqual(['a', 'b', 'c'])
    const [a, , c] = layout.nodes
    expect(a.cx).toBeLessThan(c.cx)
    const back = layout.edges.find((e) => e.id === 'e3')
    expect(back.from).toBe('c')
    expect(back.to).toBe('a')
    expect(onBoundary(c, back.start)).toBe(true)
    expect(onBoundary(a, back.end)).toBe(true)
    expectNoOverlap(layout)
  })

  it('draws self-loops above the node', () => {
    const layout = layoutDiagram(diagram(['a'], [edge('a', 'a', { label: 'retry' })]))
    const [loop] = layout.edges
    const [a] = layout.nodes
    expect(loop.from).toBe('a')
    expect(loop.to).toBe('a')
    expect(loop.path).toMatch(/^M[\d.\- ]+C/)
    expect(loop.start.angle).toBe(-90)
    expect(loop.labelAt.y).toBeLessThan(a.y + 1)
    expect(layout.height).toBeGreaterThan(a.h + 32) // room for the loop
  })

  it('separates parallel edges', () => {
    const layout = layoutDiagram(
      diagram(['a', 'b'], [edge('a', 'b'), edge('a', 'b'), edge('b', 'a')]),
    )
    const starts = layout.edges.map((e) => `${e.start.x},${e.start.y}`)
    expect(new Set(starts).size).toBe(3)
    expectNoOverlap(layout)
  })

  it('places disconnected components without overlap', () => {
    const layout = layoutDiagram(
      diagram(['a', 'b', 'x', 'y', 'z'], [edge('a', 'b'), edge('x', 'y')]),
    )
    expect(layout.nodes).toHaveLength(5)
    expectNoOverlap(layout)
  })
})

describe('directions and options', () => {
  const edges = [edge('a', 'b'), edge('a', 'c'), edge('b', 'd'), edge('c', 'd')]
  const ids = ['a', 'b', 'c', 'd']

  it('mirrors RL/BT and rotates TB consistently', () => {
    const lr = layoutDiagram(diagram(ids, edges, { direction: 'LR' }))
    const rl = layoutDiagram(diagram(ids, edges, { direction: 'RL' }))
    const tb = layoutDiagram(diagram(ids, edges, { direction: 'TB' }))
    const bt = layoutDiagram(diagram(ids, edges, { direction: 'BT' }))
    const at = (layout, id) => layout.nodes.find((n) => n.id === id)
    expect(at(lr, 'a').cx).toBeLessThan(at(lr, 'd').cx)
    expect(at(rl, 'a').cx).toBeGreaterThan(at(rl, 'd').cx)
    expect(at(tb, 'a').cy).toBeLessThan(at(tb, 'd').cy)
    expect(at(bt, 'a').cy).toBeGreaterThan(at(bt, 'd').cy)
    expect(lr.direction).toBe('LR')
    expect(tb.direction).toBe('TB')
    for (const layout of [lr, rl, tb, bt]) expectNoOverlap(layout)
    expect(Math.abs(at(tb, 'a').cx - at(tb, 'd').cx)).toBeLessThan(2) // centred column
    const arrowDown = tb.edges[0].end.angle
    expect(arrowDown).toBeGreaterThan(45)
    expect(arrowDown).toBeLessThan(135)
  })

  it('honours gaps and clamps them', () => {
    const tight = layoutDiagram(diagram(['a', 'b'], [edge('a', 'b')], { rankGap: 24 }))
    const wide = layoutDiagram(diagram(['a', 'b'], [edge('a', 'b')], { rankGap: 240 }))
    expect(wide.width).toBeGreaterThan(tight.width + 150)
    const crazy = layoutDiagram(
      diagram(['a', 'b'], [edge('a', 'b')], { rankGap: 99999, nodeGap: -5 }),
    )
    expect(crazy.width).toBeLessThan(wide.width + 1)
  })

  it('offers straight and orthogonal routing', () => {
    const straight = layoutDiagram(diagram(['a', 'b'], [edge('a', 'b')], { curve: 'straight' }))
    expect(straight.edges[0].path).toMatch(/^M[\d.\- ]+L[\d.\- ]+$/)
    const ortho = layoutDiagram(
      diagram(['a', 'b', 'c'], [edge('a', 'b'), edge('a', 'c')], { curve: 'orthogonal' }),
    )
    for (const e of ortho.edges) expect(e.path).toMatch(/^M/)
    expect(ortho.edges.some((e) => e.path.includes('Q') || e.path.includes('L'))).toBe(true)
  })

  it('sizes nodes for their text, wrapping long labels and CJK', () => {
    const long = layoutDiagram(
      diagram([
        node('x', {
          label: 'A very long service name that must wrap onto several lines to fit',
          sub: 'and a subtitle that also wraps nicely',
        }),
      ]),
    )
    const [n] = long.nodes
    expect(n.lines.length).toBeGreaterThan(1)
    expect(n.lines.length).toBeLessThanOrEqual(3)
    expect(n.subLines.length).toBeGreaterThanOrEqual(1)
    expect(n.w).toBeLessThanOrEqual(168 + 28 + 24 + 2)
    const cjk = layoutDiagram(diagram([node('c', { label: '语音合成服务网关与调度器模块' })]))
    expect(cjk.nodes[0].lines.length).toBeGreaterThan(1)
    expect(estimateWidth('中文', 13)).toBeGreaterThan(estimateWidth('ab', 13))
  })

  it('applies shape-specific sizing and boundaries', () => {
    const layout = layoutDiagram(
      diagram(
        [
          node('a', { shape: 'diamond', label: 'Decide' }),
          node('b', { shape: 'circle', label: 'Go' }),
          node('c', { shape: 'db', label: 'Store' }),
        ],
        [edge('a', 'b'), edge('b', 'c')],
      ),
    )
    const [a, b, c] = layout.nodes
    expect(b.w).toBe(b.h)
    expect(a.w).toBeGreaterThan(88)
    expect(c.h).toBeGreaterThan(42)
    const [ab] = layout.edges
    expect(onBoundary(b, ab.end, 3)).toBe(true)
  })

  it('accepts a custom text measure', () => {
    const wide = layoutDiagram(diagram(['abc']), { measure: () => 500 })
    const narrow = layoutDiagram(diagram(['abc']), { measure: () => 1 })
    expect(wide.nodes[0].w).toBeGreaterThanOrEqual(narrow.nodes[0].w)
  })
})

describe('robustness', () => {
  it('is deterministic', () => {
    const spec = diagram(
      ['a', 'b', 'c', 'd', 'e'],
      [edge('a', 'c'), edge('b', 'c'), edge('c', 'd'), edge('d', 'a'), edge('c', 'e')],
    )
    expect(JSON.stringify(layoutDiagram(spec))).toBe(
      JSON.stringify(layoutDiagram(structuredClone(spec))),
    )
  })

  it('skips edges with unknown endpoints and duplicate nodes, echoing ids by input order', () => {
    const layout = layoutDiagram(
      diagram(
        ['a', 'b', node('a', { label: 'dup' })],
        [
          edge('a', 'ghost'),
          edge('a', 'b', {
            label: 'ok',
            animated: true,
            style: 'dashed',
            arrow: 'both',
            tone: 'blue',
          }),
        ],
      ),
    )
    expect(layout.nodes.map((n) => n.id)).toEqual(['a', 'b'])
    expect(layout.edges).toHaveLength(1)
    expect(layout.edges[0]).toMatchObject({
      id: 'e2',
      label: 'ok',
      animated: true,
      style: 'dashed',
      arrow: 'both',
      tone: 'blue',
    })
  })

  it('returns an empty layout for garbage instead of throwing', () => {
    for (const garbage of [
      undefined,
      null,
      42,
      'x',
      {},
      { nodes: 'nope' },
      { nodes: [null, 1, {}] },
      { nodes: [] },
    ]) {
      const layout = layoutDiagram(garbage)
      expect(layout.nodes).toEqual([])
      expect(layout.edges).toEqual([])
    }
    expect(() =>
      layoutDiagram({ nodes: [{ id: 'a' }], edges: [null, { from: 1, to: 2 }] }),
    ).not.toThrow()
  })

  it('handles 60 nodes / 150 edges quickly and without overlaps', () => {
    let seed = 7
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    const ids = Array.from({ length: 60 }, (_, i) => `n${i}`)
    const edges = Array.from({ length: 150 }, () =>
      edge(ids[Math.floor(rand() * 60)], ids[Math.floor(rand() * 60)]),
    )
    const started = performance.now()
    const layout = layoutDiagram(diagram(ids, edges))
    expect(performance.now() - started).toBeLessThan(400)
    expect(layout.nodes).toHaveLength(60)
    expectNoOverlap(layout)
    for (const e of layout.edges) {
      expect(Number.isFinite(e.start.x) && Number.isFinite(e.end.y)).toBe(true)
      expect(e.path).not.toMatch(/NaN|Infinity/)
    }
    expect(layout.width).toBeGreaterThan(0)
  })
})
