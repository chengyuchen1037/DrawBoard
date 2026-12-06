// Tiny inline SVG glyphs for the tool row (the board's own icons live in ../board/icons.jsx).

const svgProps = {
  viewBox: '0 0 16 16',
  width: 14,
  height: 14,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.3,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: 'false',
}

/** A framed board with three connected nodes. */
export function BoardGlyph() {
  return (
    <svg {...svgProps}>
      <rect x="1.8" y="2.4" width="12.4" height="11.2" rx="2.2" />
      <path d="M1.8 5.6h12.4" />
      <circle cx="5" cy="9.4" r="1.1" />
      <circle cx="11" cy="8.2" r="1.1" />
      <circle cx="9.2" cy="11.6" r="0.9" />
      <path d="M6.1 9.2l3.8-.8M10.4 9.2l-.8 1.6" />
    </svg>
  )
}

export function Chevron() {
  return (
    <svg {...svgProps} width={12} height={12} strokeWidth={1.6}>
      <path d="M4.5 6.2 8 9.7l3.5-3.5" />
    </svg>
  )
}

export function CopyGlyph() {
  return (
    <svg {...svgProps} width={13} height={13}>
      <rect x="5.4" y="5.4" width="8" height="8" rx="1.6" />
      <path d="M10.6 5.4V4.2a1.4 1.4 0 0 0-1.4-1.4H4.2a1.4 1.4 0 0 0-1.4 1.4v5a1.4 1.4 0 0 0 1.4 1.4h1.2" />
    </svg>
  )
}

export function CheckGlyph() {
  return (
    <svg {...svgProps} width={13} height={13} strokeWidth={1.7}>
      <path d="M3.2 8.6 6.4 11.6 12.8 4.6" />
    </svg>
  )
}
