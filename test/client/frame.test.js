// @vitest-environment jsdom
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import {
  FALLBACK_THEME,
  FRAME_CSP,
  bridgeSource,
  buildFrameDocument,
  normalizeThemeVars,
  readThemeVars,
  sanitizeCssValue,
  themeMessage,
  validateFrameMessage,
} from '../../src/client/board/frame.js'

const parse = (html) => new DOMParser().parseFromString(html, 'text/html')
const build = (html, extra = {}) => buildFrameDocument({ html, scheme: 'light', ...extra })

describe('buildFrameDocument', () => {
  it('puts the CSP first, then charset, viewport, base style and the bridge', () => {
    const doc = parse(build('<div id="m">hello</div>'))
    const head = [...doc.head.children]
    expect(head[0].getAttribute('http-equiv')).toBe('Content-Security-Policy')
    expect(head[0].getAttribute('content')).toBe(FRAME_CSP)
    expect(head[1].getAttribute('charset')).toBe('utf-8')
    expect(head[2].getAttribute('name')).toBe('viewport')
    expect(head[3].id).toBe('drawboard-base')
    expect(head[4].id).toBe('drawboard-bridge')
    expect(doc.getElementById('m').textContent).toBe('hello')
    expect(doc.documentElement.getAttribute('data-scheme')).toBe('light')
  })

  it('has a CSP that blocks fetch, subresources, forms, subframes and plugins', () => {
    for (const directive of [
      "default-src 'none'",
      "connect-src 'none'",
      "form-action 'none'",
      "base-uri 'none'",
      "frame-src 'none'",
      "object-src 'none'",
      'img-src data: blob:',
      'font-src data:',
    ]) {
      expect(FRAME_CSP).toContain(directive)
    }
    expect(FRAME_CSP).not.toMatch(/https?:|\*|'unsafe-eval'/)
  })

  it('handles full documents and keeps the model head/body content', () => {
    const html =
      '<!doctype html><html lang="fr"><head><title>T</title><style>.x{color:red}</style></head><body class="c"><p>body</p><script>window.ok=1</script></body></html>'
    const doc = parse(build(html))
    expect(doc.documentElement.getAttribute('lang')).toBe('fr')
    expect(doc.title).toBe('T')
    expect(doc.querySelectorAll('style').length).toBe(2)
    expect(doc.body.className).toBe('c')
    expect(doc.querySelector('body > script').textContent).toBe('window.ok=1')
    // ours come first
    expect(doc.head.firstElementChild.getAttribute('http-equiv')).toBe('Content-Security-Policy')
  })

  it('strips meta http-equiv, base, link, frames and plugins from model markup', () => {
    const html = [
      '<meta http-equiv="refresh" content="0;url=https://evil.example">',
      '<meta http-equiv="Content-Security-Policy" content="default-src *">',
      '<base href="https://evil.example/">',
      '<link rel="stylesheet" href="https://evil.example/x.css">',
      '<iframe src="https://evil.example"></iframe><frame src="x"><object data="x"></object><embed src="x"><applet code="x"></applet>',
      '<p id="keep">kept</p>',
    ].join('')
    const out = build(html)
    const doc = parse(out)
    expect(doc.querySelectorAll('meta[http-equiv]').length).toBe(1)
    expect(doc.querySelector('meta[http-equiv]').getAttribute('content')).toBe(FRAME_CSP)
    for (const selector of ['base', 'link', 'iframe', 'frame', 'object', 'embed', 'applet']) {
      expect(doc.querySelector(selector)).toBeNull()
    }
    expect(doc.getElementById('keep')).not.toBeNull()
    expect(out).not.toContain('evil.example')
  })

  it('cannot be tricked into dropping the CSP or bridge', () => {
    const attacks = [
      '</script><script>window.pwn=1</script>',
      '</style></head><body><script>1</script>',
      '<!--  --></head><script id="drawboard-bridge">stolen</script>',
      '<html><head></head><body></body></html></body></html><meta http-equiv="Content-Security-Policy" content="">',
    ]
    for (const html of attacks) {
      const doc = parse(build(html))
      expect(doc.head.firstElementChild.getAttribute('http-equiv')).toBe('Content-Security-Policy')
      expect(doc.head.children[4].id).toBe('drawboard-bridge')
      expect(doc.head.children[4].textContent).toContain("'use strict'")
      expect(doc.querySelectorAll('meta[http-equiv]').length).toBe(1)
    }
  })

  it('bakes sanitized theme variables and the colour scheme', () => {
    const out = build('', {
      scheme: 'dark',
      vars: {
        bg: '#101010',
        fg: 'red;}</style><script>alert(1)</script>',
        accent: 'url(https://x)',
        fg2: 'rgb(1, 2, 3)',
      },
    })
    const css = parse(out).getElementById('drawboard-base').textContent
    expect(css).toContain('--db-bg:#101010')
    expect(css).toContain('--db-fg2:rgb(1, 2, 3)')
    expect(css).toContain(`--db-fg:${FALLBACK_THEME.dark.fg}`) // rejected → fallback
    expect(css).toContain(`--db-accent:${FALLBACK_THEME.dark.accent}`)
    expect(css).toContain('color-scheme:dark')
    expect(out).not.toContain('alert(1)')
  })

  it('tolerates empty and oversized input', () => {
    expect(() => build('')).not.toThrow()
    expect(() => build(undefined)).not.toThrow()
    const doc = parse(build('<p>x</p>'.repeat(20_000)))
    expect(doc.body.children.length).toBeLessThanOrEqual(7_500) // clipped to 60 000 characters
  })
})

