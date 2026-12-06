// diagram: auto-laid-out node–link graph (src/shared/layout.js) drawn as one SVG. Node and edge
// labels are expressions, so the layout is recomputed only when the *resolved* text changes;
// status / highlight / pulse are re-evaluated on every render without touching the layout.
import { useMemo, useState } from 'react'
import { useBoard, useSelectable } from '../context.js'
import { Icon, isIconName } from '../icons.jsx'
import { estimateWidth, layoutDiagram } from '../../../shared/layout.js'
import { tr } from '../strings-extras.js'

const isObj = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const finite = (value) => typeof value === 'number' && Number.isFinite(value)
const n2 = (value) => Math.round(value * 100) / 100

const STATUS_ALIASES = {
  success: 'ok',
  healthy: 'ok',
  good: 'ok',
  green: 'ok',
  done: 'ok',
  complete: 'ok',
  completed: 'ok',
  warning: 'warn',
  degraded: 'warn',
  amber: 'warn',
  failed: 'error',
  failure: 'error',
  danger: 'error',
  down: 'error',
  red: 'error',
  err: 'error',
  active: 'running',
  busy: 'running',
  loading: 'running',
  working: 'running',
  pending: 'idle',
  inactive: 'idle',
  paused: 'idle',
  stopped: 'idle',
  off: 'idle',
}

/** Canonical node status (`ok|warn|error|running|idle`) or '' for none / unknown. */
export function nodeStatus(value) {
  const key = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[-_\s]+/g, '')
  if (key === '') return ''
  if (['ok', 'warn', 'error', 'running', 'idle'].includes(key)) return key
  return STATUS_ALIASES[key] ?? ''
}

/**
 * Arrowhead triangle with its tip at (x, y) pointing along `angle` (degrees, 0 = +x, clockwise
 * on screen). Returns the SVG `points` string.
 * @param {number} x
 * @param {number} y
 * @param {number} angle
 * @param {number} [length]
 * @param {number} [half]   half of the base width
 */
export function arrowPoints(x, y, angle, length = 9, half = 4.4) {
  const rad = (angle * Math.PI) / 180
  const dx = Math.cos(rad)
  const dy = Math.sin(rad)
  const bx = x - dx * length
  const by = y - dy * length
  return [
    [x, y],
    [bx - dy * half, by + dx * half],
    [bx + dy * half, by - dx * half],
  ]
    .map(([px, py]) => `${n2(px)},${n2(py)}`)
    .join(' ')
}

/**
 * The SVG element for a node outline at (x, y, w, h). `pad` grows the outline (selection ring).
 * @param {string} shape
 * @param {{ x: number, y: number, w: number, h: number }} box
 * @param {Record<string, any>} props
 * @param {number} [pad]
 */
export function ShapeOutline({ shape, box, props, pad = 0 }) {
  // NB: never name a local `h` — in the production bundle it would shadow the JSX factory.
  const x = box.x - pad
  const y = box.y - pad
  const width = box.w + pad * 2
  const height = box.h + pad * 2
  switch (shape) {
    case 'circle':
      return (
        <circle
          cx={n2(x + width / 2)}
          cy={n2(y + height / 2)}
          r={n2(Math.min(width, height) / 2)}
          {...props}
        />
      )
    case 'diamond':
      return (
        <polygon
          points={`${n2(x + width / 2)},${n2(y)} ${n2(x + width)},${n2(y + height / 2)} ${n2(x + width / 2)},${n2(y + height)} ${n2(x)},${n2(y + height / 2)}`}
          strokeLinejoin="round"
          {...props}
        />
      )
    case 'db': {
      const cap = Math.min(9, height / 4)
      const rx = width / 2
      return (
        <path
          d={
            `M${n2(x)} ${n2(y + cap)} A${n2(rx)} ${n2(cap)} 0 0 1 ${n2(x + width)} ${n2(y + cap)}` +
            ` V${n2(y + height - cap)} A${n2(rx)} ${n2(cap)} 0 0 1 ${n2(x)} ${n2(y + height - cap)} Z`
          }
          {...props}
        />
      )
    }
    case 'pill':
      return (
        <rect
          x={n2(x)}
          y={n2(y)}
          width={n2(width)}
          height={n2(height)}
          rx={n2(height / 2)}
          {...props}
        />
      )
    case 'round':
      return (
        <rect
          x={n2(x)}
          y={n2(y)}
          width={n2(width)}
          height={n2(height)}
          rx={n2(Math.min(16, height / 2.4))}
          {...props}
        />
      )
    default:
      return (
        <rect
          x={n2(x)}
          y={n2(y)}
          width={n2(width)}
          height={n2(height)}
          rx={n2(Math.min(7, height / 4))}
          {...props}
        />
      )
  }
}

