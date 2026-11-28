import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { formatIssues, normalizeBoard } from '../src/shared/normalize.js'

const directory = new URL('../examples/', import.meta.url)
const files = readdirSync(directory)
  .filter((name) => name.endsWith('.json'))
  .sort()

const required = [
  'architecture-explorer',
  'dashboard',
  'calculator',
  'decision-board',
  'pipeline-animation',
  'flowchart',
  'form-wizard',
  'comparison-table',
  'roadmap-timeline',
  'incident-postmortem',
  'links-board',
  'kitchen-sink',
  'html-canvas',
]

describe('public examples', () => {
  it('contains the documented examples', () => {
    expect(files.length).toBeGreaterThanOrEqual(12)
    for (const name of required) expect(files).toContain(`${name}.json`)
  })

  it.each(files)('%s is valid JSON and normalizes with no issues', (name) => {
    const spec = JSON.parse(readFileSync(new URL(name, directory), 'utf8'))
    const { board, issues } = normalizeBoard(spec, { allowHtml: true })
    expect(board, formatIssues(issues)).not.toBeNull()
    expect(issues, formatIssues(issues)).toEqual([])
  })

  // html blocks are off by default, and the README marks the examples that need allowHtml: true
  const needsHtml = ['html-canvas.json', 'kitchen-sink.json']
  it.each(files)('%s is rejected by default exactly when it has an html block', (name) => {
    const spec = JSON.parse(readFileSync(new URL(name, directory), 'utf8'))
    const hasHtml = JSON.stringify(spec).includes('"type":"html"')
    expect(hasHtml).toBe(needsHtml.includes(name))
    const { board, issues } = normalizeBoard(spec)
    if (hasHtml) {
      expect(board).toBeNull()
      expect(issues.some((i) => i.message.includes('html blocks are disabled'))).toBe(true)
    } else {
      expect(board, formatIssues(issues)).not.toBeNull()
      expect(issues, formatIssues(issues)).toEqual([])
    }
  })
})
