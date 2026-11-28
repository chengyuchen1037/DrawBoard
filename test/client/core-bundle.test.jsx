// @vitest-environment jsdom
// Production-bundle smoke test. Vitest compiles JSX with the automatic runtime, but the shipped
// bundle uses esbuild's classic factory (`h`/`Fragment` injected at module scope), so bugs such as
// a local variable named `h` shadowing the factory only show up there. This test builds the board
// with the production options and renders every shared fixture through the bundled code.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as React from 'react'
import { describe, it, expect, vi, beforeAll } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import { norm } from './helpers/board.jsx'

const ROOT = join(import.meta.dirname, '..', '..')
const FIXTURES = join(ROOT, 'test', 'fixtures', 'boards', 'valid')

let bundle

beforeAll(() => {
  const code = execFileSync(
    process.execPath,
    [
      join(ROOT, 'test', 'client', 'helpers', 'build-bundle.mjs'),
      'src/client/board/board-root.jsx',
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, cwd: ROOT },
  )
  const module = { exports: {} }
  new Function('module', 'exports', 'require', code)(module, module.exports, (id) => {
    if (id === 'react') return React
    throw new Error(`the bundle must only require react, got ${id}`)
  })
  bundle = module.exports
}, 60_000)

const host = () => ({
  canSend: true,
  scheme: 'light',
  sendPrompt: vi.fn(async () => ({ ok: true })),
  draftPrompt: vi.fn(),
})

describe('production bundle', () => {
  it('exports Board and BoardSkeleton and only requires react', () => {
    expect(typeof bundle.Board).toBe('function')
    expect(typeof bundle.BoardSkeleton).toBe('function')
    expect(bundle.default).toBe(bundle.Board)
  })

  it('renders the skeleton', () => {
    const { container } = render(<bundle.BoardSkeleton />)
    expect(container.querySelector('[role="status"]')).toBeTruthy()
  })

  it.each(readdirSync(FIXTURES).filter((name) => name.endsWith('.json')))(
    'renders %s through the production transform on every tab without crashing',
    (file) => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      // React re-dispatches render errors as window `error` events in dev; a crashing block is
      // reported through its inline notice below, so keep jsdom's console quiet.
      window.addEventListener('error', (event) => event.preventDefault())
      const board = norm(JSON.parse(readFileSync(join(FIXTURES, file), 'utf8')), {
        allowHtml: true,
      })
      const { container } = render(<bundle.Board board={board} host={host()} variant="pinned" />)
      const check = () => {
        const crashed = [...container.querySelectorAll('[data-dbd-error="crash"]')].map((el) =>
          el.closest('.dbd-block')?.getAttribute('data-dbd-type'),
        )
        expect(crashed, `${file}: blocks crashed in the production bundle`).toEqual([])
      }
      check()
      for (const tab of container.querySelectorAll('[role="tab"]')) {
        fireEvent.click(tab)
        check()
      }
      const selectable = container.querySelector('[data-selectable="true"]')
      if (selectable) {
        fireEvent.click(selectable)
        check()
      }
    },
  )
})
