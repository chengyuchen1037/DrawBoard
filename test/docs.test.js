import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { formatIssues, normalizeBoard } from '../src/shared/normalize.js'

const files = ['../README.md', '../README.zh-CN.md', '../docs/GUIDE.md'].map(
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
      if (!existsSync(url)) return
      const examples = boardExamples(readFileSync(url, 'utf8'))
      for (const [index, spec] of examples.entries()) {
        // documentation examples may include `html` blocks, which need allowHtml: true
        const { board, issues } = normalizeBoard(spec, { allowHtml: true })
        expect(board, `example ${index + 1}: ${formatIssues(issues)}`).not.toBeNull()
        expect(issues, `example ${index + 1}: ${formatIssues(issues)}`).toEqual([])
      }
    },
  )
})
