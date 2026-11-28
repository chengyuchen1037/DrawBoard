// A handful of jest-dom style matchers (jest-dom itself is not a dependency of this repo).
// Importing this module registers them with vitest's `expect`.
import { expect } from 'vitest'

const isElement = (value) => value !== null && typeof value === 'object' && value.nodeType === 1

function result(pass, message) {
  return { pass, message: () => message }
}

function describeElement(el) {
  if (!isElement(el)) return String(el)
  const id = el.id ? `#${el.id}` : ''
  const cls =
    typeof el.className === 'string' && el.className ? `.${el.className.split(/\s+/)[0]}` : ''
  return `<${el.tagName.toLowerCase()}${id}${cls}>`
}

/** Text of the elements referenced by `aria-describedby` (what assistive tech would read). */
export function accessibleDescription(el) {
  const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean)
  return ids
    .map((id) => el.ownerDocument.getElementById(id)?.textContent ?? '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

expect.extend({
  toBeInTheDocument(received) {
    const pass = isElement(received) && received.ownerDocument.contains(received)
    return result(
      pass,
      `expected ${describeElement(received)} ${pass ? 'not ' : ''}to be in the document`,
    )
  },
  toHaveAttribute(received, name, value) {
    const has = isElement(received) && received.hasAttribute(name)
    const actual = has ? received.getAttribute(name) : null
    const pass = has && (value === undefined || actual === String(value))
    return result(
      pass,
      `expected ${describeElement(received)} ${pass ? 'not ' : ''}to have attribute ${name}` +
        (value === undefined ? '' : `="${value}"`) +
        ` (got ${has ? `"${actual}"` : 'none'})`,
    )
  },
  toHaveTextContent(received, expected) {
    const text = (received?.textContent ?? '').replace(/\s+/g, ' ').trim()
    const pass = expected instanceof RegExp ? expected.test(text) : text.includes(String(expected))
    return result(pass, `expected text "${text}" ${pass ? 'not ' : ''}to contain ${expected}`)
  },
  toBeChecked(received) {
    const pass = received?.checked === true || received?.getAttribute?.('aria-checked') === 'true'
    return result(pass, `expected ${describeElement(received)} ${pass ? 'not ' : ''}to be checked`)
  },
  toBeDisabled(received) {
    const pass = received?.disabled === true
    return result(pass, `expected ${describeElement(received)} ${pass ? 'not ' : ''}to be disabled`)
  },
  toBeEnabled(received) {
    const pass = isElement(received) && received.disabled !== true
    return result(pass, `expected ${describeElement(received)} ${pass ? 'not ' : ''}to be enabled`)
  },
  toHaveFocus(received) {
    const pass = isElement(received) && received.ownerDocument.activeElement === received
    return result(pass, `expected ${describeElement(received)} ${pass ? 'not ' : ''}to have focus`)
  },
  toHaveAccessibleDescription(received, expected) {
    const actual = isElement(received) ? accessibleDescription(received) : ''
    const pass = expected instanceof RegExp ? expected.test(actual) : actual === String(expected)
    return result(
      pass,
      `expected description "${actual}" ${pass ? 'not ' : ''}to equal ${expected}`,
    )
  },
})
