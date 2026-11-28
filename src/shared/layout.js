// Layered graph layout + edge routing for the `diagram` block (docs/ARCHITECTURE.md §3.5).
//
// Deterministic Sugiyama-style layout: cycle removal → longest-path ranking → dummy nodes for long
// edges → barycenter ordering → coordinate relaxation → boundary-clipped edge routing. Pure data in,
// pure data out; no DOM, no randomness, never throws (garbage input yields an empty layout).
import { ENUMS } from './limits.js'

const MARGIN = 16
const DUMMY_BREADTH = 6

const clamp = (value, lo, hi, fallback) => {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback
  return Math.min(hi, Math.max(lo, n))
}
const round1 = (n) => Math.round(n * 10) / 10
const isCjk = (ch) =>
  /[\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/u.test(ch)

/** Default text-width estimator (px): CJK ≈ 1em, latin ≈ 0.56em, digits 0.58em, spaces 0.32em. */
export function estimateWidth(text, fontSize, bold = false) {
  let width = 0
  for (const ch of String(text)) {
    width += isCjk(ch)
      ? 1
      : ch === ' '
        ? 0.32
        : /\d/.test(ch)
          ? 0.58
          : /[A-Z]/.test(ch)
            ? 0.64
            : 0.56
  }
  return width * fontSize * (bold ? 1.04 : 1)
}

/** Greedy wrap into ≤ maxLines lines no wider than maxWidth (words, hyphens and CJK characters). */
function wrap(text, maxWidth, fontSize, bold, measure, maxLines) {
  const tokens =
    String(text).match(
      /[\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]|[^\s\u2e80-\ua4cf\uac00-\ud7af]+-?|\s+/gu,
    ) ?? []
  const lines = []
  let line = ''
  let truncated = false
  const push = (value) => {
    if (lines.length < maxLines) lines.push(value.trim())
    else truncated = true
  }
  for (const token of tokens) {
    const candidate = line + token
    if (line === '' || measure(candidate.trimEnd(), fontSize, bold) <= maxWidth) {
      line = candidate
      continue
    }
    push(line)
    line = token.trimStart()
  }
  if (line.trim() !== '' || lines.length === 0) push(line)
  if (truncated && lines.length > 0) {
    let last = lines[lines.length - 1]
    while (last.length > 1 && measure(`${last}…`, fontSize, bold) > maxWidth)
      last = last.slice(0, -1)
    lines[lines.length - 1] = `${last.trimEnd()}…`
  }
  // a single unbreakable token wider than the box: hard-cut it
  return lines.map((value) => {
    if (measure(value, fontSize, bold) <= maxWidth * 1.15) return value
    let cut = value
    while (cut.length > 1 && measure(`${cut}…`, fontSize, bold) > maxWidth) cut = cut.slice(0, -1)
    return `${cut}…`
  })
}

function sizeNode(node, measure) {
  const maxWidth = 168
  const lines = wrap(node.label ?? node.id, maxWidth, 13, true, measure, 3)
  const subLines = node.sub ? wrap(node.sub, maxWidth, 11, false, measure, 2) : []
  const textWidth = Math.max(
    0,
    ...lines.map((l) => measure(l, 13, true)),
    ...subLines.map((l) => measure(l, 11, false)),
  )
  let w = Math.max(88, Math.ceil(textWidth + 28 + (node.icon ? 24 : 0)))
  let h = Math.max(42, 18 * lines.length + 15 * subLines.length + 18)
  switch (node.shape) {
    case 'circle':
      w = h = Math.max(w, h) + 8
      break
    case 'diamond':
      w = Math.ceil(w * 1.45)
      h = Math.ceil(h * 1.6)
      break
    case 'db':
      h += 16
      break
    default:
  }
  return { w, h, lines, subLines }
}

// ---------------------------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------------------------

function boundaryPoint(node, tx, ty) {
  const dx = tx - node.cx
  const dy = ty - node.cy
  if (dx === 0 && dy === 0) return { x: node.cx + node.w / 2, y: node.cy }
  const hw = node.w / 2
  const hh = node.h / 2
  let t
  if (node.shape === 'circle') t = 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2)
  else if (node.shape === 'diamond') t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh)
  else
    t = Math.min(dx === 0 ? Infinity : hw / Math.abs(dx), dy === 0 ? Infinity : hh / Math.abs(dy))
  return { x: node.cx + dx * t, y: node.cy + dy * t }
}

