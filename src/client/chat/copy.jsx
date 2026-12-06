import { useCallback, useEffect, useRef, useState } from 'react'
import { CopyGlyph, CheckGlyph } from './glyphs.jsx'

/**
 * Copy text with the async clipboard API, falling back to a hidden textarea.
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand?.('copy') === true
    area.remove()
    return ok
  } catch {
    return false
  }
}

/** Toolbar button that copies the board's JSON spec (handy for reuse or bug reports). */
export function CopySpecButton({ text, t }) {
  const [state, setState] = useState('idle')
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  const onClick = useCallback(
    async (event) => {
      event.stopPropagation()
      const ok = await copyText(typeof text === 'function' ? text() : text)
      setState(ok ? 'done' : 'failed')
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setState('idle'), 1600)
    },
    [text],
  )
  const label =
    state === 'done' ? t('copy.done') : state === 'failed' ? t('copy.failed') : t('copy.label')
  return (
    <button
      type="button"
      className="dbd-chat-iconbtn"
      onClick={onClick}
      title={label}
      aria-label={label}
      data-state={state}
    >
      {state === 'done' ? <CheckGlyph /> : <CopyGlyph />}
    </button>
  )
}
