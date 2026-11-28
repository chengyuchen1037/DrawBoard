import { useMemo, useRef, useState } from 'react'
import { Board } from '../board/board-root.jsx'
import { parseBoardArgs, readCall, firstLine } from './boards.js'
import { useAllowHtml } from './config.js'
import { plural } from './locale.js'
import { CopySpecButton } from './copy.jsx'
import { BoardGlyph, Chevron } from './glyphs.jsx'
import { useBoardHost } from './use-host.js'

/** Read the (possibly still streaming) title of a call that has not settled yet. */
function streamedTitle(args) {
  try {
    const text = typeof args?.text === 'function' ? args.text('title') : undefined
    return typeof text === 'string' ? text.trim() : ''
  } catch {
    return ''
  }
}

function useRunning(useSession) {
  // `useSession` is a stable slot hook: either always present or never.
  return typeof useSession === 'function' ? Boolean(useSession((s) => s?.running)) : false
}

/**
 * A board is "live" while the session is running a turn and this row first appeared inside it.
 * Once the turn ends the pinned copy under the answer takes over, so the row folds itself —
 * a latch, so a later turn never re-opens it.
 */
function useLiveLatch(phase, running) {
  const latch = useRef(null)
  if (latch.current === null) latch.current = phase !== 'result' || running
  else if (latch.current && phase === 'result' && !running) latch.current = false
  return latch.current
}

function rowState(phase, call, parsed) {
  if (phase === 'preparing') return 'preparing'
  if (phase === 'start') return 'running'
  if (call.stopped) return 'stopped'
  if (call.isError) return 'error'
  // Settled successfully, but its arguments are outside the loaded history window: nothing to draw.
  if (call.argsRaw === null) return 'plain'
  return parsed?.board ? 'ok' : 'error'
}

/**
 * The tool row for one `draw_board` call: streaming skeleton → live board → folded row
 * (the pinned copy lives in the turn tail). Exported for tests; the Harness gets the
 * `createToolView(ctx)` wrapper.
 */
export function DrawBoardRow({
  ctx,
  phase,
  block,
  callId,
  inspect,
  t,
  sessionId,
  useSession,
  inputActions,
}) {
  const call = useMemo(() => readCall(phase, block), [phase, block])
  const parsed = useMemo(
    () => (phase === 'result' && !call.isError ? parseBoardArgs(call.argsRaw) : null),
    [phase, call.isError, call.argsRaw],
  )
  const running = useRunning(useSession)
  const live = useLiveLatch(phase, running)
  const allowHtml = useAllowHtml()
  const host = useBoardHost({ ctx, sessionId, inputActions, t, callId, allowHtml })
  const [override, setOverride] = useState(null)

  const state = rowState(phase, call, parsed)
  const expandable = state === 'ok' || state === 'error'
  const open = expandable && (override ?? (state === 'ok' && live))

  const board = parsed?.board ?? null
  const title = board?.title || (state === 'ok' ? t('row.untitled') : streamedTitle(call.args))
  let headline = title
  if (state === 'preparing') headline = title || t('row.drawing')
  else if (state === 'running') headline = title || t('row.rendering')
  else if (state === 'stopped') headline = t('row.stopped')
  else if (state === 'error') headline = firstLine(call.text) || t('row.error')
  else if (state === 'plain') headline = firstLine(call.text) || t('row.untitled')

  let meta = ''
  if (state === 'ok' && parsed) {
    const parts = []
    if (board && board.tabs.length > 1) parts.push(plural(t, 'stats.tab', board.tabs.length))
    if (Number.isFinite(parsed.stats?.blocks))
      parts.push(plural(t, 'stats.block', parsed.stats.blocks))
    const warnings = Number(call.meta?.warningCount ?? 0)
    if (warnings > 0) parts.push(plural(t, 'stats.warning', warnings))
    meta = parts.join(' · ')
  }

  const Head = expandable ? 'button' : 'div'
  const headProps = expandable
    ? {
        type: 'button',
        'aria-expanded': open,
        onClick: () => setOverride(!open),
      }
    : {}

  return (
    <div
      className="dbd-toolrow"
      data-state={state}
      data-open={open || undefined}
      data-dbd-call={callId}
    >
      <Head className="dbd-toolrow-head" {...headProps}>
        <span className="dbd-toolrow-glyph">
          <BoardGlyph />
        </span>
        <span className="dbd-toolrow-title">{t('row.title')}</span>
        {headline ? (
          <>
            <span className="dbd-toolrow-sep" aria-hidden="true" />
            <span
              className="dbd-toolrow-summary"
              data-shimmer={state === 'preparing' || state === 'running' ? 'on' : undefined}
              title={state === 'error' ? firstLine(call.text) : undefined}
            >
              {headline}
            </span>
          </>
        ) : null}
        {meta ? <span className="dbd-toolrow-meta">{meta}</span> : null}
        {expandable ? (
          <span className="dbd-toolrow-chevron" data-open={open || undefined}>
            <Chevron />
          </span>
        ) : null}
      </Head>

      {state === 'preparing' || state === 'running' ? (
        <div className="dbd-toolrow-skeleton" role="status" aria-label={t('skeleton.label')}>
          <span className="dbd-toolrow-skeleton-bar" style={{ width: '38%' }} />
          <span className="dbd-toolrow-skeleton-bar" style={{ width: '72%' }} />
          <span className="dbd-toolrow-skeleton-bar" style={{ width: '55%' }} />
        </div>
      ) : null}

      {open && state === 'ok' && board ? (
        <div className="dbd-toolrow-body">
          <Board
            board={board}
            host={host}
            variant={live ? 'live' : 'inline'}
            toolbar={<CopySpecButton t={t} text={() => JSON.stringify(parsed.raw, null, 2)} />}
          />
          {inspect ? (
            <button type="button" className="dbd-toolrow-inspect" onClick={inspect}>
              {t('row.inspect')}
            </button>
          ) : null}
        </div>
      ) : null}

      {open && state === 'error' ? (
        <pre className="dbd-toolrow-error">{call.text || headline}</pre>
      ) : null}
    </div>
  )
}

/**
 * Bind the row to the Client root context (needed to reach the sessions/conversation services).
 * @param {any} ctx
 */
export function createToolView(ctx) {
  return function DrawBoardToolView(props) {
    return <DrawBoardRow {...props} ctx={ctx} />
  }
}