function NodeIcon({ name, x, y, size }) {
  if (typeof name !== 'string' || name === '') return null
  if (isIconName(name)) {
    return (
      <g transform={`translate(${n2(x)} ${n2(y)})`} className="dbd-dg-icon">
        <Icon name={name} size={size} />
      </g>
    )
  }
  if (/^[A-Za-z0-9_.:-]+$/.test(name)) return null
  return (
    <text
      className="dbd-dg-icon dbd-dg-icon-text"
      x={n2(x + size / 2)}
      y={n2(y + size / 2)}
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={size * 0.95}
      aria-hidden="true"
    >
      {Array.from(name).slice(0, 4).join('')}
    </text>
  )
}

/** One node: shape, text, icon, badge, status dot, ring; selectable when it has a `detail`. */
function DiagramNode({ node, spec, hover, onHover }) {
  const b = useBoard()
  const { selectable, props } = useSelectable(
    spec.id,
    spec.detail !== undefined && spec.detail !== null,
  )
  // (no local named `h`: the production bundle's JSX factory is `h`)
  const { x, y, w, cx, cy } = node
  const nodeHeight = node.h
  const shape = spec.shape || 'box'
  const tone = spec.tone ? b.tone(spec.tone) : undefined
  const status = spec.status === undefined ? '' : nodeStatus(b.text(spec.status))
  const highlight = spec.highlight !== undefined && b.bool(spec.highlight, false)
  const pulse = spec.pulse !== undefined && b.bool(spec.pulse, false)
  const badge = spec.badge === undefined ? '' : b.text(spec.badge)
  const hasIcon = typeof spec.icon === 'string' && spec.icon !== ''
  const lines =
    Array.isArray(node.lines) && node.lines.length ? node.lines : [String(spec.label ?? spec.id)]
  const subLines = Array.isArray(node.subLines) ? node.subLines : []
  const textHeight = lines.length * 18 + subLines.length * 15
  // text block centred in the free area (right of the icon, below the cap of a cylinder)
  const left = x + 14 + (hasIcon ? 24 : 0)
  const right = x + w - 14
  const textX =
    shape === 'diamond' || shape === 'circle' ? cx + (hasIcon ? 12 : 0) : (left + right) / 2
  const shift = shape === 'db' ? 4 : 0
  let cursor = cy - textHeight / 2 + shift
  const rows = []
  lines.forEach((line, i) => {
    rows.push({ key: `l${i}`, className: 'dbd-dg-label', text: line, y: cursor + 9 })
    cursor += 18
  })
  subLines.forEach((line, i) => {
    rows.push({ key: `s${i}`, className: 'dbd-dg-sub', text: line, y: cursor + 7.5 })
    cursor += 15
  })
  const label = b.text(spec.label) || spec.id
  const sub = b.text(spec.sub)
  const ariaLabel = [label, sub, status && tr(b, `status.${status}`)].filter(Boolean).join(', ')
  const badgeWidth = badge ? Math.max(20, estimateWidth(badge, 10) + 12) : 0

  return (
    <g
      className="dbd-dg-node"
      data-dbd-id={spec.id}
      data-tone={tone}
      data-shape={shape}
      data-status={status || undefined}
      data-highlight={highlight ? 'true' : undefined}
      data-pulse={pulse ? 'true' : undefined}
      data-hover={hover ? 'true' : undefined}
      onMouseEnter={() => onHover(spec.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(spec.id)}
      onBlur={() => onHover(null)}
      {...(selectable
        ? { ...props, 'aria-label': ariaLabel }
        : { role: 'group', 'aria-label': ariaLabel })}
    >
      <title>{[label, sub].filter(Boolean).join(' — ')}</title>
      <ShapeOutline
        shape={shape}
        box={node}
        pad={4}
        props={{ className: 'dbd-dg-ring', fill: 'none' }}
      />
      <ShapeOutline shape={shape} box={node} props={{ className: 'dbd-dg-shape' }} />
      {shape === 'db' ? (
        <path
          className="dbd-dg-cap"
          fill="none"
          d={`M${n2(x)} ${n2(y + Math.min(9, nodeHeight / 4))} A${n2(w / 2)} ${n2(Math.min(9, nodeHeight / 4))} 0 0 0 ${n2(x + w)} ${n2(y + Math.min(9, nodeHeight / 4))}`}
        />
      ) : null}
      {hasIcon ? <NodeIcon name={spec.icon} x={x + 12} y={cy - 8 + shift} size={16} /> : null}
      {rows.map((row) => (
        <text
          key={row.key}
          className={row.className}
          x={n2(textX)}
          y={n2(row.y)}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {row.text}
        </text>
      ))}
      {status ? (
        <circle className="dbd-dg-status" cx={n2(x + w - 11)} cy={n2(y + 11)} r="4" />
      ) : null}
      {badge ? (
        <g
          className="dbd-dg-badge"
          transform={`translate(${n2(x + w - badgeWidth - 6)} ${n2(y - 8)})`}
        >
          <rect width={n2(badgeWidth)} height="16" rx="8" />
          <text x={n2(badgeWidth / 2)} y="8.5" textAnchor="middle" dominantBaseline="central">
            {badge}
          </text>
        </g>
      ) : null}
    </g>
  )
}

/** Edge: path, arrowheads and (separately drawn, above the lines) its label pill. */
function EdgeLine({ edge, tone, dim }) {
  const arrow = edge.arrow === 'none' || edge.arrow === 'both' ? edge.arrow : 'end'
  return (
    <g
      className="dbd-dg-edge"
      data-style={edge.style === 'dashed' || edge.style === 'dotted' ? edge.style : 'solid'}
      data-animated={edge.animated === true ? 'true' : undefined}
      data-tone={tone}
      data-dim={dim ? 'true' : undefined}
      data-from={edge.from}
      data-to={edge.to}
    >
      <title>{`${edge.from} → ${edge.to}${edge.label ? ` (${edge.label})` : ''}`}</title>
      <path className="dbd-dg-edge-line" d={edge.path} fill="none" />
      {arrow !== 'none' && edge.end ? (
        <polygon
          className="dbd-dg-edge-head"
          points={arrowPoints(edge.end.x, edge.end.y, edge.end.angle)}
        />
      ) : null}
      {arrow === 'both' && edge.start ? (
        <polygon
          className="dbd-dg-edge-head"
          points={arrowPoints(edge.start.x, edge.start.y, edge.start.angle + 180)}
        />
      ) : null}
    </g>
  )
}

function EdgeLabel({ edge, dim }) {
  if (!edge.label || !edge.labelAt) return null
  const width = estimateWidth(edge.label, 11) + 14
  return (
    <g
      className="dbd-dg-edge-label"
      data-dim={dim ? 'true' : undefined}
      transform={`translate(${n2(edge.labelAt.x)} ${n2(edge.labelAt.y)})`}
      pointerEvents="none"
    >
      <rect x={n2(-width / 2)} y="-9" width={n2(width)} height="18" rx="9" />
      <text textAnchor="middle" dominantBaseline="central" y="0.5">
        {edge.label}
      </text>
    </g>
  )
}

/** Resolve the (reactive) text of nodes and edges into plain data for the layout. */
function resolveDiagram(b, block) {
  const nodes = (Array.isArray(block.nodes) ? block.nodes : []).filter(
    (node) => isObj(node) && typeof node.id === 'string' && node.id !== '',
  )
  const resolvedNodes = nodes.map((node) => ({
    id: node.id,
    label: b.text(node.label) || node.id,
    sub: b.text(node.sub),
    shape: node.shape,
    icon: node.icon,
  }))
  const edges = (Array.isArray(block.edges) ? block.edges : []).map((edge) =>
    isObj(edge)
      ? {
          from: edge.from,
          to: edge.to,
          label: b.text(edge.label),
          style: edge.style,
          animated: edge.animated === true,
          arrow: edge.arrow,
          tone: edge.tone,
        }
      : null,
  )
  return { nodes, resolvedNodes, edges }
}

/** Flowcharts, pipelines, state machines and service maps. */
export function DiagramBlock({ block }) {
  const b = useBoard()
  const [hover, setHover] = useState(null)
  const { nodes, resolvedNodes, edges } = resolveDiagram(b, block)
  const key = JSON.stringify([
    block.direction,
    block.curve,
    block.nodeGap,
    block.rankGap,
    resolvedNodes,
    edges,
  ])
  const layout = useMemo(
    () =>
      layoutDiagram({
        direction: block.direction,
        curve: block.curve,
        nodeGap: block.nodeGap,
        rankGap: block.rankGap,
        nodes: resolvedNodes,
        edges: edges.map((edge) => edge ?? {}),
      }),
    // `key` captures every input; the arrays themselves change identity on each render
    [key],
  )

  const specs = new Map(nodes.map((node) => [node.id, node]))
  const laidOut = (layout.nodes ?? []).filter((node) => specs.has(node.id))
  if (laidOut.length === 0 || !finite(layout.width) || !finite(layout.height)) {
    return (
      <div className="dbd-dg dbd-dg-empty" role="note">
        {tr(b, 'diagram.empty')}
      </div>
    )
  }

  const W = Math.max(1, Math.ceil(layout.width))
  const H = Math.max(1, Math.ceil(layout.height))
  const cap = Number.isInteger(block.height) && block.height > 0 ? block.height : undefined
  const related = (edge) => hover === null || edge.from === hover || edge.to === hover
  const drawnEdges = (layout.edges ?? []).filter(
    (edge) => isObj(edge) && typeof edge.path === 'string' && edge.path !== '',
  )

  return (
    <div className="dbd-dg" data-direction={layout.direction}>
      <div className="dbd-dg-scroll">
        <svg
          className="dbd-dg-svg"
          viewBox={`0 0 ${W} ${H}`}
          role="group"
          aria-label={tr(b, 'diagram.summary', { nodes: laidOut.length, edges: drawnEdges.length })}
          focusable="false"
          style={{ maxWidth: W, minWidth: Math.round(W * 0.6), maxHeight: cap }}
        >
          <g className="dbd-dg-edges">
            {drawnEdges.map((edge) => (
              <EdgeLine
                key={edge.id}
                edge={edge}
                tone={edge.tone ? b.tone(edge.tone) : undefined}
                dim={!related(edge)}
              />
            ))}
          </g>
          <g className="dbd-dg-edge-labels">
            {drawnEdges.map((edge) => (
              <EdgeLabel key={edge.id} edge={edge} dim={!related(edge)} />
            ))}
          </g>
          <g className="dbd-dg-nodes">
            {laidOut.map((node) => (
              <DiagramNode
                key={node.id}
                node={node}
                spec={specs.get(node.id)}
                hover={hover === node.id}
                onHover={setHover}
              />
            ))}
          </g>
        </svg>
      </div>
    </div>
  )
}
