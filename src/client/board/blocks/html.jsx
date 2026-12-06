// The `html` block: model-authored HTML/CSS/JS in a sandboxed frame (docs/SPEC.md §5). It is off
// unless the operator sets allowHtml: true, because the frame is not network-isolated.
//
// Security model (see frame.js and SECURITY.md): the frame is untrusted code in
// <iframe sandbox="allow-scripts"> (opaque origin) under a CSP that blocks fetch, images, CSS links,
// forms and subframes, but not script self-navigation, WebRTC or dns-prefetch. It can only send
// validated messages to this component, and nothing it sends is ever submitted without the user
// clicking a host-rendered confirmation (`draft` only fills the composer). Navigation away is
// detected and stopped, but only after the request has already been made.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBoard } from '../context.js'
import {
  FRAME_CSP,
  FRAME_LIMITS,
  buildFrameDocument,
  readThemeVars,
  themeMessage,
  validateFrameMessage,
} from '../frame.js'

export { buildFrameDocument, readThemeVars, validateFrameMessage } from '../frame.js'

const THEME_ATTRIBUTES = [
  'class',
  'style',
  'data-theme',
  'data-color-scheme',
  'data-scheme',
  'data-mode',
]

const clampHeight = (value) =>
  Math.min(FRAME_LIMITS.maxHeight, Math.max(FRAME_LIMITS.minHeight, Math.round(Number(value) || 0)))

/** Pending request from the frame, awaiting the user's decision. */
function ConfirmBar({ pending, t, canSend, onSend, onEdit, onOpen, onDismiss }) {
  const isOpen = pending.kind === 'open'
  return (
    <div
      className="dbd-html-confirm"
      role="group"
      aria-label={isOpen ? t('html.confirmOpen') : t('html.confirmSend')}
      data-kind={pending.kind}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onDismiss()
        }
      }}
    >
      <div className="dbd-html-confirm-label">
        {isOpen ? t('html.confirmOpen') : t('html.confirmSend')}
      </div>
      <blockquote className="dbd-html-confirm-text">{pending.value}</blockquote>
      {pending.error ? (
        <div className="dbd-html-confirm-error" role="alert">
          {pending.error}
        </div>
      ) : null}
      <div className="dbd-html-confirm-actions">
        {isOpen ? (
          <button type="button" className="dbd-html-btn" data-primary="true" onClick={onOpen}>
            {t('html.open')}
          </button>
        ) : (
          <>
            {canSend ? (
              <button
                type="button"
                className="dbd-html-btn"
                data-primary="true"
                disabled={pending.busy === true}
                onClick={onSend}
              >
                {t('html.send')}
              </button>
            ) : null}
            <button type="button" className="dbd-html-btn" onClick={onEdit}>
              {t('html.edit')}
            </button>
          </>
        )}
        <button type="button" className="dbd-html-btn" onClick={onDismiss}>
          {t('html.dismiss')}
        </button>
      </div>
    </div>
  )
}

