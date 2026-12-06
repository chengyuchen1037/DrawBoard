import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadSkill, parseSkillFile, SKILL_NAME } from '../src/host/skill.js'
import { normalizeBoard, formatIssues } from '../src/shared/normalize.js'

const path = new URL('../skill/SKILL.md', import.meta.url)
const raw = readFileSync(path, 'utf8')

/** Every ```json fence of a markdown document. */
function jsonBlocks(markdown) {
  const out = []
  const pattern = /```json\r?\n([\s\S]*?)```/g
  for (let match = pattern.exec(markdown); match; match = pattern.exec(markdown)) {
    out.push(match[1])
  }
  return out
}

describe('skill/SKILL.md', () => {
  it('has valid frontmatter with the registered name and a catalog-sized description', () => {
    expect(raw.startsWith('---\n')).toBe(true)
    expect(raw).toMatch(/^name: drawboard$/m)
    const { description, content } = parseSkillFile(raw)
    expect(description.length).toBeGreaterThan(80)
    expect(description.length).toBeLessThanOrEqual(500)
    expect(description).toContain('draw_board')
    expect(content.startsWith('# DrawBoard')).toBe(true)
  })

  it('loads through the Host loader', () => {
    const skill = loadSkill()
    expect(skill).not.toBeNull()
    expect(skill.name).toBe(SKILL_NAME)
    expect(skill.content.length).toBeGreaterThan(4_000)
  })

  it('stays token-efficient (about 2500 words)', () => {
    const words = raw.split(/\s+/).filter(Boolean).length
    expect(words).toBeLessThan(3_300)
  })

  it('documents every block type the validator knows', async () => {
    const { BLOCK_TYPES } = await import('../src/shared/limits.js')
    for (const type of BLOCK_TYPES) {
      expect(raw, `block type "${type}" is not mentioned`).toMatch(new RegExp(`\\b${type}\\b`))
    }
  })

  const blocks = jsonBlocks(raw)
  it('contains at least six recipes', () => {
    expect(blocks.length).toBeGreaterThanOrEqual(6)
  })

  it.each(blocks.map((text, index) => [index + 1, text]))(
    'recipe %i is valid JSON and a clean board (no errors, no warnings)',
    (_index, text) => {
      const spec = JSON.parse(text)
      const { board, issues } = normalizeBoard(spec)
      expect(board, formatIssues(issues)).not.toBeNull()
      expect(issues, formatIssues(issues)).toEqual([])
    },
  )
})