describe('theme helpers', () => {
  it('sanitizeCssValue accepts colours and font stacks only', () => {
    expect(sanitizeCssValue('#fff')).toBe('#fff')
    expect(sanitizeCssValue('rgb(1, 2, 3)')).toBe('rgb(1, 2, 3)')
    expect(sanitizeCssValue('color-mix(in srgb, #fff 10%, black)')).toBe(
      'color-mix(in srgb, #fff 10%, black)',
    )
    expect(sanitizeCssValue('system-ui, "Segoe UI", sans-serif')).toBe(
      'system-ui, "Segoe UI", sans-serif',
    )
    for (const bad of [
      'a;b',
      'a{b}',
      '</style>',
      'url(x)',
      'a\\b',
      'a/*b*/',
      '@import x',
      'expression(1)',
      '',
      '  ',
      5,
      null,
      'x'.repeat(500),
    ]) {
      expect(sanitizeCssValue(bad)).toBe('')
    }
  })

  it('normalizeThemeVars falls back per key', () => {
    const out = normalizeThemeVars({ bg: 'nonsense;', fg: '#222' }, 'light')
    expect(out.bg).toBe(FALLBACK_THEME.light.bg)
    expect(out.fg).toBe('#222')
    expect(out.font).toBeTruthy()
    expect(normalizeThemeVars(null, 'dark').bg).toBe(FALLBACK_THEME.dark.bg)
  })

  it('readThemeVars reads host tokens from computed style and survives missing elements', () => {
    const el = document.createElement('div')
    el.style.setProperty('--dsw-alias-bg-layer-1', '#abcdef')
    el.style.setProperty('--dsw-alias-brand-primary', '#123456')
    document.body.appendChild(el)
    const vars = readThemeVars(el, 'light')
    expect(vars.bg).toBe('#abcdef')
    expect(vars.accent).toBe('#123456')
    expect(vars.fg).toBe(FALLBACK_THEME.light.fg)
    el.remove()
    expect(readThemeVars(null, 'dark').bg).toBe(FALLBACK_THEME.dark.bg)
  })

  it('themeMessage is a protocol-1 message with sanitized vars', () => {
    const message = themeMessage('theme', 'dark', { bg: '#000' })
    expect(message).toMatchObject({ drawboard: 1, type: 'theme', scheme: 'dark' })
    expect(message.vars.bg).toBe('#000')
  })
})

