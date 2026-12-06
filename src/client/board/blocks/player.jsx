// player: a variable driven by first / previous / play-pause / next / last buttons and a
// scrubber. The foundation of step-through animations: other blocks react via `{{ id }}`.
import { useEffect, useRef, useState } from 'react'
import { useBoard } from '../context.js'
import { tr } from '../strings-extras.js'

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value))

function toNum(value, fallback) {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN
  return Number.isFinite(n) ? n : fallback
}

/**
 * Normalize a player block into safe integer bounds.
 * @param {any} block
 * @returns {{ min: number, max: number, step: number, interval: number, total: number }}
 */
export function playerRange(block) {
  const min = Math.trunc(toNum(block?.min, 0))
  const max = Math.max(min, Math.trunc(toNum(block?.max, min)))
  const step = Math.max(1, Math.trunc(toNum(block?.step, 1)))
  const interval = clamp(Math.round(toNum(block?.interval, 1200)), 300, 10_000)
  return { min, max, step, interval, total: Math.floor((max - min) / step) + 1 }
}

/**
 * Snap `value` to the grid `min + k·step` inside [min, max] (NaN → min).
 * @param {number} value
 * @param {{ min: number, max: number, step: number }} range
 */
export function snapPlayerValue(value, { min, max, step }) {
  if (!Number.isFinite(value)) return min
  const snapped = min + Math.round((clamp(value, min, max) - min) / step) * step
  return clamp(snapped, min, max)
}

// 16×16 glyphs (decorative; the buttons carry aria-labels)
const GLYPHS = {
  first: (
    <>
      <rect x="2.5" y="3" width="2" height="10" rx="0.6" />
      <polygon points="13,3 6,8 13,13" />
    </>
  ),
  prev: <polygon points="11,3 4.5,8 11,13" />,
  play: <polygon points="4.5,2.5 13.5,8 4.5,13.5" />,
  pause: (
    <>
      <rect x="3.5" y="3" width="3" height="10" rx="0.8" />
      <rect x="9.5" y="3" width="3" height="10" rx="0.8" />
    </>
  ),
  next: <polygon points="5,3 11.5,8 5,13" />,
  last: (
    <>
      <polygon points="3,3 10,8 3,13" />
      <rect x="11.5" y="3" width="2" height="10" rx="0.6" />
    </>
  ),
}

function Glyph({ name }) {
  return (
    <svg
      className="dbd-player-glyph"
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {GLYPHS[name]}
    </svg>
  )
}

/** Play / pause / step / scrub a bounded integer variable. */
export function PlayerBlock({ block }) {
  const b = useBoard()
  const range = playerRange(block)
  const { min, max, step, interval, total } = range
  const id = block.id
  const value = snapPlayerValue(toNum(b.vars[id], min), range)
  const loop = block.loop !== false
  const [playing, setPlaying] = useState(() => block.autoplay === true && b.motion)

  // The timer reads the latest value/range through refs, so it never restarts on every tick.
  const live = useRef({ value, range, loop })
  live.current = { value, range, loop }
  const set = (next) => b.setVar(id, snapPlayerValue(next, range))

  // Reduced motion (or animate:false) never auto-plays; a user pressing play is still honoured.
  const autoplayed = useRef(block.autoplay === true)
  useEffect(() => {
    if (!b.motion && autoplayed.current) {
      autoplayed.current = false
      setPlaying(false)
    }
  }, [b.motion])

  useEffect(() => {
    if (!playing) return undefined
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      const { value: current, range: r, loop: wrap } = live.current
      const next = current + r.step
      let target
      if (next <= r.max) target = snapPlayerValue(next, r)
      else if (wrap && r.max > r.min) target = r.min
      else {
        setPlaying(false)
        return
      }
      // remember it right away: two ticks may run before React re-renders
      live.current = { ...live.current, value: target }
      b.setVar(id, target)
    }, interval)
    return () => clearInterval(timer)
    // `b.setVar` is stable per provider; the rest is read through refs
  }, [playing, interval, id, b.setVar])

  const go = (next) => {
    setPlaying(false)
    autoplayed.current = false
    set(next)
  }
  const togglePlay = () => {
    autoplayed.current = false
    if (playing) {
      setPlaying(false)
      return
    }
    if (value >= max && !loop && max > min) set(min)
    setPlaying(true)
  }

  const position = Math.round((value - min) / step) + 1
  const custom = b.text(block.label)
  const label = custom !== '' ? custom : tr(b, 'player.position', { n: position, total })
  const atStart = value <= min
  const atEnd = value >= max

  return (
    <div
      className="dbd-player"
      role="group"
      aria-label={tr(b, 'player.group')}
      data-playing={playing ? 'true' : 'false'}
    >
      <div className="dbd-player-buttons">
        <button
          type="button"
          className="dbd-player-btn"
          aria-label={tr(b, 'player.first')}
          aria-disabled={atStart ? true : undefined}
          onClick={() => (atStart ? setPlaying(false) : go(min))}
        >
          <Glyph name="first" />
        </button>
        <button
          type="button"
          className="dbd-player-btn"
          aria-label={tr(b, 'player.prev')}
          aria-disabled={atStart ? true : undefined}
          onClick={() => (atStart ? setPlaying(false) : go(value - step))}
        >
          <Glyph name="prev" />
        </button>
        <button
          type="button"
          className="dbd-player-btn dbd-player-play"
          aria-label={tr(b, playing ? 'player.pause' : 'player.play')}
          onClick={togglePlay}
        >
          <Glyph name={playing ? 'pause' : 'play'} />
        </button>
        <button
          type="button"
          className="dbd-player-btn"
          aria-label={tr(b, 'player.next')}
          aria-disabled={atEnd ? true : undefined}
          onClick={() => (atEnd ? setPlaying(false) : go(value + step))}
        >
          <Glyph name="next" />
        </button>
        <button
          type="button"
          className="dbd-player-btn"
          aria-label={tr(b, 'player.last')}
          aria-disabled={atEnd ? true : undefined}
          onClick={() => (atEnd ? setPlaying(false) : go(max))}
        >
          <Glyph name="last" />
        </button>
      </div>
      <input
        className="dbd-player-scrub"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={tr(b, 'player.scrub')}
        aria-valuetext={label}
        style={{ '--p': max > min ? (value - min) / (max - min) : 0 }}
        onChange={(event) => {
          const next = Number(event.target.value)
          if (Number.isFinite(next)) go(next)
        }}
      />
      <span className="dbd-player-label" role="status" aria-live="polite">
        {label}
      </span>
    </div>
  )
}
