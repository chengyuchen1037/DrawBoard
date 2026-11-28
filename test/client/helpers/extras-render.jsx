// Test helper for the "extras" blocks: renders one or more blocks inside the REAL <BoardProvider>
// with a fake host, plus a <Probe/> that exposes the live variables as JSON.
import { vi } from 'vitest'
import { render } from '@testing-library/react'
import './extras-matchers.js'
import { BoardProvider } from '../../../src/client/board/provider.jsx'
import { useBoard } from '../../../src/client/board/context.js'
import {
  ActionsBlock,
  ChoiceBlock,
  InputBlock,
  SliderBlock,
  ToggleBlock,
} from '../../../src/client/board/blocks/controls.jsx'
import { ProgressBlock, StatsBlock, StepsBlock } from '../../../src/client/board/blocks/metrics.jsx'
import { PlayerBlock } from '../../../src/client/board/blocks/player.jsx'
import { ChartBlock } from '../../../src/client/board/blocks/chart.jsx'

// (diagram is registered by its own test: `COMPONENTS.diagram = DiagramBlock`)
export const COMPONENTS = {
  slider: SliderBlock,
  toggle: ToggleBlock,
  choice: ChoiceBlock,
  input: InputBlock,
  actions: ActionsBlock,
  stats: StatsBlock,
  progress: ProgressBlock,
  steps: StepsBlock,
  player: PlayerBlock,
  chart: ChartBlock,
}

/** A text block used to observe expressions: renders `b.text(block.text)`. */
function ExprText({ block }) {
  const b = useBoard()
  return <p data-testid={block.testid ?? 'expr'}>{b.text(block.text)}</p>
}
COMPONENTS.expr = ExprText

/** Shows the current variables (and selection) as JSON so tests can assert on them. */
export function Probe() {
  const b = useBoard()
  return (
    <>
      <span hidden data-testid="dbd-vars">
        {JSON.stringify(b.vars)}
      </span>
      <span hidden data-testid="dbd-selected">
        {b.selected}
      </span>
    </>
  )
}

function Render({ block }) {
  const Component = COMPONENTS[block.type]
  return Component ? (
    <div className="dbd-block" data-dbd-id={block.id} data-dbd-type={block.type}>
      <Component block={block} />
    </div>
  ) : null
}

/** A normalized-ish board with one tab holding `blocks`. */
export function makeBoard(blocks, extra = {}) {
  return {
    v: 1,
    accent: 'brand',
    detail: 'bottom',
    animate: true,
    state: {},
    tabs: [{ id: 'main', label: 'Main', blocks, links: [] }],
    ...extra,
  }
}

/** A fake host; every function is a fresh spy. `t` echoes the key (blocks fall back to English). */
export function makeHost(overrides = {}) {
  return {
    t: (key) => key,
    sendPrompt: vi.fn(async () => ({ ok: true })),
    draftPrompt: vi.fn(),
    ...overrides,
  }
}

/**
 * Render blocks (objects with `type`) inside <BoardProvider>.
 * @param {any | any[]} blocks
 * @param {{ state?: object, host?: object, board?: object, variant?: string }} [options]
 */
export function renderBlocks(blocks, options = {}) {
  const list = Array.isArray(blocks) ? blocks : [blocks]
  const host = makeHost(options.host)
  const board = options.board ?? makeBoard(list, { state: options.state ?? {} })
  const result = render(
    <BoardProvider board={board} host={host} variant={options.variant ?? 'live'}>
      <div className="dbd-root" data-motion="on">
        {list.map((block, index) => (
          <Render key={block.id ?? index} block={block} />
        ))}
        <Probe />
      </div>
    </BoardProvider>,
  )
  const vars = () => JSON.parse(result.getByTestId('dbd-vars').textContent || '{}')
  return { ...result, host, board, vars }
}

/** Make `prefers-reduced-motion: reduce` match (call `vi.unstubAllGlobals()` afterwards). */
export function stubReducedMotion(reduce = true) {
  vi.stubGlobal('matchMedia', (query) => ({
    matches: reduce && /prefers-reduced-motion/.test(query),
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }))
}
