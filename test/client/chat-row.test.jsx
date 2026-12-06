// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DrawBoardRow } from '../../src/client/chat/row.jsx'
import { DICTIONARIES } from '../../src/client/chat/dictionaries.js'
import { clearParsedBoards } from '../../src/client/chat/boards.js'
import { clearPersistedBoards } from '../../src/client/chat/persist.js'
import { resetHostConfigForTests } from '../../src/client/chat/config.js'

const t = (key, params = {}) =>
  (DICTIONARIES.en[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''))

const SPEC = {
  title: 'Pipeline',
  tabs: [
    { label: 'One', blocks: [{ type: 'card', id: 'a', title: 'Alpha', detail: 'about alpha' }] },
    { label: 'Two', blocks: [{ type: 'text', text: 'second tab' }] },
  ],
}
const args = JSON.stringify(SPEC)

const result = (over = {}) => ({
  kind: 'result',
  callId: 'c1',
  call: { name: 'draw_board', argsRaw: args },
  content: [{ type: 'text', text: 'Board "Pipeline" displayed.' }],
  isError: false,
  meta: { drawboard: 1, warningCount: 0 },
  ...over,
})

function setup(props = {}) {
  const base = {
    ctx: { get: () => undefined },
    callId: 'c1',
    t,
    sessionId: 's1',
    inputActions: { setDraft: vi.fn() },
    phase: 'result',
    block: result(),
    inspect: vi.fn(),
    useSession: (selector) => selector({ running: false }),
  }
  const view = render(<DrawBoardRow {...base} {...props} />)
  const rerender = (next = {}) => view.rerender(<DrawBoardRow {...base} {...props} {...next} />)
  return { ...view, rerender, base }
}

beforeEach(() => {
  clearParsedBoards()
  clearPersistedBoards()
  resetHostConfigForTests()
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
})

describe('streaming and running states', () => {
  it('shows the streamed title and a skeleton while arguments are still arriving', () => {
    const { container } = setup({
      phase: 'preparing',
      block: {
        name: 'draw_board',
        callId: 'c1',
        args: { text: (key) => (key === 'title' ? 'Arch' : undefined) },
      },
    })
    const row = container.querySelector('.dbd-toolrow')
    expect(row.getAttribute('data-state')).toBe('preparing')
    expect(row.textContent).toContain('Interactive board')
    expect(row.textContent).toContain('Arch')
    expect(screen.getByRole('status', { name: 'Drawing board' })).toBeTruthy()
    expect(container.querySelector('.dbd-root')).toBeNull()
  })

  it('falls back to "Drawing…" without a title and survives a throwing args reader', () => {
    const { container } = setup({
      phase: 'preparing',
      block: {
        args: {
          text: () => {
            throw new Error('x')
          },
        },
      },
    })
    expect(container.textContent).toContain('Drawing…')
  })

  it('shows "Rendering…" once the call is dispatched but not settled', () => {
    const { container } = setup({ phase: 'start', block: { name: 'draw_board', argsRaw: args } })
    expect(container.querySelector('.dbd-toolrow').getAttribute('data-state')).toBe('running')
    expect(container.textContent).toContain('Rendering…')
    expect(container.querySelector('.dbd-root')).toBeNull()
  })
})

