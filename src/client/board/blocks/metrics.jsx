// Metric blocks: stats (KPI cards with deltas and sparklines), progress (bar / ring / segments)
// and steps (a status-aware stepper whose items may carry a selectable `detail`).
import { useBoard, useSelectable } from '../context.js'
import { Icon } from '../icons.jsx'
import { RichText } from '../rich-text.jsx'
import { tr } from '../strings-extras.js'

const isObj = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value))
const finite = (value) => typeof value === 'number' && Number.isFinite(value)

/** Trim float noise for display: up to 6 decimals, '—' for NaN / ±Infinity. */
function show(value) {
  if (!finite(value)) return '—'
  const text = String(Number(value.toFixed(6)))
  return text.includes('e') ? value.toFixed(2) : text
}

// ---------------------------------------------------------------------------------------------
// stats
// ---------------------------------------------------------------------------------------------

/**
 * Polyline points for a sparkline inside a `width × height` box (padding `pad`).
 * Non-finite values are dropped; fewer than two points → empty string.
 * @param {unknown} values
 * @param {number} [width]
 * @param {number} [height]
 * @param {number} [pad]
 * @returns {string}  "x,y x,y …"
 */
export function sparkPoints(values, width = 80, height = 28, pad = 2) {
  const data = (Array.isArray(values) ? values : [])
    .map((value) => (typeof value === 'string' && value.trim() !== '' ? Number(value) : value))
    .filter(finite)
    .slice(0, 40)
  if (data.length < 2) return ''
  const lo = Math.min(...data)
  const hi = Math.max(...data)
  const span = hi - lo || 1
  const innerW = Math.max(1, width - pad * 2)
  const innerH = Math.max(1, height - pad * 2)
  return data
    .map((value, index) => {
      const x = pad + (index / (data.length - 1)) * innerW
      const y = hi === lo ? height / 2 : pad + innerH - ((value - lo) / span) * innerH
      return `${Number(x.toFixed(2))},${Number(y.toFixed(2))}`
    })
    .join(' ')
}

/** `+3%` → 'up', `-3%` / `−3%` → 'down', anything else → 'flat'. */
export function deltaSign(text) {
  const first = String(text ?? '')
    .trim()
    .charAt(0)
  if (first === '+') return 'up'
  if (first === '-' || first === '−') return 'down'
  return 'flat'
}

function Sparkline({ values }) {
  const points = sparkPoints(values)
  if (!points) return null
  const last = points.split(' ').pop().split(',')
  return (
    <svg
      className="dbd-stat-spark"
      viewBox="0 0 80 28"
      width="80"
      height="28"
      aria-hidden="true"
      focusable="false"
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={last[0]} cy={last[1]} r="2.2" fill="currentColor" />
    </svg>
  )
}

/** Responsive grid of KPI cards. */
export function StatsBlock({ block }) {
  const b = useBoard()
  const items = (Array.isArray(block.items) ? block.items : []).filter(isObj)
  return (
    <dl className="dbd-stats" aria-label={tr(b, 'stats.group')}>
      {items.map((item, index) => {
        const value = b.text(item.value)
        const unit = b.text(item.unit)
        const delta = b.text(item.delta)
        const hint = b.text(item.hint)
        const sign = deltaSign(delta)
        const tone = item.tone ? b.tone(item.tone) : undefined
        return (
          <div className="dbd-stat" key={index} data-tone={tone} data-sign={tone ? 'tone' : sign}>
            <dt className="dbd-stat-label">
              {item.icon ? <Icon name={item.icon} size={14} /> : null}
              <span>{b.text(item.label)}</span>
            </dt>
            <dd className="dbd-stat-main">
              <span className="dbd-stat-value">{value === '' ? '—' : value}</span>
              {unit ? <span className="dbd-stat-unit">{unit}</span> : null}
            </dd>
            {delta || hint || (Array.isArray(item.spark) && item.spark.length > 1) ? (
              <dd className="dbd-stat-foot">
                {delta ? (
                  <span className="dbd-stat-delta">
                    {sign === 'up' ? (
                      <span className="dbd-stat-arrow" aria-hidden="true">
                        ▲
                      </span>
                    ) : sign === 'down' ? (
                      <span className="dbd-stat-arrow" aria-hidden="true">
                        ▼
                      </span>
                    ) : null}
                    {delta}
                  </span>
                ) : null}
                {hint ? (
                  <span className="dbd-stat-hint">
                    <RichText text={hint} inline />
                  </span>
                ) : null}
                <Sparkline values={item.spark} />
              </dd>
            ) : null}
          </div>
        )
      })}
    </dl>
  )
}

