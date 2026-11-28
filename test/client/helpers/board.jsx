// Shared helpers for the renderer-core tests (jsdom). Boards are built from raw SPEC-shaped JSON
// through the real normalizer, so tests exercise exactly what the renderer receives.
//
// VISUAL QA (no screenshots in tests; for README art or CSS work): a real headless Chrome exists,
//   "C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --disable-gpu
//     --no-sandbox --hide-scrollbars --window-size=W,H --screenshot=OUT.png file:///PAGE.html
// `tmp/harness/shoot.mjs` (git-ignored, see its header) bundles src/client with esbuild, renders a
// fixture board with the real stylesheet under simulated light/dark host tokens and writes PNGs:
//   node tmp/harness/shoot.mjs <fixture.json> [--theme light|dark] [--width 760] [--click sel,...]
// Never point it at the live Harness URL; it only opens local file:// pages.
import { render } from '@testing-library/react'
import { vi } from 'vitest'
import { normalizeBoard } from '../../../src/shared/normalize.js'
import { Board } from '../../../src/client/board/board-root.jsx'
import { BoardProvider } from '../../../src/client/board/provider.jsx'
import { useBoard } from '../../../src/client/board/context.js'
import { RenderBlock } from '../../../src/client/board/registry.js'

/** Normalize a raw board; throws (with the issues) when it is invalid. */
export function norm(raw, options) {
  const { board, issues } = normalizeBoard(raw, options)
  if (!board) throw new Error(`invalid test board: ${JSON.stringify(issues.slice(0, 3))}`)
  return board
}

/** A recording fake host. `t` is omitted by default (the provider falls back to English). */
export function fakeHost(overrides = {}) {
  return {
    sendPrompt: vi.fn(async () => ({ ok: true })),
    draftPrompt: vi.fn(),
    canSend: true,
    scheme: 'light',
    ...overrides,
  }
}

/** Render `<Board>` from a raw (or already normalized) board. */
export function renderBoard(rawOrBoard, { host, variant, toolbar } = {}) {
  const board =
    rawOrBoard && rawOrBoard.v === 1 && Array.isArray(rawOrBoard.tabs)
      ? rawOrBoard
      : norm(rawOrBoard)
  const h = host ?? fakeHost()
  const utils = render(<Board board={board} host={h} variant={variant} toolbar={toolbar} />)
  return { ...utils, board, host: h }
}

/** A stable object whose properties always read the latest runtime (safe to destructure). */
function liveRuntime(runtime) {
  return new Proxy(
    {},
    {
      get: (_target, key) => runtime.current?.[key],
      has: (_target, key) => key in (runtime.current ?? {}),
    },
  )
}

/** Render one raw block inside a provider (no board chrome) and return the runtime probe. */
export function renderBlock(rawBlock, { state, host, boardExtras } = {}) {
  const board = norm({ blocks: [rawBlock], state, ...boardExtras })
  const h = host ?? fakeHost()
  const runtime = { current: null }
  function Probe() {
    runtime.current = useBoard()
    return null
  }
  const utils = render(
    <BoardProvider board={board} host={h}>
      <RenderBlock block={board.tabs[0].blocks[0]} />
      <Probe />
    </BoardProvider>,
  )
  return { ...utils, board, host: h, rt: liveRuntime(runtime) }
}

/** Render a provider with a probe so tests can call the runtime directly. */
export function renderProvider(rawOrBoard, { host, variant, children } = {}) {
  const board =
    rawOrBoard && rawOrBoard.v === 1 && Array.isArray(rawOrBoard.tabs)
      ? rawOrBoard
      : norm(rawOrBoard)
  const h = host === undefined ? fakeHost() : host
  const runtime = { current: null }
  function Probe() {
    runtime.current = useBoard()
    return children ?? null
  }
  const ui = (b, hh) => (
    <BoardProvider board={b} host={hh} variant={variant}>
      <Probe />
    </BoardProvider>
  )
  const utils = render(ui(board, h))
  return {
    ...utils,
    board,
    host: h,
    rerenderWith: (nextBoard, nextHost = h) => utils.rerender(ui(nextBoard, nextHost)),
    rt: liveRuntime(runtime),
  }
}

/** Recursively freeze (the real board is shared and may be frozen). */
export function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const key of Object.keys(value)) deepFreeze(value[key])
  }
  return value
}

/** Stub layout: every element with `data-dbd-id` gets the rect from `rects[id]`. */
export function stubRects(rects, container = { x: 0, y: 0, w: 800, h: 600 }) {
  const toRect = ({ x, y, w, h }) => ({
    x,
    y,
    left: x,
    top: y,
    width: w,
    height: h,
    right: x + w,
    bottom: y + h,
    toJSON() {},
  })
  return vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
    const id = this.getAttribute?.('data-dbd-id')
    if (id && rects[id]) return toRect(rects[id])
    if (this.classList?.contains('dbd-body-inner') || this.hasAttribute?.('data-test-container')) {
      return toRect(container)
    }
    return toRect({ x: 0, y: 0, w: 0, h: 0 })
  })
}