const angleOf = (from, to) => round1((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI)
const same = (a, b) => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01

/** Catmull-Rom through `points` → cubic Bézier segments `[c1, c2, end]`. */
function catmullRom(points) {
  const segments = []
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] ?? p2
    segments.push([
      { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 },
      { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 },
      p2,
    ])
  }
  return segments
}

/** Orthogonal polyline through `points` with rounded corners → path commands. */
function orthogonal(points, horizontal, radius = 8) {
  const route = [points[0]]
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i - 1]
    const q = points[i]
    if (horizontal) {
      const mid = (p.x + q.x) / 2
      route.push({ x: mid, y: p.y }, { x: mid, y: q.y })
    } else {
      const mid = (p.y + q.y) / 2
      route.push({ x: p.x, y: mid }, { x: q.x, y: mid })
    }
    route.push(q)
  }
  const clean = route.filter((p, i) => i === 0 || !same(p, route[i - 1]))
  const cmds = [['M', clean[0].x, clean[0].y]]
  for (let i = 1; i < clean.length - 1; i += 1) {
    const a = clean[i - 1]
    const c = clean[i]
    const b = clean[i + 1]
    const inLen = Math.hypot(c.x - a.x, c.y - a.y)
    const outLen = Math.hypot(b.x - c.x, b.y - c.y)
    const r = Math.min(radius, inLen / 2, outLen / 2)
    if (r < 1) {
      cmds.push(['L', c.x, c.y])
      continue
    }
    cmds.push(
      ['L', c.x - ((c.x - a.x) / inLen) * r, c.y - ((c.y - a.y) / inLen) * r],
      ['Q', c.x, c.y, c.x + ((b.x - c.x) / outLen) * r, c.y + ((b.y - c.y) / outLen) * r],
    )
  }
  const last = clean[clean.length - 1]
  cmds.push(['L', last.x, last.y])
  return { cmds, clean }
}

function polylineMid(points) {
  let total = 0
  for (let i = 1; i < points.length; i += 1)
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
  let walk = total / 2
  for (let i = 1; i < points.length; i += 1) {
    const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
    if (walk <= len && len > 0) {
      const t = walk / len
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * t,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * t,
      }
    }
    walk -= len
  }
  return points[0]
}

function pathString(cmds, dx, dy) {
  return cmds
    .map(
      ([op, ...nums]) =>
        `${op}${nums.map((n, i) => round1(n + (i % 2 === 0 ? dx : dy))).join(' ')}`,
    )
    .join('')
}

// ---------------------------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------------------------

const EMPTY = () => ({ direction: 'LR', width: 0, height: 0, nodes: [], edges: [] })

/**
 * Lay out a normalized `diagram` block.
 * @param {object} diagram  `{ direction, nodes, edges, nodeGap?, rankGap?, curve }`
 * @param {{ measure?: (text: string, fontSize: number, bold?: boolean) => number }} [options]
 */
export function layoutDiagram(diagram, options = {}) {
  try {
    return compute(diagram, options)
  } catch {
    return EMPTY()
  }
}