// ---------------------------------------------------------------------------------------------
// progress
// ---------------------------------------------------------------------------------------------

/**
 * Ratio (0…1) of `value` within `max`; NaN when the value is not a finite number.
 * @param {number} value
 * @param {number} max
 */
export function progressRatio(value, max) {
  if (!finite(value)) return NaN
  const top = finite(max) && max > 0 ? max : 100
  return clamp(value / top, 0, 1)
}

/**
 * The readout text for a progress bar.
 * @param {number} value
 * @param {number} max
 * @param {'percent'|'value'|'fraction'} [format]
 */
export function progressReadout(value, max, format = 'percent') {
  if (!finite(value)) return '—'
  const top = finite(max) && max > 0 ? max : 100
  if (format === 'value') return show(value)
  if (format === 'fraction') return `${show(value)} / ${show(top)}`
  return `${Math.round(progressRatio(value, top) * 100)}%`
}

const RING_RADIUS = 18
const RING_LENGTH = 2 * Math.PI * RING_RADIUS

/** Progress as a bar, a ring or discrete segments. */
export function ProgressBlock({ block }) {
  const b = useBoard()
  const value = b.num(block.value, NaN)
  const max = b.num(block.max, 100)
  const top = finite(max) && max > 0 ? max : 100
  const ratio = progressRatio(value, top)
  const known = finite(ratio)
  const format = block.format === 'value' || block.format === 'fraction' ? block.format : 'percent'
  const variant = block.variant === 'ring' || block.variant === 'segments' ? block.variant : 'bar'
  const readout = progressReadout(value, top, format)
  const label = b.text(block.label)
  const hint = b.text(block.hint)
  const tone = block.tone ? b.tone(block.tone) : 'brand'
  const segments = Number.isInteger(block.segments) ? clamp(block.segments, 3, 20) : 10
  const filled = known ? Math.round(ratio * segments) : 0
  const animated = block.animated === true && b.motion && known && ratio < 1

  const bar = (
    <div
      className="dbd-progress-bar"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={top}
      aria-valuenow={known ? clamp(value, 0, top) : undefined}
      aria-valuetext={readout}
      aria-label={label || undefined}
    >
      {variant === 'ring' ? (
        <svg className="dbd-progress-ring" viewBox="0 0 44 44" aria-hidden="true" focusable="false">
          <circle
            className="dbd-progress-ring-track"
            cx="22"
            cy="22"
            r={RING_RADIUS}
            fill="none"
            strokeWidth="5"
          />
          <circle
            className="dbd-progress-ring-fill"
            cx="22"
            cy="22"
            r={RING_RADIUS}
            fill="none"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={`${(known ? ratio : 0) * RING_LENGTH} ${RING_LENGTH}`}
            transform="rotate(-90 22 22)"
          />
          <text
            className="dbd-progress-ring-text"
            x="22"
            y="22"
            textAnchor="middle"
            dominantBaseline="central"
          >
            {readout}
          </text>
        </svg>
      ) : variant === 'segments' ? (
        <div className="dbd-progress-segments" aria-hidden="true">
          {Array.from({ length: segments }, (_, index) => (
            <span
              key={index}
              className="dbd-progress-segment"
              data-on={index < filled ? 'true' : 'false'}
            />
          ))}
        </div>
      ) : (
        <div className="dbd-progress-track" aria-hidden="true">
          <div
            className="dbd-progress-fill"
            data-animated={animated ? 'true' : undefined}
            style={{ width: `${(known ? ratio : 0) * 100}%` }}
          />
        </div>
      )}
    </div>
  )

  return (
    <div
      className="dbd-progress"
      data-variant={variant}
      data-tone={tone}
      data-known={known ? 'true' : 'false'}
    >
      {variant === 'ring' ? (
        <>
          {bar}
          <div className="dbd-progress-side">
            {label ? <div className="dbd-progress-label">{label}</div> : null}
            {hint ? (
              <div className="dbd-progress-hint">
                <RichText text={hint} inline />
              </div>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <div className="dbd-progress-head">
            <span className="dbd-progress-label">{label}</span>
            <span className="dbd-progress-readout">{readout}</span>
          </div>
          {bar}
          {hint ? (
            <div className="dbd-progress-hint">
              <RichText text={hint} inline />
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// steps
// ---------------------------------------------------------------------------------------------

const STEP_STATUSES = ['done', 'active', 'todo', 'error']
const STEP_ALIASES = {
  complete: 'done',
  completed: 'done',
  finished: 'done',
  success: 'done',
  ok: 'done',
  current: 'active',
  running: 'active',
  doing: 'active',
  inprogress: 'active',
  pending: 'todo',
  waiting: 'todo',
  upcoming: 'todo',
  next: 'todo',
  failed: 'error',
  failure: 'error',
  danger: 'error',
}

/**
 * The status of step `index`: an explicit (valid) status wins; otherwise derived from `current`
 * (index < current → done, == → active, > → todo); with no usable `current` → todo.
 * @param {unknown} explicit  the already-resolved explicit status text
 * @param {number} index
 * @param {number} current    NaN when there is no current step
 * @returns {'done'|'active'|'todo'|'error'}
 */
export function stepStatus(explicit, index, current) {
  const key = String(explicit ?? '')
    .trim()
    .toLowerCase()
    .replace(/[-_\s]+/g, '')
  if (STEP_STATUSES.includes(key)) return key
  if (STEP_ALIASES[key]) return STEP_ALIASES[key]
  if (finite(current)) return index < current ? 'done' : index === current ? 'active' : 'todo'
  return 'todo'
}

function StepItem({ item, index, status, count }) {
  const b = useBoard()
  const { props } = useSelectable(item.id, item.detail !== undefined && item.detail !== null)
  const title = b.text(item.title)
  const text = b.text(item.text)
  const badge = b.text(item.badge)
  const marker = item.icon ? (
    <Icon name={item.icon} size={14} />
  ) : status === 'done' ? (
    <Icon name="check" size={14} strokeWidth={2.4} />
  ) : status === 'error' ? (
    <Icon name="alert" size={14} strokeWidth={2.2} />
  ) : status === 'active' ? (
    <span className="dbd-step-dot" />
  ) : (
    <span className="dbd-step-num">{index + 1}</span>
  )
  return (
    <li
      className="dbd-step"
      data-status={status}
      data-last={index === count - 1 ? 'true' : undefined}
      aria-current={status === 'active' ? 'step' : undefined}
    >
      <div
        className="dbd-step-item"
        data-dbd-id={typeof item.id === 'string' && item.id ? item.id : undefined}
        {...props}
      >
        <span className="dbd-step-marker" aria-hidden="true">
          {marker}
        </span>
        <span className="dbd-step-body">
          <span className="dbd-step-title">
            {title}
            {badge ? <span className="dbd-step-badge">{badge}</span> : null}
            <span className="dbd-sr">{`, ${tr(b, `steps.${status}`)}`}</span>
          </span>
          {text ? (
            <span className="dbd-step-text">
              <RichText text={text} inline />
            </span>
          ) : null}
        </span>
      </div>
    </li>
  )
}

/** A horizontal or vertical stepper; statuses come from `current` and per-item `status`. */
export function StepsBlock({ block }) {
  const b = useBoard()
  const items = (Array.isArray(block.items) ? block.items : []).filter(isObj)
  const current = block.current === undefined ? NaN : b.num(block.current, NaN)
  const orientation =
    block.orientation === 'horizontal' || block.orientation === 'vertical'
      ? block.orientation
      : items.length <= 6
        ? 'horizontal'
        : 'vertical'
  return (
    <ol className="dbd-steps" data-orientation={orientation} aria-label={tr(b, 'steps.group')}>
      {items.map((item, index) => (
        <StepItem
          key={typeof item.id === 'string' && item.id ? item.id : index}
          item={item}
          index={index}
          count={items.length}
          status={stepStatus(item.status === undefined ? '' : b.text(item.status), index, current)}
        />
      ))}
    </ol>
  )
}