describe('settled calls', () => {
  it('opens the live board while the turn is running', () => {
    const { container } = setup({ useSession: (selector) => selector({ running: true }) })
    const root = container.querySelector('.dbd-root')
    expect(root).not.toBeNull()
    expect(root.getAttribute('data-variant')).toBe('live')
    expect(container.querySelector('.dbd-toolrow').getAttribute('data-state')).toBe('ok')
    // SPEC: 2 tabs holding one card and one text block
    expect(container.querySelector('.dbd-toolrow-meta').textContent).toBe('2 tabs · 2 blocks')
    expect(screen.getByRole('button', { name: /Copy spec/ })).toBeTruthy()
  })

  it('stays folded for an old board and opens it inline on demand', () => {
    const { container } = setup()
    expect(container.querySelector('.dbd-root')).toBeNull()
    const head = container.querySelector('.dbd-toolrow-head')
    expect(head.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(head)
    expect(head.getAttribute('aria-expanded')).toBe('true')
    expect(container.querySelector('.dbd-root').getAttribute('data-variant')).toBe('inline')
    expect(screen.getByRole('button', { name: 'Inspect call' })).toBeTruthy()
    fireEvent.click(head)
    expect(container.querySelector('.dbd-root')).toBeNull()
  })

  it('latches: folds when the turn ends and never re-opens in a later turn', () => {
    const live = { useSession: (selector) => selector({ running: true }) }
    const idle = { useSession: (selector) => selector({ running: false }) }
    const { container, rerender } = setup(live)
    expect(container.querySelector('.dbd-root')).not.toBeNull()
    rerender(idle)
    expect(container.querySelector('.dbd-root')).toBeNull()
    rerender(live)
    expect(container.querySelector('.dbd-root')).toBeNull()
  })

  it('respects a manual choice over the automatic one', () => {
    const live = { useSession: (selector) => selector({ running: true }) }
    const idle = { useSession: (selector) => selector({ running: false }) }
    const { container, rerender } = setup(live)
    fireEvent.click(container.querySelector('.dbd-toolrow-head')) // user hides it
    expect(container.querySelector('.dbd-root')).toBeNull()
    rerender(idle)
    expect(container.querySelector('.dbd-root')).toBeNull()
  })

  it('works without a session hook', () => {
    const { container } = setup({ useSession: undefined })
    expect(container.querySelector('.dbd-toolrow').getAttribute('data-state')).toBe('ok')
    expect(container.querySelector('.dbd-root')).toBeNull()
  })

  it('counts warnings reported by the Host', () => {
    const { container } = setup({ block: result({ meta: { drawboard: 1, warningCount: 3 } }) })
    expect(container.querySelector('.dbd-toolrow-meta').textContent).toContain('3 warnings')
  })

  it('copies the spec as pretty JSON', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    setup({ useSession: (selector) => selector({ running: true }) })
    fireEvent.click(screen.getByRole('button', { name: /Copy spec/ }))
    await vi.waitFor(() => expect(writeText).toHaveBeenCalled())
    expect(JSON.parse(writeText.mock.calls[0][0])).toEqual(SPEC)
  })
})

describe('failures', () => {
  it('shows the Host error summary and expands the full text', () => {
    const text =
      'Error: draw_board rejected the board (1 error). Fix these and call it again:\ntabs[0]: nope'
    const { container } = setup({
      block: result({ isError: true, content: [{ type: 'text', text }], meta: null }),
    })
    const row = container.querySelector('.dbd-toolrow')
    expect(row.getAttribute('data-state')).toBe('error')
    expect(row.textContent).toContain('draw_board rejected the board (1 error)')
    expect(container.querySelector('.dbd-toolrow-error')).toBeNull()
    fireEvent.click(container.querySelector('.dbd-toolrow-head'))
    expect(container.querySelector('.dbd-toolrow-error').textContent).toContain('tabs[0]: nope')
  })

  it('reports interrupted calls without a body', () => {
    const { container } = setup({
      block: result({ isError: true, error: { code: 'interrupted' }, content: [] }),
    })
    const row = container.querySelector('.dbd-toolrow')
    expect(row.getAttribute('data-state')).toBe('stopped')
    expect(row.textContent).toContain('Interrupted')
    expect(container.querySelector('.dbd-toolrow-head').tagName).toBe('DIV')
  })

  it('degrades to an error row if the arguments cannot be parsed client-side', () => {
    const { container } = setup({
      block: result({ call: { name: 'draw_board', argsRaw: '{"nope": ' } }),
    })
    expect(container.querySelector('.dbd-toolrow').getAttribute('data-state')).toBe('error')
  })

  it('shows a plain summary when a settled call has no arguments in the loaded history window', () => {
    const { container } = setup({ block: result({ call: null }) })
    const row = container.querySelector('.dbd-toolrow')
    expect(row.getAttribute('data-state')).toBe('plain')
    expect(row.textContent).toContain('Board "Pipeline" displayed.')
    expect(container.querySelector('.dbd-toolrow-head').tagName).toBe('DIV')
    expect(container.querySelector('.dbd-root')).toBeNull()
  })
})