function compute(diagram, options) {
  if (!diagram || typeof diagram !== 'object' || !Array.isArray(diagram.nodes)) return EMPTY()
  const measure = typeof options.measure === 'function' ? options.measure : estimateWidth
  const direction = ENUMS.diagramDirection.includes(diagram.direction) ? diagram.direction : 'LR'
  const curve = ENUMS.diagramCurve.includes(diagram.curve) ? diagram.curve : 'smooth'
  const horizontal = direction === 'LR' || direction === 'RL'
  const nodeGap = clamp(diagram.nodeGap, 12, 200, 36)
  const rankGap = clamp(diagram.rankGap, 24, 240, 72)

  // --- nodes -------------------------------------------------------------------------------
  const nodes = []
  const index = new Map()
  for (const raw of diagram.nodes) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || index.has(raw.id)) continue
    index.set(raw.id, nodes.length)
    nodes.push({
      id: raw.id,
      shape: ENUMS.diagramShape.includes(raw.shape) ? raw.shape : 'box',
      ...sizeNode(raw, measure),
    })
  }
  const n = nodes.length
  if (n === 0) return { ...EMPTY(), direction }

  // --- edges -------------------------------------------------------------------------------
  const edges = []
  ;(Array.isArray(diagram.edges) ? diagram.edges : []).forEach((raw, i) => {
    if (!raw || typeof raw !== 'object' || !index.has(raw.from) || !index.has(raw.to)) return
    edges.push({
      i,
      id: `e${i + 1}`,
      a: index.get(raw.from),
      b: index.get(raw.to),
      raw,
    })
  })

  // --- cycle removal (reverse back edges for layering only) -------------------------------
  const out = Array.from({ length: n }, () => [])
  edges.forEach((e, k) => {
    if (e.a !== e.b) out[e.a].push(k)
  })
  const state = new Array(n).fill(0) // 0 new, 1 on stack, 2 done
  const reversed = new Set()
  const stack = []
  for (let root = 0; root < n; root += 1) {
    if (state[root] !== 0) continue
    stack.push([root, 0])
    state[root] = 1
    while (stack.length) {
      const frame = stack[stack.length - 1]
      const [u, at] = frame
      if (at < out[u].length) {
        frame[1] += 1
        const k = out[u][at]
        const v = edges[k].b
        if (state[v] === 1) reversed.add(k)
        else if (state[v] === 0) {
          state[v] = 1
          stack.push([v, 0])
        }
      } else {
        state[u] = 2
        stack.pop()
      }
    }
  }

  // --- ranking -----------------------------------------------------------------------------
  const layerEdges = [] // { k, from, to } with from → to pointing "forward"
  edges.forEach((e, k) => {
    if (e.a === e.b) return
    layerEdges.push(reversed.has(k) ? { k, from: e.b, to: e.a } : { k, from: e.a, to: e.b })
  })
  const indeg = new Array(n).fill(0)
  const succ = Array.from({ length: n }, () => [])
  const pred = Array.from({ length: n }, () => [])
  for (const le of layerEdges) {
    indeg[le.to] += 1
    succ[le.from].push(le.to)
    pred[le.to].push(le.from)
  }
  const rank = new Array(n).fill(0)
  const queue = []
  for (let v = 0; v < n; v += 1) if (indeg[v] === 0) queue.push(v)
  const topo = []
  for (let head = 0; head < queue.length; head += 1) {
    const u = queue[head]
    topo.push(u)
    for (const v of succ[u]) {
      rank[v] = Math.max(rank[v], rank[u] + 1)
      indeg[v] -= 1
      if (indeg[v] === 0) queue.push(v)
    }
  }
  // tighten sources toward their nearest successor
  for (let t = topo.length - 1; t >= 0; t -= 1) {
    const u = topo[t]
    if (pred[u].length === 0 && succ[u].length > 0)
      rank[u] = Math.min(...succ[u].map((v) => rank[v])) - 1
  }
  const base = Math.min(...rank)
  for (let v = 0; v < n; v += 1) rank[v] -= base

  // --- dummy nodes for long edges ----------------------------------------------------------
  const vertices = nodes.map((node, v) => ({ real: true, node, rank: rank[v] }))
  const up = Array.from({ length: n }, () => [])
  const down = Array.from({ length: n }, () => [])
  const chain = new Map() // edge index → dummy vertex ids in forward order
  const link = (a, b) => {
    down[a].push(b)
    up[b].push(a)
  }
  for (const le of layerEdges) {
    let previous = le.from
    const dummies = []
    for (let r = rank[le.from] + 1; r < rank[le.to]; r += 1) {
      const id = vertices.length
      vertices.push({ real: false, rank: r })
      up.push([])
      down.push([])
      dummies.push(id)
      link(previous, id)
      previous = id
    }
    link(previous, le.to)
    chain.set(le.k, dummies)
  }
  const layerCount = Math.max(...vertices.map((v) => v.rank)) + 1
  const layers = Array.from({ length: layerCount }, () => [])
  vertices.forEach((vertex, id) => layers[vertex.rank].push(id))

  // --- ordering (barycenter sweeps) ----------------------------------------------------------
  const position = new Array(vertices.length).fill(0)
  const refresh = () => layers.forEach((layer) => layer.forEach((id, p) => (position[id] = p)))
  refresh()
  const sweep = (neighbors, order) => {
    for (const r of order) {
      const layer = layers[r]
      const keyed = layer.map((id, p) => {
        const ns = neighbors[id]
        return { id, key: ns.length ? ns.reduce((s, m) => s + position[m], 0) / ns.length : p, p }
      })
      keyed.sort((x, y) => x.key - y.key || x.p - y.p)
      layers[r] = keyed.map((k) => k.id)
      layers[r].forEach((id, p) => (position[id] = p))
    }
  }
  const downOrder = Array.from({ length: layerCount - 1 }, (_, r) => r + 1)
  const upOrder = Array.from({ length: layerCount - 1 }, (_, r) => layerCount - 2 - r)
  for (let pass = 0; pass < 8; pass += 1) {
    sweep(up, downOrder)
    sweep(down, upOrder)
  }

  // --- coordinates ---------------------------------------------------------------------------
  const breadth = vertices.map((v) => (v.real ? (horizontal ? v.node.h : v.node.w) : DUMMY_BREADTH))
  const depthSize = vertices.map((v) => (v.real ? (horizontal ? v.node.w : v.node.h) : 0))
  const b = new Array(vertices.length).fill(0)
  for (const layer of layers) {
    let cursor = 0
    for (const id of layer) {
      b[id] = cursor + breadth[id] / 2
      cursor += breadth[id] + nodeGap
    }
  }
  const settle = (layer, desired) => {
    const count = layer.length
    const left = new Array(count)
    const right = new Array(count)
    for (let i = 0; i < count; i += 1) {
      left[i] =
        i === 0
          ? desired[0]
          : Math.max(
              desired[i],
              left[i - 1] + (breadth[layer[i - 1]] + breadth[layer[i]]) / 2 + nodeGap,
            )
    }
    for (let i = count - 1; i >= 0; i -= 1) {
      right[i] =
        i === count - 1
          ? desired[i]
          : Math.min(
              desired[i],
              right[i + 1] - (breadth[layer[i]] + breadth[layer[i + 1]]) / 2 - nodeGap,
            )
    }
    layer.forEach((id, i) => (b[id] = (left[i] + right[i]) / 2))
  }
  for (let pass = 0; pass < 10; pass += 1) {
    const downward = pass % 2 === 0
    const order = downward ? downOrder : upOrder
    for (const r of order) {
      const layer = layers[r]
      const neighbors = downward ? up : down
      settle(
        layer,
        layer.map((id) =>
          neighbors[id].length
            ? neighbors[id].reduce((s, m) => s + b[m], 0) / neighbors[id].length
            : b[id],
        ),
      )
    }
  }
  const minB = Math.min(...vertices.map((_, id) => b[id] - breadth[id] / 2))
  for (let id = 0; id < vertices.length; id += 1) b[id] -= minB

  const layerDepth = layers.map((layer) => Math.max(0, ...layer.map((id) => depthSize[id])))
  const d = []
  let cursor = 0
  layerDepth.forEach((size, r) => {
    d[r] = cursor + size / 2
    cursor += size + rankGap
  })
  const totalDepth = cursor - rankGap

  // final coordinates (centres)
  const centre = vertices.map((vertex, id) => {
    const along = d[vertex.rank]
    const mirrored = direction === 'RL' || direction === 'BT' ? totalDepth - along : along
    return horizontal ? { x: mirrored, y: b[id] } : { x: b[id], y: mirrored }
  })
  const placed = nodes.map((node, v) => ({ ...node, cx: centre[v].x, cy: centre[v].y }))

  // --- edges ---------------------------------------------------------------------------------
  const groups = new Map()
  edges.forEach((e, k) => {
    if (e.a === e.b) return
    const key = e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`
    groups.set(key, [...(groups.get(key) ?? []), k])
  })
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  const grow = (p) => {
    bounds.minX = Math.min(bounds.minX, p.x)
    bounds.minY = Math.min(bounds.minY, p.y)
    bounds.maxX = Math.max(bounds.maxX, p.x)
    bounds.maxY = Math.max(bounds.maxY, p.y)
  }
  for (const node of placed) {
    grow({ x: node.cx - node.w / 2, y: node.cy - node.h / 2 })
    grow({ x: node.cx + node.w / 2, y: node.cy + node.h / 2 })
  }

  const routed = edges.map((e, k) => {
    const from = placed[e.a]
    const to = placed[e.b]
    if (e.a === e.b) {
      const sx = from.cx + from.w * 0.22
      const sy = from.cy - from.h / 2
      const ex = from.cx + from.w / 2
      const ey = from.cy - from.h * 0.2
      const c1 = { x: sx, y: sy - 34 }
      const c2 = { x: ex + 34, y: ey - 34 }
      for (const p of [c1, c2, { x: sx, y: sy }, { x: ex, y: ey }]) grow(p)
      return {
        e,
        cmds: [
          ['M', sx, sy],
          ['C', c1.x, c1.y, c2.x, c2.y, ex, ey],
        ],
        points: [
          { x: sx, y: sy },
          { x: ex, y: ey },
        ],
        label: { x: ex + 26, y: sy - 26 },
        start: { x: sx, y: sy, angle: -90 },
        end: { x: ex, y: ey, angle: round1(angleOf(c2, { x: ex, y: ey })) },
      }
    }
    const isReversed = reversed.has(k)
    const dummies = (chain.get(k) ?? []).map((id) => centre[id])
    const forward = isReversed ? [...dummies].reverse() : dummies
    const group = groups.get(e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`) ?? [k]
    const offset =
      forward.length === 0 && group.length > 1
        ? (group.indexOf(k) - (group.length - 1) / 2) * 12
        : 0
    const shift = horizontal ? { x: 0, y: offset } : { x: offset, y: 0 }
    const firstTarget = forward[0] ?? { x: to.cx + shift.x, y: to.cy + shift.y }
    const lastSource = forward[forward.length - 1] ?? { x: from.cx + shift.x, y: from.cy + shift.y }
    const start = boundaryPoint(from, firstTarget.x, firstTarget.y)
    const end = boundaryPoint(to, lastSource.x, lastSource.y)
    const points = [start, ...forward, end]
    let cmds
    let anchors = points
    let startAngle
    let endAngle
    if (curve === 'straight') {
      cmds = [['M', start.x, start.y], ...points.slice(1).map((p) => ['L', p.x, p.y])]
      startAngle = angleOf(points[0], points[1])
      endAngle = angleOf(points[points.length - 2], points[points.length - 1])
    } else if (curve === 'orthogonal') {
      const route = orthogonal(points, horizontal)
      cmds = route.cmds
      anchors = route.clean
      startAngle = angleOf(anchors[0], anchors[1])
      endAngle = angleOf(anchors[anchors.length - 2], anchors[anchors.length - 1])
    } else {
      let segments
      if (points.length === 2) {
        const dx = (end.x - start.x) / 2
        const dy = (end.y - start.y) / 2
        segments = [
          horizontal
            ? [{ x: start.x + dx, y: start.y }, { x: end.x - dx, y: end.y }, end]
            : [{ x: start.x, y: start.y + dy }, { x: end.x, y: end.y - dy }, end],
        ]
      } else segments = catmullRom(points)
      cmds = [
        ['M', start.x, start.y],
        ...segments.map(([c1, c2, p]) => ['C', c1.x, c1.y, c2.x, c2.y, p.x, p.y]),
      ]
      const firstControl = same(segments[0][0], start) ? segments[0][1] : segments[0][0]
      const lastSegment = segments[segments.length - 1]
      const lastControl = same(lastSegment[1], end) ? lastSegment[0] : lastSegment[1]
      startAngle = angleOf(start, firstControl)
      endAngle = angleOf(lastControl, end)
      for (const [c1, c2] of segments) {
        grow(c1)
        grow(c2)
      }
    }
    for (const p of anchors) grow(p)
    return {
      e,
      cmds,
      points: anchors,
      label: polylineMid(anchors),
      start: { x: start.x, y: start.y, angle: startAngle },
      end: { x: end.x, y: end.y, angle: endAngle },
    }
  })

  // --- output (translate so everything sits inside the margin) -------------------------------
  const dx = MARGIN - bounds.minX
  const dy = MARGIN - bounds.minY
  const at = (p) => ({ x: round1(p.x + dx), y: round1(p.y + dy) })
  return {
    direction,
    width: round1(bounds.maxX - bounds.minX + MARGIN * 2),
    height: round1(bounds.maxY - bounds.minY + MARGIN * 2),
    nodes: placed.map((node) => ({
      id: node.id,
      x: round1(node.cx - node.w / 2 + dx),
      y: round1(node.cy - node.h / 2 + dy),
      w: node.w,
      h: node.h,
      cx: round1(node.cx + dx),
      cy: round1(node.cy + dy),
      lines: node.lines,
      subLines: node.subLines,
    })),
    edges: routed.map(({ e, cmds, points, label, start, end }) => ({
      id: e.id,
      from: String(e.raw.from),
      to: String(e.raw.to),
      path: pathString(cmds, dx, dy),
      points: points.map(at),
      ...(e.raw.label ? { label: String(e.raw.label), labelAt: at(label) } : {}),
      start: { ...at(start), angle: start.angle },
      end: { ...at(end), angle: end.angle },
      style: ENUMS.edgeStyle.includes(e.raw.style) ? e.raw.style : 'solid',
      animated: e.raw.animated === true,
      arrow: ENUMS.edgeArrow.includes(e.raw.arrow) ? e.raw.arrow : 'end',
      tone: typeof e.raw.tone === 'string' ? e.raw.tone : 'neutral',
    })),
  }
}
