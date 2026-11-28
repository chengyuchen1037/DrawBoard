// Built-in icons: 28 original line glyphs on a 24×24 grid (stroke = currentColor, no fill), so
// they take the colour of the surrounding text/tone. `icon` strings that are not a built-in
// name render as text (emoji, ≤ 4 chars by validation); unknown *names* render nothing.
import { ICON_NAMES } from '../../shared/limits.js'

/**
 * Path data per icon (one `d` string each, 24×24 viewBox). Exported so the diagram renderer can
 * embed the same glyphs inside its own <svg>: `<path d={ICON_PATHS[name]} />` with
 * stroke="currentColor" fill="none" stroke-width≈1.75 and round caps/joins.
 * @type {Record<string, string>}
 */
export const ICON_PATHS = {
  server:
    'M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 9V6A1.5 1.5 0 0 1 5 4.5z' +
    'M5 13.5h14a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18v-3A1.5 1.5 0 0 1 5 13.5z' +
    'M7 7.5h.01M7 16.5h.01',
  db:
    'M4.5 6c0-1.66 3.36-3 7.5-3s7.5 1.34 7.5 3-3.36 3-7.5 3-7.5-1.34-7.5-3z' +
    'M4.5 6v12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6' +
    'M4.5 12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3',
  cloud: 'M7.5 18.5a4 4 0 0 1-.55-7.96 5.5 5.5 0 0 1 10.6-1.2A4.6 4.6 0 0 1 17 18.5H7.5z',
  user: 'M12 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM4.5 20c0-3.9 3.4-6.5 7.5-6.5s7.5 2.6 7.5 6.5',
  users:
    'M9.5 5.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3.5 19.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5' +
    'M15.5 5.7a3 3 0 0 1 0 5.6M17 14.3c2.2.5 3.7 2.3 3.7 5.2',
  gear:
    'M10.63 5.24L10.93 2.76L13.07 2.76L13.37 5.24A6.9 6.9 0 0 1 15.81 6.25L17.78 4.71L19.29 6.22L17.75 8.19A6.9 6.9 0 0 1 18.76 10.63L21.24 10.93L21.24 13.07L18.76 13.37A6.9 6.9 0 0 1 17.75 15.81L19.29 17.78L17.78 19.29L15.81 17.75A6.9 6.9 0 0 1 13.37 18.76L13.07 21.24L10.93 21.24L10.63 18.76A6.9 6.9 0 0 1 8.19 17.75L6.22 19.29L4.71 17.78L6.25 15.81A6.9 6.9 0 0 1 5.24 13.37L2.76 13.07L2.76 10.93L5.24 10.63A6.9 6.9 0 0 1 6.25 8.19L4.71 6.22L6.22 4.71L8.19 6.25A6.9 6.9 0 0 1 10.63 5.24z' +
    'M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z',
  bolt: 'M13 3L5.5 13.5h6L10.5 21 18.5 10.5h-6L13 3z',
  lock:
    'M6 10.5h12a1.5 1.5 0 0 1 1.5 1.5v6.5A1.5 1.5 0 0 1 18 20H6a1.5 1.5 0 0 1-1.5-1.5V12A1.5 1.5 0 0 1 6 10.5z' +
    'M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2',
  key: 'M7.5 13a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM10 14L20.5 3.5M17 7l2.5 2.5M14.5 9.5l2 2',
  box: 'M12 3l8 4.2v9.6L12 21l-8-4.2V7.2L12 3zM4 7.2l8 4.3 8-4.3M12 11.5V21',
  cpu:
    'M7.5 6.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z' +
    'M10 10h4v4h-4zM10 3.5v3M14 3.5v3M10 17.5v3M14 17.5v3M3.5 10h3M3.5 14h3M17.5 10h3M17.5 14h3',
  gpu:
    'M4.5 6.5h15a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z' +
    'M9 9a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM14.5 10h3M14.5 13h3M6.5 16.5v3M10 16.5v3M13.5 16.5v3',
  globe:
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18' +
    'M12 3c2.6 2.5 3.9 5.5 3.9 9s-1.3 6.5-3.9 9c-2.6-2.5-3.9-5.5-3.9-9S9.4 5.5 12 3z',
  file:
    'M7 3.5h6.5L19 9v10.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z' +
    'M13.5 3.5V9H19M9 13h6M9 16.5h6',
  folder:
    'M3.5 6.5a1 1 0 0 1 1-1H10l2 2.5h7.5a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V6.5z',
  terminal:
    'M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5z' +
    'M7.5 10l3 2.5-3 2.5M12.5 15.5h4',
  chart: 'M4.5 3.5v16a1 1 0 0 0 1 1h15M8.5 16v-5M12.5 16V7.5M16.5 16v-7',
  check: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.3l2.8 2.8 5.5-5.9',
  alert: 'M12 3.8L21 19.5H3L12 3.8zM12 10v4.2M12 17h.01',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5.5M12 7.8h.01',
  arrow: 'M4.5 12h15M13.5 6l6 6-6 6',
  queue:
    'M5.5 4.5h9a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1z' +
    'M5.5 10h9a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1z' +
    'M5.5 15.5h9a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1z' +
    'M18.5 9.5l2.5 2.5-2.5 2.5',
  api:
    'M8.5 4C6.5 4 6 5 6 6.5V9c0 1.5-1 2.5-2.5 3C5 12.5 6 13.5 6 15v2.5C6 19 6.5 20 8.5 20' +
    'M15.5 4c2 0 2.5 1 2.5 2.5V9c0 1.5 1 2.5 2.5 3-1.5.5-2.5 1.5-2.5 3v2.5c0 1.5-.5 2.5-2.5 2.5M12 12h.01',
  shield: 'M12 3.2l7 2.8v5.4c0 4.3-2.9 8-7 9.4-4.1-1.4-7-5.1-7-9.4V6l7-2.8zM9 12l2.2 2.2L15.2 10',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V12l3 2',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.3 15.3l5.2 5.2',
  code: 'M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5M13.5 5.5l-3 13',
  mail:
    'M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17V7A1.5 1.5 0 0 1 5 5.5z' +
    'M4 7.5l8 6 8-6',
}

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key)

