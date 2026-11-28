// Static checks over the renderer-core sources: no raw HTML injection, no eval/network, only
// React + local imports, and the stylesheet follows the house rules.
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import css from '../../src/client/styles/base.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SOURCES = [
  'src/client/board/context.js',
  'src/client/board/provider.jsx',
  'src/client/board/registry.js',
  'src/client/board/board-root.jsx',
  'src/client/board/links.jsx',
  'src/client/board/rich-text.jsx',
  'src/client/board/icons.jsx',
  'src/client/board/strings-core.js',
  'src/client/board/blocks/layout.jsx',
  'src/client/board/blocks/card.jsx',
  'src/client/board/blocks/content.jsx',
]

/** Source without comments (so docs may mention forbidden APIs). */
const code = (file) =>
  readFileSync(join(ROOT, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

describe('renderer-core sources', () => {
  it.each(SOURCES)('%s has no raw HTML, eval or network access', (file) => {
    const text = code(file)
    expect(text).not.toMatch(
      /dangerouslySetInnerHTML|\.innerHTML\s*=|insertAdjacentHTML|document\.write/,
    )
    expect(text).not.toMatch(/\beval\s*\(|new\s+Function\s*\(/)
    expect(text).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|importScripts/)
  })

  it.each(SOURCES)('%s only imports react or local client/shared modules', (file) => {
    const text = code(file)
    const specs = [
      ...text.matchAll(/(?:^|\n)\s*import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g),
    ].map((m) => m[1])
    for (const spec of specs) {
      if (spec === 'react' || spec === 'react-dom') continue
      expect(spec.startsWith('.'), `${file} imports ${spec}`).toBe(true)
      const target = resolve(dirname(join(ROOT, file)), spec)
      const inside = [join(ROOT, 'src', 'client'), join(ROOT, 'src', 'shared')].some((dir) =>
        target.startsWith(dir),
      )
      expect(inside, `${file} imports ${spec} outside src/client|src/shared`).toBe(true)
    }
    expect(text).not.toMatch(/import\s+React\b/)
  })
})

describe('base stylesheet', () => {
  it('uses only --dsw-alias-* host tokens, all with fallbacks', () => {
    const used = [...css.matchAll(/var\(\s*(--dsw-[a-z0-9-]+)\s*(,|\))/g)]
    expect(used.length).toBeGreaterThan(5)
    for (const [, name, tail] of used) {
      expect(name.startsWith('--dsw-alias-'), name).toBe(true)
      expect(tail, `${name} needs a fallback`).toBe(',')
    }
  })

  it('prefixes every class with dbd- and gates animations behind data-motion', () => {
    const classes = new Set([...css.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]))
    for (const name of classes) {
      if (/^\d/.test(name)) continue
      expect(name.startsWith('dbd-'), name).toBe(true)
    }
    for (const rule of css.matchAll(/([^{}]+)\{[^{}]*\banimation\s*:[^{}]*\}/g)) {
      const selector = rule[1].trim()
      if (selector.startsWith('@')) continue
      const ok = selector.includes('[data-motion="on"]') || selector.includes('.dbd-root *')
      expect(ok, `ungated animation: ${selector}`).toBe(true)
    }
  })

  it('keeps literal colours to the artwork tones blended with color-mix over the board background', () => {
    const lines = css.split('\n').filter((line) => /#[0-9a-fA-F]{3,8}\b/.test(line))
    for (const line of lines) {
      const artwork = /color-mix\(in srgb, #[0-9a-fA-F]{6} \d+%, var\(--dbd-bg\)\)/.test(line)
      const fallback = /var\(--dsw-alias-[a-z0-9-]+, #[0-9a-fA-F]{6}\)/.test(line)
      expect(artwork || fallback, `literal colour outside the rules: ${line.trim()}`).toBe(true)
    }
  })

  it('defines the shared tone contract and container queries', () => {
    expect(css).toContain('container-type: inline-size')
    expect(css).toContain('@container dbd (min-width: 720px)')
    expect(css).toContain('@container dbd (max-width: 559px)')
    for (const tone of [
      'neutral',
      'brand',
      'blue',
      'teal',
      'green',
      'amber',
      'orange',
      'red',
      'pink',
      'purple',
    ]) {
      expect(css).toContain(`[data-tone="${tone}"]`)
    }
    expect(css).toContain('--tone-text')
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
  })
})