describe('validateFrameMessage', () => {
  it.each([
    [{ drawboard: 1, type: 'ready' }, { type: 'ready' }],
    [
      { drawboard: 1, type: 'resize', height: 120.4 },
      { type: 'resize', height: 120, explicit: false },
    ],
    [
      { drawboard: 1, type: 'resize', height: 300, explicit: true },
      { type: 'resize', height: 300, explicit: true },
    ],
    [
      { drawboard: 1, type: 'send', text: '  hi  ' },
      { type: 'send', text: 'hi' },
    ],
    [
      { drawboard: 1, type: 'draft', text: 'x'.repeat(5000) },
      { type: 'draft', text: 'x'.repeat(2000) },
    ],
    [
      { drawboard: 1, type: 'open', url: 'https://example.com/a' },
      { type: 'open', url: 'https://example.com/a' },
    ],
    [
      { drawboard: 1, type: 'open', url: 'mailto:a@b.co' },
      { type: 'open', url: 'mailto:a@b.co' },
    ],
  ])('accepts %j', (input, expected) => {
    expect(validateFrameMessage(input)).toEqual(expected)
  })

  it.each([
    null,
    undefined,
    'send',
    42,
    [],
    {},
    { type: 'send', text: 'x' },
    { drawboard: 2, type: 'send', text: 'x' },
    { drawboard: 1, type: 'send' },
    { drawboard: 1, type: 'send', text: '   ' },
    { drawboard: 1, type: 'send', text: 5 },
    { drawboard: 1, type: 'resize', height: -1 },
    { drawboard: 1, type: 'resize', height: 'tall' },
    { drawboard: 1, type: 'resize', height: 1e9 },
    { drawboard: 1, type: 'resize', height: Number.NaN },
    { drawboard: 1, type: 'open', url: 'javascript:alert(1)' },
    { drawboard: 1, type: 'open', url: 'https://a b' },
    { drawboard: 1, type: 'open', url: 'x'.repeat(3000) },
    { drawboard: 1, type: 'unknown' },
    { drawboard: 1, type: { toString: () => 'send' }, text: 'x' },
  ])('rejects %j', (input) => {
    expect(validateFrameMessage(input)).toBeNull()
  })

  it('never throws on hostile objects', () => {
    const hostile = new Proxy(
      {},
      {
        get: () => {
          throw new Error('boom')
        },
      },
    )
    expect(validateFrameMessage(hostile)).toBeNull()
  })
})

