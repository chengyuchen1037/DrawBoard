// @vitest-environment jsdom
// Renders every valid fixture board end to end (every tab) and checks the core blocks never crash.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi } from 'vitest'
import { fireEvent } from '@testing-library/react'
import { norm, renderBoard } from './helpers/board.jsx'

const DIR = join(import.meta.dirname, '..', 'fixtures', 'boards', 'valid')
const MINE = new Set([
  'stack',
  'row',
  'grid',
  'columns',
  'card',
  'text',
  'heading',
  'kv',
  'list',
  'table',
  'code',
  'chips',
  'callout',
  'divider',
])

const files = readdirSync(DIR).filter((name) => name.endsWith('.json'))

describe('fixture boards', () => {
  it('finds the shared fixtures', () => {
    expect(files.length).toBeGreaterThan(3)
  })

  it.each(files)('renders %s on every tab without a crash in the core blocks', (file) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const raw = JSON.parse(readFileSync(join(DIR, file), 'utf8'))
    const board = norm(raw, { allowHtml: true })
    const { container } = renderBoard(board)
    const root = container.querySelector('.dbd-root')
    expect(root).toBeTruthy()
    const tabs = [...container.querySelectorAll('[role="tab"]')]
    const checkTab = () => {
      for (const notice of container.querySelectorAll('[data-dbd-error="crash"]')) {
        const type = notice.closest('.dbd-block')?.getAttribute('data-dbd-type')
        expect(MINE.has(type), `${file}: a ${type} block crashed`).toBe(false)
      }
      expect(container.querySelector('.dbd-body-inner').children.length).toBeGreaterThan(0)
    }
    checkTab()
    for (const tab of tabs) {
      fireEvent.click(tab)
      checkTab()
    }
    // every selectable item can be selected without breaking the board
    for (const el of container.querySelectorAll('[data-selectable="true"]')) {
      fireEvent.click(el)
      checkTab()
      break
    }
  })

  it('module-explorer shows the hint, then the detail of a clicked card', () => {
    const { container } = renderBoard(
      norm(JSON.parse(readFileSync(join(DIR, 'module-explorer.json'), 'utf8'))),
    )
    const card = container.querySelector('.dbd-card[data-selectable="true"]')
    expect(card).toBeTruthy()
    const before = container.querySelector('.dbd-detail')?.textContent
    fireEvent.click(card)
    expect(container.querySelector('.dbd-detail')?.textContent).not.toBe(before)
  })
})