/** Plain identifiers (letters/digits/_-.:) are *names*; anything else is shown as text. */
const NAME_LIKE = /^[A-Za-z0-9_.:-]+$/

/** Is `name` one of the built-in icon names? */
export function isIconName(name) {
  return typeof name === 'string' && hasOwn(ICON_PATHS, name)
}

/** Names the SPEC promises (kept in sync with limits.js ICON_NAMES by a test). */
export const BUILT_IN_ICONS = ICON_NAMES

/**
 * A built-in line icon, or an emoji/short text passed through as text. Unknown names → nothing.
 * Always decorative (`aria-hidden`): callers label the control that contains it.
 * @param {{ name?: string, size?: number, className?: string, strokeWidth?: number }} props
 */
export function Icon({ name, size = 16, className, strokeWidth = 1.75 }) {
  if (typeof name !== 'string' || name === '') return null
  const cls = className ? `dbd-icon ${className}` : 'dbd-icon'
  if (isIconName(name)) {
    return (
      <svg
        className={cls}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        data-icon={name}
      >
        <path d={ICON_PATHS[name]} />
      </svg>
    )
  }
  if (NAME_LIKE.test(name)) return null
  const glyph = Array.from(name).slice(0, 8).join('')
  return (
    <span
      className={`${cls} dbd-icon-text`}
      aria-hidden="true"
      style={{ fontSize: `${Math.round(size * 0.92)}px`, width: `${size}px`, height: `${size}px` }}
    >
      {glyph}
    </span>
  )
}

export default Icon
