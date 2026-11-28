// BoardContext + useBoard(): the single hook every block component builds on (see
// docs/ARCHITECTURE.md §4.1), plus the small helpers blocks share for tones and selection.
import { createContext, useCallback, useContext } from 'react'
import { TONES, TONE_ALIASES } from '../../shared/limits.js'

/** The value is created by <BoardProvider>; `null` means "no provider above". */
export const BoardContext = createContext(null)

/**
 * Access the board runtime (variables, selection, expressions, send, …).
 * Must be called below a <BoardProvider>.
 * @returns {import('./provider.jsx').BoardRuntime}
 */
export function useBoard() {
  const value = useContext(BoardContext)
  if (value === null) throw new Error('useBoard() must be used inside <BoardProvider>')
  return value
}

const TONE_SET = new Set(TONES)

/**
 * Resolve any tone-ish value to a canonical tone: aliases (`ok`, `warn`, …), `@accent`/`accent`
 * (→ the board accent) and unknown values (→ `neutral`).
 * @param {unknown} tone
 * @param {string} [accent]  the board accent tone
 * @returns {string}
 */
export function resolveTone(tone, accent = 'brand') {
  const base = TONE_SET.has(accent) ? accent : 'brand'
  if (typeof tone !== 'string' || tone === '') return 'neutral'
  if (tone === '@accent' || tone === 'accent') return base
  if (TONE_SET.has(tone)) return tone
  const alias = TONE_ALIASES[tone]
  if (typeof alias === 'string') return alias === '@accent' ? base : alias
  return 'neutral'
}

// ---------------------------------------------------------------------------------------------
// Selection helpers shared by every selectable element (card, list item, chip, table row, …).
// ---------------------------------------------------------------------------------------------

/** Elements that handle their own clicks: a selectable ancestor must not also react to them. */
const INTERACTIVE =
  'a[href],button,input,select,textarea,summary,label,[role="button"],[role="link"],[role="tab"],' +
  '[role="checkbox"],[role="switch"],[role="slider"],[role="menuitem"],[contenteditable="true"],' +
  '[contenteditable=""],[data-dbd-stop]'

/** Is `target` (or an ancestor below `boundary`) an interactive element of its own? */
export function insideInteractive(target, boundary) {
  for (let node = target; node && node !== boundary; node = node.parentElement) {
    if (node.nodeType === 1 && typeof node.matches === 'function' && node.matches(INTERACTIVE)) {
      return true
    }
  }
  return false
}

/** Did the user just drag-select text inside `el`? (Then the click must not toggle selection.) */
function hasTextSelection(el) {
  try {
    const selection = el.ownerDocument?.defaultView?.getSelection?.()
    if (!selection || selection.isCollapsed || String(selection).length === 0) return false
    return el.contains(selection.anchorNode)
  } catch {
    return false
  }
}

/**
 * Mark a native event as handled by the innermost selectable. Returns false when an inner
 * selectable already claimed it, so nested cards never also select their parents. (Marking
 * instead of `stopPropagation()` keeps host-level click listeners, e.g. popover dismissal, working.)
 */
export function claimEvent(event) {
  const native = event?.nativeEvent ?? event
  if (!native || typeof native !== 'object') return true
  if (native.__dbdClaimed) return false
  native.__dbdClaimed = true
  return true
}

const NO_PROPS = Object.freeze({})

/**
 * Selection wiring for one selectable element. Spread `props` on the element that carries
 * `data-dbd-id`: it adds the role, tabIndex, aria state and the click/keyboard handlers
 * (Enter / Space toggle; clicks on nested interactive elements are ignored; the innermost
 * selectable wins).
 *
 * An item is selectable only when the board's detail index (`selectables`) knows its id, i.e.
 * it really carries a non-empty `detail`; so a selected item always has something to show.
 *
 * @param {string | undefined} id  the item id (same id the detail index knows)
 * @param {boolean} [enabled]      false → not selectable (props is empty)
 * @param {'button' | 'row'} [mode] `button`: role=button + aria-pressed; `row`: keeps the
 *                                  element's own role (e.g. <tr>) and sets aria-selected
 * @returns {{ selectable: boolean, selected: boolean, props: Record<string, any> }}
 */
export function useSelectable(id, enabled = true, mode = 'button') {
  const { isSelected, toggleSelect, selectables } = useBoard()
  const selectable = Boolean(enabled) && typeof id === 'string' && id !== '' && selectables.has(id)
  const selected = selectable && isSelected(id)

  const onClick = useCallback(
    (event) => {
      if (!selectable) return
      const el = event.currentTarget
      if (insideInteractive(event.target, el) || hasTextSelection(el)) return
      if (!claimEvent(event)) return
      toggleSelect(id)
    },
    [selectable, id, toggleSelect],
  )

  const onKeyDown = useCallback(
    (event) => {
      if (!selectable || event.target !== event.currentTarget) return
      if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return
      if (event.altKey || event.ctrlKey || event.metaKey) return
      event.preventDefault()
      if (!claimEvent(event)) return
      toggleSelect(id)
    },
    [selectable, id, toggleSelect],
  )

  if (!selectable) return { selectable: false, selected: false, props: NO_PROPS }
  const props =
    mode === 'row'
      ? { tabIndex: 0, 'aria-selected': selected, onClick, onKeyDown }
      : { role: 'button', tabIndex: 0, 'aria-pressed': selected, onClick, onKeyDown }
  props['data-selectable'] = 'true'
  props['data-selected'] = selected ? 'true' : 'false'
  return { selectable, selected, props }
}
