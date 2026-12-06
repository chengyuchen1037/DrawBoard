// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(import.meta.dirname, '..')

const svgFiles = [
  '../icon.svg',
  '../docs/assets/hero-banner.svg',
  '../docs/assets/hero-banner.en.svg',
  '../docs/assets/architecture-flow.svg',
  '../docs/assets/architecture-flow.en.svg',
  '../docs/assets/capability-matrix.svg',
  '../docs/assets/capability-matrix.en.svg',
].map((path) => new URL(path, import.meta.url))

const rasterFiles = [
  '../docs/assets/icon-256.png',
  '../docs/assets/board-showcase.png',
  '../docs/assets/board-showcase.en.png',
  '../.github/social-preview.png',
].map((path) => new URL(path, import.meta.url))

describe('project artwork', () => {
  it.each(svgFiles.map((url) => [url.pathname.split('/').pop(), url]))(
    '%s is safe, well-formed, self-contained SVG',
    (_name, url) => {
      const source = readFileSync(url, 'utf8')
      const document = new DOMParser().parseFromString(source, 'image/svg+xml')
      expect(document.querySelector('parsererror')).toBeNull()
      expect(document.documentElement.localName).toBe('svg')
      expect(document.querySelector('script, foreignObject, iframe, object, embed')).toBeNull()
      for (const element of document.querySelectorAll('*')) {
        for (const attribute of element.attributes) {
          if (['href', 'xlink:href', 'src'].includes(attribute.name)) {
            expect(attribute.value.startsWith('#')).toBe(true)
          }
          expect(attribute.name.startsWith('on')).toBe(false)
        }
      }
      expect(Buffer.byteLength(source)).toBeLessThan(256 * 1024)
    },
  )

  it.each(rasterFiles.map((url) => [url.pathname.split('/').pop(), url]))(
    '%s exists and fits within DSH detail image limits',
    (_name, url) => {
      expect(existsSync(url)).toBe(true)
      const bytes = readFileSync(url)
      expect(bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true)
      expect(bytes.byteLength).toBeLessThan(5 * 1024 * 1024)
    },
  )

  it('screenshots.json declares 1-8 existing local PNGs without leaving the repo', () => {
    const list = JSON.parse(readFileSync(join(ROOT, 'screenshots.json'), 'utf8'))
    expect(Array.isArray(list)).toBe(true)
    expect(list.length).toBeGreaterThanOrEqual(1)
    expect(list.length).toBeLessThanOrEqual(8)
    for (const rel of list) {
      expect(rel.startsWith('/')).toBe(false)
      expect(rel.includes('..')).toBe(false)
      expect(existsSync(join(ROOT, rel))).toBe(true)
    }
  })
})
