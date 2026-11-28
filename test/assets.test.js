// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const files = ['../icon.svg', '../docs/assets/banner.svg', '../docs/assets/architecture.svg'].map(
  (path) => new URL(path, import.meta.url),
)

describe('project artwork', () => {
  it.each(files.map((url) => [url.pathname.split('/').pop(), url]))(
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
})