function HtmlFrame({ block }) {
  const b = useBoard()
  const latest = useRef(b)
  latest.current = b
  const frameRef = useRef(null)
  const wrapRef = useRef(null)
  const loads = useRef(0)
  const gate = useRef({ count: 0, last: 0, warned: false })
  const autoHeight = block.autoHeight !== false

  const [height, setHeight] = useState(() => clampHeight(block.height ?? 240))
  const [pending, setPending] = useState(null)
  const [note, setNote] = useState('')
  const [blocked, setBlocked] = useState(false)

  // The document is built once per `html` value: theme changes are pushed with postMessage so a
  // running widget never reloads (and never loses its state) when the user switches themes.
  const doc = useMemo(
    () =>
      buildFrameDocument({
        html: block.html,
        vars: readThemeVars(globalThis.document?.body ?? null, latest.current.scheme),
        scheme: latest.current.scheme,
      }),
    [block.html],
  )

  const postTheme = useCallback((type) => {
    const win = frameRef.current?.contentWindow
    if (!win) return
    const scheme = latest.current.scheme
    const vars = readThemeVars(wrapRef.current ?? globalThis.document?.body ?? null, scheme)
    try {
      win.postMessage(themeMessage(type, scheme, vars), '*')
    } catch {
      /* the frame may be gone */
    }
  }, [])

  // Theme sync: host theme attributes / OS scheme changes → debounced push into the frame.
  useEffect(() => {
    let timer = 0
    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(() => postTheme('theme'), 100)
    }
    const doc = globalThis.document
    const observer = typeof MutationObserver === 'function' ? new MutationObserver(schedule) : null
    if (observer && doc) {
      for (const target of [doc.documentElement, doc.body]) {
        if (target)
          observer.observe(target, { attributes: true, attributeFilter: THEME_ATTRIBUTES })
      }
    }
    const media = globalThis.matchMedia?.('(prefers-color-scheme: dark)')
    media?.addEventListener?.('change', schedule)
    return () => {
      clearTimeout(timer)
      observer?.disconnect()
      media?.removeEventListener?.('change', schedule)
    }
  }, [postTheme])

  useEffect(() => {
    postTheme('theme')
  }, [b.scheme, postTheme])

  // Messages from the frame: strict source + shape validation, rate limits, then the host decides.
  useEffect(() => {
    const request = (message) => {
      const state = gate.current
      const now = Date.now()
      if (
        state.count >= FRAME_LIMITS.maxRequests ||
        now - state.last < FRAME_LIMITS.minIntervalMs
      ) {
        if (state.count >= FRAME_LIMITS.maxRequests && !state.warned) {
          state.warned = true
          setNote(latest.current.t('html.limit'))
        }
        return
      }
      state.count += 1
      state.last = now
      if (message.type === 'draft') {
        latest.current.draft(message.text)
        setNote(latest.current.t('html.drafted'))
        return
      }
      setNote('')
      setPending({
        kind: message.type,
        value: message.type === 'open' ? message.url : message.text,
      })
    }
    const onMessage = (event) => {
      const win = frameRef.current?.contentWindow
      if (!win || event.source !== win) return
      const message = validateFrameMessage(event.data)
      if (!message) return
      if (message.type === 'ready') postTheme('init')
      else if (message.type === 'resize') {
        if (autoHeight || message.explicit) setHeight(clampHeight(message.height))
      } else request(message)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [autoHeight, postTheme])

  const onLoad = useCallback(() => {
    // The first load is our own srcdoc. Any further load means the widget navigated (or reloaded)
    // the frame: drop it rather than let it show an arbitrary page inside the conversation. This
    // cannot undo the navigation request, which is already on its way when `load` fires.
    loads.current += 1
    if (loads.current > 1) setBlocked(true)
  }, [])

  const onSend = useCallback(async () => {
    const value = pending?.value
    if (!value) return
    setPending((current) => current && { ...current, busy: true, error: undefined })
    const result = await latest.current.send(value)
    if (result?.ok) setPending(null)
    else {
      setPending(
        (current) =>
          current && {
            ...current,
            busy: false,
            error: result?.error || latest.current.t('send.unavailable'),
          },
      )
    }
  }, [pending])

  const onEdit = useCallback(() => {
    if (pending?.value) latest.current.draft(pending.value)
    setPending(null)
  }, [pending])

  const onOpen = useCallback(() => {
    if (pending?.value) globalThis.open?.(pending.value, '_blank', 'noopener,noreferrer')
    setPending(null)
  }, [pending])

  const dismiss = useCallback(() => setPending(null), [])

  if (blocked) {
    return (
      <div className="dbd-html-note" role="note" data-state="blocked">
        {b.t('html.navBlocked')}
      </div>
    )
  }

  return (
    <div className="dbd-html" ref={wrapRef} data-dbd-html="true">
      {block.title ? <div className="dbd-html-title">{block.title}</div> : null}
      <iframe
        ref={frameRef}
        className="dbd-html-frame"
        data-dbd-frame="true"
        title={block.title || b.t('html.title')}
        sandbox="allow-scripts"
        srcDoc={doc}
        // Defence in depth on top of the in-document CSP (Chromium "embedded enforcement").
        csp={FRAME_CSP}
        referrerPolicy="no-referrer"
        style={{ height }}
        onLoad={onLoad}
      />
      {pending ? (
        <ConfirmBar
          pending={pending}
          t={b.t}
          canSend={b.canSend}
          onSend={onSend}
          onEdit={onEdit}
          onOpen={onOpen}
          onDismiss={dismiss}
        />
      ) : null}
      {note ? (
        <div className="dbd-html-note" role="status" data-state="info">
          {note}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Sandboxed custom UI. Renders a small notice instead when the operator disabled html blocks.
 * @param {{ block: { html?: string, title?: string, height?: number, autoHeight?: boolean } }} props
 */
export function HtmlBlock({ block }) {
  const b = useBoard()
  if (!b.allowHtml) {
    return (
      <div className="dbd-html-note" role="note" data-state="disabled">
        {b.t('html.disabled')}
      </div>
    )
  }
  return <HtmlFrame block={block} />
}
