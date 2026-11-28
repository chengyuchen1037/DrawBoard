// Pure helpers for the sandboxed `html` block: the frame document (CSP + base theme + bridge +
// the model's markup), theme variable collection, and strict validation of messages coming
// from the frame. No React here; everything is unit-testable in jsdom.
//
// Threat model (see SECURITY.md): the frame content is *untrusted code*. It runs in
// `<iframe sandbox="allow-scripts">` (opaque origin: no cookies, storage or parent DOM) under a CSP
// that blocks fetch/XHR, images, fonts, media, CSS links, forms, subframes and plugins. The frame is
// NOT network-isolated: a CSP cannot restrict navigation, so a script inside can still navigate the
// frame to a URL that carries data, open a WebRTC connection or trigger dns-prefetch. That is why
// `html` blocks are off by default (allowHtml: false). The frame can only talk to the board through
// the `postMessage` protocol below, which the parent validates and which can never submit anything
// on its own: `send` and `open` need an explicit click on a host-rendered confirmation (`draft`
// only fills the composer, without one).

/** Protocol marker carried by every message in both directions. */
export const FRAME_PROTOCOL = 1

/** CSP baked into the frame document (and offered as the iframe `csp` attribute). */
export const FRAME_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  'media-src data: blob:',
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
  "object-src 'none'",
].join('; ')

export const FRAME_LIMITS = Object.freeze({
  text: 2000,
  url: 2000,
  minHeight: 60,
  maxHeight: 800,
  maxExplicitHeight: 20_000,
  maxRequests: 20,
  minIntervalMs: 800,
  htmlChars: 60_000,
})

/** `--db-*` variable → host theme token it mirrors. */
export const THEME_SOURCES = Object.freeze([
  ['bg', '--dsw-alias-bg-layer-1'],
  ['bg2', '--dsw-alias-bg-layer-2'],
  ['fg', '--dsw-alias-label-primary'],
  ['fg2', '--dsw-alias-label-secondary'],
  ['line', '--dsw-alias-border-l1'],
  ['accent', '--dsw-alias-brand-primary'],
  ['ok', '--dsw-alias-state-success-primary'],
  ['warn', '--dsw-alias-state-warn-primary'],
  ['err', '--dsw-alias-state-error-primary'],
])

const SANS =
  'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", "Noto Sans", "PingFang SC", "Microsoft YaHei", sans-serif'
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace'

/** Used when a host token cannot be read (tests, unusual themes). */
export const FALLBACK_THEME = Object.freeze({
  light: Object.freeze({
    bg: '#ffffff',
    bg2: '#f4f4f2',
    fg: '#1f1f1d',
    fg2: '#6b6b66',
    line: '#e2e1dc',
    accent: '#d97757',
    ok: '#2f9e62',
    warn: '#c98a1c',
    err: '#d4495a',
  }),
  dark: Object.freeze({
    bg: '#1f1f1d',
    bg2: '#2a2a27',
    fg: '#ecebe6',
    fg2: '#a4a39c',
    line: '#3a3a36',
    accent: '#e08a6c',
    ok: '#4bbf86',
    warn: '#e0a93e',
    err: '#e86a7a',
  }),
})

/**
 * Keep only characters that can appear in a colour / font-family value and nothing that could
 * close a rule, a comment or a tag. Returns '' for anything suspicious.
 * @param {unknown} value
 * @returns {string}
 */
