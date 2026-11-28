// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DrawBoardTail } from '../../src/client/chat/tail.jsx'
import { KIND } from '../../src/client/chat/events.js'
import { DICTIONARIES } from '../../src/client/chat/dictionaries.js'
import { clearParsedBoards } from '../../src/client/chat/boards.js'
import { clearPersistedBoards } from '../../src/client/chat/persist.js'
import { resetHostConfigForTests } from '../../src/client/chat/config.js'

const t = (key, params = {}) =>
  (DICTIONARIES.en[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''))

const board = (title, extra = {}) =>
  JSON.stringify({
    title,
    blocks: [{ type: 'card', id: 'c', title: `${title} card`, detail: `${title} detail` }],
    ...extra,
  })

/** `end: null` models a turn without a recorded end (a default parameter would swallow `undefined`). */
const turnWith = (boards, end = { seq: 100 }) => ({
  end: end === null ? undefined : end,
  data: new Map(boards === null ? [] : [[KIND, { boards }]]),
})

function setup(boards, props = {}) {
  return render(
    <DrawBoardTail
      ctx={{ get: () => undefined }}
      turn={turnWith(boards)}
      seq={50}
      sessionId="s1"
      inputActions={{ setDraft: vi.fn() }}
      t={t}
      {...props}
    />,
  )
}

beforeEach(() => {
  clearParsedBoards()
  clearPersistedBoards()
  resetHostConfigForTests()
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
})

describe('DrawBoardTail', () => {
  it('renders nothing for turns without boards', () => {
    expect(setup(null).container.innerHTML).toBe('')
    expect(setup([]).container.innerHTML).toBe('')
  })

  it('pins every settled board of the turn, in order', () => {
    const { container } = setup([
      { callId: 'a', argsRaw: board('First'), seq: 10 },
      { callId: 'b', argsRaw: board('Second'), seq: 20 },
    ])
    const group = screen.getByRole('group', { name: 'Interactive board' })
    expect(group).toBeTruthy()
    const roots = container.querySelectorAll('.dbd-root')
    expect(roots).toHaveLength(2)
    expect(roots[0].getAttribute('data-variant')).toBe('pinned')
    expect(roots[0].textContent).toContain('First')
    expect(roots[1].textContent).toContain('Second')
  })

  it('shows only the newest board per id', () => {
    const { container } = setup([
      { callId: 'a', argsRaw: board('Draft', { id: 'arch' }), seq: 10 },
      { callId: 'b', argsRaw: board('Other'), seq: 15 },
      { callId: 'c', argsRaw: board('Final', { id: 'arch' }), seq: 20 },
    ])
    const text = container.textContent
    expect(text).toContain('Final')
    expect(text).not.toContain('Draft')
    expect(container.querySelectorAll('.dbd-root')).toHaveLength(2)
  })

  it('ignores boards settled after the turn ended and unparsable ones', () => {
    const { container } = setup([
      { callId: 'a', argsRaw: board('Kept'), seq: 10 },
      { callId: 'b', argsRaw: board('Late'), seq: 500 },
      { callId: 'c', argsRaw: '{"broken":', seq: 11 },
    ])
    expect(container.querySelectorAll('.dbd-root')).toHaveLength(1)
    expect(container.textContent).toContain('Kept')
  })

  it('is interactive: selecting a card shows its detail', () => {
    const { container } = setup([{ callId: 'a', argsRaw: board('Interactive'), seq: 10 }])
    const card = container.querySelector(
      '[data-dbd-id="c"] [role="button"], [data-dbd-id="c"][role="button"]',
    )
    expect(card).not.toBeNull()
    fireEvent.click(card)
    expect(container.textContent).toContain('Interactive detail')
  })

  it('falls back to the tail seq when the turn has no recorded end', () => {
    const { container } = setup(
      [
        { callId: 'a', argsRaw: board('Early'), seq: 10 },
        { callId: 'b', argsRaw: board('Late'), seq: 60 },
      ],
      {
        turn: turnWith(
          [
            { callId: 'a', argsRaw: board('Early'), seq: 10 },
            { callId: 'b', argsRaw: board('Late'), seq: 60 },
          ],
          null,
        ),
        seq: 50,
      },
    )
    expect(container.querySelectorAll('.dbd-root')).toHaveLength(1)
  })
})
