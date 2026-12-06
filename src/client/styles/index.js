// Concatenates every stylesheet owned by the renderer into one string and
// exposes helpers to install it once as <style data-plugin="dsh-drawboard">.
import base from './base.js'
import extras from './extras.js'
import html from '../board/blocks/html-styles.js'
import chat from '../chat/styles.js'

/** The complete stylesheet: board chrome, extras, the html block, then the chat integration. */
export const STYLES = `${base}\n${extras}\n${html}\n${chat}`

export const STYLE_TAG_ATTRIBUTE = 'data-plugin'
export const STYLE_TAG_VALUE = 'dsh-drawboard'

/**
 * Install the stylesheet once; returns a disposer that removes it.
 * Safe to call more than once (re-uses the existing tag, refcounted).
 * @param {Document} [doc]
 * @returns {() => void}
 */
export function installStyles(doc = globalThis.document) {
  if (!doc || !doc.head) return () => {}
  let tag = doc.head.querySelector(`style[${STYLE_TAG_ATTRIBUTE}="${STYLE_TAG_VALUE}"]`)
  if (!tag) {
    tag = doc.createElement('style')
    tag.setAttribute(STYLE_TAG_ATTRIBUTE, STYLE_TAG_VALUE)
    tag.textContent = STYLES
    doc.head.appendChild(tag)
  } else if (tag.textContent !== STYLES) {
    tag.textContent = STYLES
  }
  tag.__dbdRefs = (tag.__dbdRefs ?? 0) + 1
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    tag.__dbdRefs -= 1
    if (tag.__dbdRefs <= 0) tag.remove()
  }
}

export default STYLES