export function sanitizeCssValue(value) {
  if (typeof value !== 'string') return ''
  const text = value.trim()
  if (text === '' || text.length > 400) return ''
  if (/[;{}<>\\\n\r\0]|\/\*|\*\/|url\s*\(|expression\s*\(|@import/i.test(text)) return ''
  if (!/^[\w\s#%.,()'"+\-/:!]+$/u.test(text)) return ''
  return text
}

/**
 * Read the `--db-*` theme variables from the host theme as seen by `element`.
 * Missing/unsafe tokens fall back to a sensible palette for `scheme`.
 * @param {Element | null | undefined} element
 * @param {'light' | 'dark'} [scheme]
 * @returns {Record<string, string>}
 */
export function readThemeVars(element, scheme = 'light') {
  const fallback = FALLBACK_THEME[scheme === 'dark' ? 'dark' : 'light']
  const out = { ...fallback, font: SANS, mono: MONO }
  let style = null
  try {
    const view = element?.ownerDocument?.defaultView ?? globalThis
    style =
      element && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(element) : null
  } catch {
    style = null
  }
  if (style) {
    for (const [name, token] of THEME_SOURCES) {
      const value = sanitizeCssValue(style.getPropertyValue(token))
      if (value) out[name] = value
    }
    const font = sanitizeCssValue(style.fontFamily)
    if (font) out.font = font
  }
  return out
}

/** Normalize a vars map (host or test supplied) into safe `--db-*` pairs. */
export function normalizeThemeVars(vars, scheme = 'light') {
  const fallback = FALLBACK_THEME[scheme === 'dark' ? 'dark' : 'light']
  const out = { ...fallback, font: SANS, mono: MONO }
  if (vars && typeof vars === 'object') {
    for (const key of Object.keys(out)) {
      const value = sanitizeCssValue(vars[key])
      if (value) out[key] = value
    }
  }
  return out
}

function rootRule(vars, scheme) {
  const lines = Object.entries(vars).map(([key, value]) => `--db-${key}:${value}`)
  return `:root{${lines.join(';')};color-scheme:${scheme === 'dark' ? 'dark' : 'light'}}`
}

const BASE_CSS = `
html{box-sizing:border-box;height:auto}
*,*::before,*::after{box-sizing:inherit}
body{margin:0;padding:12px;background:transparent;color:var(--db-fg);font:14px/1.5 var(--db-font);-webkit-font-smoothing:antialiased}
h1,h2,h3,h4{margin:0 0 .5em;line-height:1.25;font-weight:600}
h1{font-size:1.45em}h2{font-size:1.25em}h3{font-size:1.08em}h4{font-size:1em}
p{margin:0 0 .75em}
a{color:var(--db-accent)}
code,kbd,samp,pre{font-family:var(--db-mono);font-size:.92em}
pre{margin:0 0 .75em;padding:10px 12px;overflow:auto;background:var(--db-bg2);border:1px solid var(--db-line);border-radius:8px}
button{font:inherit;color:var(--db-fg);background:var(--db-bg2);border:1px solid var(--db-line);border-radius:8px;padding:6px 12px;cursor:pointer}
button:hover:not(:disabled){border-color:var(--db-accent)}
button:disabled{opacity:.5;cursor:not-allowed}
button.primary,button[data-primary]{background:var(--db-accent);border-color:var(--db-accent);color:#fff}
input,select,textarea{font:inherit;color:var(--db-fg);background:var(--db-bg);border:1px solid var(--db-line);border-radius:8px;padding:6px 10px}
input[type=range]{padding:0;accent-color:var(--db-accent)}
input[type=checkbox],input[type=radio]{accent-color:var(--db-accent)}
table{border-collapse:collapse;width:100%}
th,td{padding:6px 8px;border-bottom:1px solid var(--db-line);text-align:left}
th{color:var(--db-fg2);font-weight:600}
hr{border:0;border-top:1px solid var(--db-line);margin:1em 0}
canvas,svg,img,video{max-width:100%}
::selection{background:color-mix(in srgb,var(--db-accent) 30%,transparent)}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}}
`

/**
 * The bridge script, as plain ES5 text. Defined before any model script runs. It exposes
 * `window.drawboard` (frozen, non-writable) and nothing else.
 * @param {{ scheme: string, vars: Record<string, string> }} initial
 */
export function bridgeSource(initial) {
  const boot = JSON.stringify(initial).replace(/</g, '\\u003c')
  return `(function(){'use strict';
var P=window.parent,MAXT=${FRAME_LIMITS.text},MAXU=${FRAME_LIMITS.url},theme=${boot},subs=[];
function post(type,extra){try{var m={drawboard:${FRAME_PROTOCOL},type:type};if(extra)for(var k in extra)m[k]=extra[k];P.postMessage(m,'*')}catch(e){}}
function paint(t){try{var s=document.documentElement.style;for(var k in t.vars)s.setProperty('--db-'+k,t.vars[k]);s.setProperty('color-scheme',t.scheme==='dark'?'dark':'light');document.documentElement.setAttribute('data-scheme',t.scheme)}catch(e){}}
function text(v){return String(v==null?'':v).slice(0,MAXT)}
var api={
send:function(v){var t=text(v).trim();if(!t)return false;post('send',{text:t});return true},
draft:function(v){var t=text(v);if(!t.trim())return false;post('draft',{text:t});return true},
open:function(u){u=String(u==null?'':u).slice(0,MAXU);if(!/^(https?:|mailto:)/i.test(u))return false;post('open',{url:u});return true},
resize:function(px){var n=Math.round(Number(px));if(!isFinite(n)||n<=0)return false;post('resize',{height:Math.min(n,${FRAME_LIMITS.maxExplicitHeight}),explicit:true});return true},
onTheme:function(fn){if(typeof fn==='function')subs.push(fn)}
};
Object.defineProperty(api,'theme',{enumerable:true,get:function(){return theme}});
try{Object.defineProperty(window,'drawboard',{value:Object.freeze(api),writable:false,configurable:false})}catch(e){}
window.addEventListener('message',function(e){
if(e.source!==P)return;var d=e.data;
if(!d||typeof d!=='object'||d.drawboard!==${FRAME_PROTOCOL}||(d.type!=='theme'&&d.type!=='init'))return;
if(typeof d.scheme!=='string'||!d.vars||typeof d.vars!=='object')return;
theme={scheme:d.scheme==='dark'?'dark':'light',vars:d.vars};paint(theme);
for(var i=0;i<subs.length;i++){try{subs[i](theme)}catch(x){}}
});
var last=0;
function measure(){try{var h=Math.ceil(document.documentElement.getBoundingClientRect().height);if(h>0&&Math.abs(h-last)>=2){last=h;post('resize',{height:h})}}catch(e){}}
try{if(typeof ResizeObserver==='function')new ResizeObserver(measure).observe(document.documentElement)}catch(e){}
window.addEventListener('load',measure);document.addEventListener('DOMContentLoaded',measure);
document.addEventListener('click',function(e){var n=e.target,a=null;while(n&&n.nodeType===1){if(n.tagName==='A'&&n.hasAttribute('href')){a=n;break}n=n.parentNode}
if(!a)return;var h=a.getAttribute('href')||'';if(h.charAt(0)==='#')return;e.preventDefault();api.open(a.href)},true);
post('ready');
})();`
}

const REMOVED_SELECTORS = [
  'meta[http-equiv]',
  'base',
  'link',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
].join(',')

/**
 * Assemble the complete frame document: our CSP first, then the theme/base stylesheet and the
 * bridge, then the model's own head/body content. The model may send a fragment or a full
 * document; either way it cannot remove, reorder or shadow the CSP/bridge (they are inserted
 * after parsing and ahead of everything else), and `<meta http-equiv>`, `<base>`, `<link>`,
 * frames and plugins are stripped from the markup as sent. A script can still create such elements
 * at run time, so the sandbox and the CSP, not this list, are the boundary.
 *
 * @param {object} options
 * @param {string} options.html     model markup (fragment or document)
 * @param {Record<string, string>} [options.vars]  `--db-*` values (see readThemeVars)
 * @param {'light' | 'dark'} [options.scheme]
 * @returns {string}
 */
export function buildFrameDocument({ html, vars, scheme = 'light' }) {
  const mode = scheme === 'dark' ? 'dark' : 'light'
  const theme = normalizeThemeVars(vars, mode)
  const source = String(html ?? '').slice(0, FRAME_LIMITS.htmlChars)
  const doc = new DOMParser().parseFromString(source, 'text/html')
  for (const element of doc.querySelectorAll(REMOVED_SELECTORS)) element.remove()

  const create = (tag, attributes = {}, text) => {
    const element = doc.createElement(tag)
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
    if (text !== undefined) element.textContent = text
    return element
  }
  const head = doc.head
  // prepend in reverse so the final order is: CSP, charset, viewport, base style, bridge, model head
  head.prepend(
    create('script', { id: 'drawboard-bridge' }, bridgeSource({ scheme: mode, vars: theme })),
  )
  head.prepend(create('style', { id: 'drawboard-base' }, `${rootRule(theme, mode)}${BASE_CSS}`))
  head.prepend(create('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }))
  head.prepend(create('meta', { charset: 'utf-8' }))
  head.prepend(create('meta', { 'http-equiv': 'Content-Security-Policy', content: FRAME_CSP }))

  const root = doc.documentElement
  root.setAttribute('lang', root.getAttribute('lang') || 'en')
  root.setAttribute('data-scheme', mode)
  return `<!doctype html>${root.outerHTML}`
}

/**
 * Strictly validate a message received from the frame. Returns a normalized message or null.
 * (The caller has already checked `event.source`.)
 * @param {unknown} data
 * @returns {null | { type: 'ready' } | { type: 'resize', height: number, explicit: boolean }
 *   | { type: 'send' | 'draft', text: string } | { type: 'open', url: string }}
 */
export function validateFrameMessage(data) {
  try {
    if (data === null || typeof data !== 'object' || Array.isArray(data)) return null
    if (data.drawboard !== FRAME_PROTOCOL) return null
    switch (data.type) {
      case 'ready':
        return { type: 'ready' }
      case 'resize': {
        const height = Number(data.height)
        if (!Number.isFinite(height) || height <= 0 || height > FRAME_LIMITS.maxExplicitHeight) {
          return null
        }
        return { type: 'resize', height: Math.round(height), explicit: data.explicit === true }
      }
      case 'send':
      case 'draft': {
        if (typeof data.text !== 'string') return null
        // A send is trimmed; a draft keeps its trailing space ("Deploy to ") so the user can continue typing.
        const clipped = data.text.slice(0, FRAME_LIMITS.text)
        const text = data.type === 'send' ? clipped.trim() : clipped
        return text.trim() ? { type: data.type, text } : null
      }
      case 'open': {
        if (typeof data.url !== 'string' || data.url.length > FRAME_LIMITS.url) return null
        return /^(https?:\/\/|mailto:)[^\s]+$/i.test(data.url)
          ? { type: 'open', url: data.url }
          : null
      }
      default:
        return null
    }
  } catch {
    return null
  }
}

/**
 * Message for the frame: the host theme (also used as the initial `init`).
 * @param {'init' | 'theme'} type
 * @param {'light' | 'dark'} scheme
 * @param {Record<string, string>} vars
 */
export function themeMessage(type, scheme, vars) {
  const mode = scheme === 'dark' ? 'dark' : 'light'
  return { drawboard: FRAME_PROTOCOL, type, scheme: mode, vars: normalizeThemeVars(vars, mode) }
}
