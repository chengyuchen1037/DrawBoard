import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { formatIssues, normalizeBoard } from '../src/shared/normalize.js'

const files = [
  '../README.md',
  '../README.en.md',
  '../docs/DETAIL.zh.md',
  '../docs/DETAIL.md',
  '../docs/GUIDE.md',
].map((path) => new URL(path, import.meta.url))

const detailFiles = ['../docs/DETAIL.zh.md', '../docs/DETAIL.md'].map(
  (path) => new URL(path, import.meta.url),
)

/** Extract complete board examples, leaving configuration and partial snippets alone. */
function boardExamples(markdown) {
  const examples = []
  const pattern = /```json\s*\r?\n([\s\S]*?)```/g
  for (let match = pattern.exec(markdown); match; match = pattern.exec(markdown)) {
    let value
    try {
      value = JSON.parse(match[1])
    } catch (error) {
      throw new Error(`invalid JSON in documentation: ${error.message}\n${match[1].slice(0, 180)}`)
    }
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      ('blocks' in value || 'tabs' in value)
    ) {
      examples.push(value)
    }
  }
  return examples
}

describe('documentation examples', () => {
  it.each(files.map((url) => [url.pathname.split('/').pop(), url]))(
    '%s has only valid, clean boards',
    (_name, url) => {
      expect(existsSync(url)).toBe(true)
      const examples = boardExamples(readFileSync(url, 'utf8'))
      for (const [index, spec] of examples.entries()) {
        const { board, issues } = normalizeBoard(spec, { allowHtml: true })
        expect(board, `example ${index + 1}: ${formatIssues(issues)}`).not.toBeNull()
        expect(issues, `example ${index + 1}: ${formatIssues(issues)}`).toEqual([])
      }
    },
  )

  it.each(detailFiles.map((url) => [url.pathname.split('/').pop(), url]))(
    '%s is pure Markdown compatible with DSH DetailDocument (no raw HTML, valid local images)',
    (_name, url) => {
      const raw = readFileSync(url, 'utf8')
      const stripped = raw.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '')
      expect(stripped).not.toMatch(/<\/?[a-zA-Z][^>]*>/)
      for (const match of raw.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
        const imgUrl = new URL(match[1], url)
        expect(existsSync(imgUrl), `missing detail image: ${match[1]}`).toBe(true)
      }
    },
  )

  it('locale/*.json meta.detail points to existing Markdown files', () => {
    for (const lang of ['zh', 'en']) {
      const locale = JSON.parse(
        readFileSync(new URL(`../locale/${lang}.json`, import.meta.url), 'utf8'),
      )
      expect(typeof locale.meta?.title).toBe('string')
      expect(typeof locale.meta?.description).toBe('string')
      expect(locale.meta?.detail).toMatch(/^docs\/DETAIL(\.zh)?\.md$/)
      expect(existsSync(new URL(`../${locale.meta.detail}`, import.meta.url))).toBe(true)
    }
  })
})
