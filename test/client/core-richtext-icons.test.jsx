// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { RichText } from '../../src/client/board/rich-text.jsx'
import { ICON_PATHS, Icon, isIconName } from '../../src/client/board/icons.jsx'
import { ICON_NAMES } from '../../src/shared/limits.js'

const html = (text, props) => render(<RichText text={text} {...props} />).container

describe('RichText', () => {
  it('renders inline marks as elements', () => {
    const c = html('**bold** *it* _it2_ ~~gone~~ `code`', {})
    expect(c.querySelector('strong').textContent).toBe('bold')
    expect([...c.querySelectorAll('em')].map((n) => n.textContent)).toEqual(['it', 'it2'])
    expect(c.querySelector('s').textContent).toBe('gone')
    expect(c.querySelector('code.dbd-rt-code').textContent).toBe('code')
  })

  it('renders paragraphs, line breaks, headings, lists, quotes, code fences and rules', () => {
    const c = html(
      '# Title\n\nfirst\nsecond\n\n- a\n- b\n\n1. x\n2. y\n\n> quoted\n\n```js\nlet a = 1\n```\n\n---',
    )
    const heading = c.querySelector('[role="heading"]')
    expect(heading.textContent).toBe('Title')
    expect(heading.getAttribute('data-level')).toBe('1')
    expect(heading.getAttribute('aria-level')).toBe('4')
    expect(c.querySelector('p br')).toBeTruthy()
    expect([...c.querySelectorAll('ul li')].map((n) => n.textContent)).toEqual(['a', 'b'])
    expect([...c.querySelectorAll('ol li')].map((n) => n.textContent)).toEqual(['x', 'y'])
    expect(c.querySelector('blockquote').textContent).toContain('quoted')
    expect(c.querySelector('pre code').textContent).toBe('let a = 1')
    expect(c.querySelector('pre').getAttribute('data-lang')).toBe('js')
    expect(c.querySelector('hr')).toBeTruthy()
  })

  it('opens safe links in a new tab with rel="noopener noreferrer"', () => {
    const c = html('[docs](https://example.com/a?b=1) and [mail](mailto:a@b.co)')
    const [docs, mail] = c.querySelectorAll('a')
    expect(docs.getAttribute('href')).toBe('https://example.com/a?b=1')
    expect(docs.getAttribute('target')).toBe('_blank')
    expect(docs.getAttribute('rel')).toBe('noopener noreferrer')
    expect(mail.getAttribute('href')).toBe('mailto:a@b.co')
  })

  it('never produces unsafe links or injected markup', () => {
    const c = html(
      '[x](javascript:alert(1)) [y](data:text/html,<b>) <img src=x onerror=alert(1)> <script>boom()</script> <a href="javascript:1">z</a>',
    )
    expect(c.querySelector('a')).toBeNull()
    expect(c.querySelector('img')).toBeNull()
    expect(c.querySelector('script')).toBeNull()
    expect(c.textContent).toContain('<img src=x onerror=alert(1)>')
    expect(c.innerHTML).not.toMatch(/<img|<script/i)
  })

  it('inline mode renders marks only (no paragraphs or lists)', () => {
    const c = html('**bold**\n\n- item', { inline: true })
    expect(c.querySelector('span.dbd-rt-inline')).toBeTruthy()
    expect(c.querySelector('p')).toBeNull()
    expect(c.querySelector('ul')).toBeNull()
    expect(c.querySelector('strong').textContent).toBe('bold')
  })

  it('renders nothing for empty / nullish text and copes with odd input', () => {
    expect(html('').innerHTML).toBe('')
    expect(html(undefined).innerHTML).toBe('')
    expect(html(null).innerHTML).toBe('')
    expect(html(42).textContent).toBe('42')
    expect(html('x'.repeat(50_000)).textContent.length).toBeGreaterThan(1000)
    expect(html('**unclosed [link](').textContent).toContain('unclosed')
  })

  it('applies a custom class name', () => {
    expect(html('x', { className: 'extra' }).querySelector('.dbd-rt.extra')).toBeTruthy()
  })
})

describe('icons', () => {
  it('provides a path for exactly the 28 built-in names', () => {
    expect(ICON_NAMES.length).toBe(28)
    expect(Object.keys(ICON_PATHS).sort()).toEqual([...ICON_NAMES].sort())
    for (const name of ICON_NAMES) expect(isIconName(name)).toBe(true)
    expect(isIconName('nope')).toBe(false)
    expect(isIconName('constructor')).toBe(false)
  })

  it('every path is well-formed SVG path data on the 24×24 grid', () => {
    for (const [name, d] of Object.entries(ICON_PATHS)) {
      expect(d, name).toMatch(/^M[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s-]+$/)
      const numbers = d.match(/-?\d*\.?\d+/g).map(Number)
      expect(numbers.every(Number.isFinite), name).toBe(true)
      expect(Math.max(...numbers.filter((n) => n >= 0)) <= 24, name).toBe(true)
    }
  })

  it('renders a decorative stroke svg for a named icon', () => {
    const { container } = render(<Icon name="server" size={20} className="x" />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24')
    expect(svg.getAttribute('stroke')).toBe('currentColor')
    expect(svg.getAttribute('fill')).toBe('none')
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.getAttribute('width')).toBe('20')
    expect(svg.getAttribute('data-icon')).toBe('server')
    expect(svg.getAttribute('class')).toBe('dbd-icon x')
    expect(svg.querySelector('path').getAttribute('d')).toBe(ICON_PATHS.server)
  })

  it('passes emoji through as text and renders nothing for unknown names', () => {
    const emoji = render(<Icon name="🚀" />).container
    expect(emoji.querySelector('.dbd-icon-text').textContent).toBe('🚀')
    expect(emoji.querySelector('svg')).toBeNull()
    expect(render(<Icon name="⚙️" />).container.textContent).toBe('⚙️')
    expect(render(<Icon name="not-an-icon" />).container.innerHTML).toBe('')
    expect(render(<Icon name="" />).container.innerHTML).toBe('')
    expect(render(<Icon />).container.innerHTML).toBe('')
    expect(render(<Icon name={42} />).container.innerHTML).toBe('')
  })
})