describe('the bridge inside a real document', () => {
  function boot(html = '<p>hi</p>') {
    const dom = new JSDOM(build(html), { runScripts: 'dangerously', pretendToBeVisual: true })
    const received = []
    dom.window.addEventListener('message', (event) => {
      if (event.data && event.data.drawboard === 1) received.push(event.data)
    })
    return { dom, window: dom.window, received }
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 10))

  it('announces itself and exposes a frozen, non-overwritable window.drawboard', async () => {
    const { window, received } = boot()
    await tick()
    expect(received.some((m) => m.type === 'ready')).toBe(true)
    const api = window.drawboard
    expect(Object.isFrozen(api)).toBe(true)
    expect(Object.keys(api).sort()).toEqual(['draft', 'onTheme', 'open', 'resize', 'send', 'theme'])
    expect(() => {
      'use strict'
      window.drawboard = {}
    }).toThrow()
    expect(window.drawboard).toBe(api)
  })

  it('send/draft/open/resize post validated, size-capped messages', async () => {
    const { window, received } = boot()
    await tick()
    received.length = 0
    expect(window.drawboard.send('  Deploy now ')).toBe(true)
    expect(window.drawboard.send('   ')).toBe(false)
    expect(window.drawboard.send(null)).toBe(false)
    expect(window.drawboard.draft('x'.repeat(5000))).toBe(true)
    expect(window.drawboard.open('javascript:alert(1)')).toBe(false)
    expect(window.drawboard.open('https://example.com')).toBe(true)
    expect(window.drawboard.resize(321)).toBe(true)
    expect(window.drawboard.resize(-5)).toBe(false)
    await tick()
    // Keep CI compatible with Node 20 (Object.groupBy is newer).
    const byType = received.reduce((groups, message) => {
      ;(groups[message.type] ??= []).push(message)
      return groups
    }, {})
    expect(byType.send).toEqual([{ drawboard: 1, type: 'send', text: 'Deploy now' }])
    expect(byType.draft[0].text.length).toBe(2000)
    expect(byType.open).toEqual([{ drawboard: 1, type: 'open', url: 'https://example.com' }])
    expect(byType.resize).toEqual([{ drawboard: 1, type: 'resize', height: 321, explicit: true }])
    for (const message of received) expect(validateFrameMessage(message)).not.toBeNull()
  })

  it('applies theme messages from its parent only', async () => {
    const { window } = boot()
    await tick()
    const seen = []
    window.drawboard.onTheme((theme) => seen.push(theme.scheme))
    const vars = { bg: '#111111', accent: '#ff0000' }
    window.dispatchEvent(
      new window.MessageEvent('message', {
        data: { drawboard: 1, type: 'theme', scheme: 'dark', vars },
        source: window.parent,
      }),
    )
    expect(seen).toEqual(['dark'])
    expect(window.drawboard.theme.scheme).toBe('dark')
    expect(window.document.documentElement.style.getPropertyValue('--db-bg')).toBe('#111111')
    expect(window.document.documentElement.getAttribute('data-scheme')).toBe('dark')
    // malformed / wrong protocol / wrong source are ignored
    window.dispatchEvent(
      new window.MessageEvent('message', {
        data: { drawboard: 1, type: 'theme', scheme: 'light', vars: null },
        source: window.parent,
      }),
    )
    window.dispatchEvent(
      new window.MessageEvent('message', {
        data: { drawboard: 2, type: 'theme', scheme: 'light', vars },
        source: window.parent,
      }),
    )
    window.dispatchEvent(
      new window.MessageEvent('message', {
        data: { drawboard: 1, type: 'theme', scheme: 'light', vars },
        source: null,
      }),
    )
    expect(seen).toEqual(['dark'])
  })

  it('intercepts link clicks and asks the host instead of navigating', async () => {
    const { window, received } = boot(
      '<a id="ext" href="https://example.com/x">x</a><a id="hash" href="#top">h</a>',
    )
    await tick()
    received.length = 0
    const external = new window.MouseEvent('click', { bubbles: true, cancelable: true })
    window.document.getElementById('ext').dispatchEvent(external)
    expect(external.defaultPrevented).toBe(true)
    const local = new window.MouseEvent('click', { bubbles: true, cancelable: true })
    window.document.getElementById('hash').dispatchEvent(local)
    expect(local.defaultPrevented).toBe(false)
    await tick()
    expect(received.filter((m) => m.type === 'open')).toEqual([
      { drawboard: 1, type: 'open', url: 'https://example.com/x' },
    ])
  })

  it('exposes the initial theme to scripts that run later', async () => {
    const { window } = boot(
      '<script>window.__seen = window.drawboard.theme.scheme + ":" + typeof window.drawboard.theme.vars.bg</script>',
    )
    await tick()
    expect(window.__seen).toBe('light:string')
  })

  it('bridge source is valid ES5-style script text', () => {
    expect(
      () => new Function(bridgeSource({ scheme: 'light', vars: { bg: '#fff' } })),
    ).not.toThrow()
    // JSON in the boot object cannot close the script element
    expect(bridgeSource({ scheme: '</script>', vars: {} })).not.toContain('</script>')
  })
})
