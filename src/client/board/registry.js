// type → component map and <RenderBlock/>: the one place that turns a normalized block into UI.
// (A plain .js file: elements are created with createElement; blocks themselves are .jsx.)
import { Component, createElement } from 'react'
import { useBoard } from './context.js'
import { ColumnsBlock, GridBlock, RowBlock, StackBlock } from './blocks/layout.jsx'
import { CardBlock } from './blocks/card.jsx'
import {
  CalloutBlock,
  ChipsBlock,
  CodeBlock,
  DividerBlock,
  HeadingBlock,
  KvBlock,
  ListBlock,
  TableBlock,
  TextBlock,
} from './blocks/content.jsx'
import { ProgressBlock, StatsBlock, StepsBlock } from './blocks/metrics.jsx'
import { PlayerBlock } from './blocks/player.jsx'
import { ChartBlock } from './blocks/chart.jsx'
import { DiagramBlock } from './blocks/diagram.jsx'
import {
  ActionsBlock,
  ChoiceBlock,
  InputBlock,
  SliderBlock,
  ToggleBlock,
} from './blocks/controls.jsx'
import { HtmlBlock } from './blocks/html.jsx'

/**
 * Block type → component. Every component is `function XBlock({ block })` and talks to the
 * board only through `useBoard()`. (Deliberately a plain object: tests may register extras.)
 * @type {Record<string, (props: { block: any }) => any>}
 */
export const BLOCKS = {
  stack: StackBlock,
  row: RowBlock,
  grid: GridBlock,
  columns: ColumnsBlock,
  card: CardBlock,
  text: TextBlock,
  heading: HeadingBlock,
  kv: KvBlock,
  list: ListBlock,
  table: TableBlock,
  code: CodeBlock,
  stats: StatsBlock,
  progress: ProgressBlock,
  chips: ChipsBlock,
  callout: CalloutBlock,
  divider: DividerBlock,
  steps: StepsBlock,
  player: PlayerBlock,
  chart: ChartBlock,
  diagram: DiagramBlock,
  html: HtmlBlock,
  slider: SliderBlock,
  toggle: ToggleBlock,
  choice: ChoiceBlock,
  input: InputBlock,
  actions: ActionsBlock,
}

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key)

/** The small inline notice that replaces a block that crashed (or has an unknown type). */
function BlockNotice({ text, failed }) {
  return createElement(
    'div',
    { className: 'dbd-block-error', role: 'note', 'data-dbd-error': failed ? 'crash' : 'unknown' },
    createElement('span', { className: 'dbd-block-error-icon', 'aria-hidden': 'true' }, '!'),
    createElement('span', null, text),
  )
}

/** Isolates failures: one broken block must never blank the whole board. */
class BlockBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    try {
      this.props.onError?.(error)
    } catch {
      // reporting must not throw
    }
  }

  componentDidUpdate(previous) {
    // A different block (e.g. the board was replaced) gets a fresh chance to render.
    if (this.state.failed && previous.block !== this.props.block) this.setState({ failed: false })
  }

  render() {
    if (this.state.failed) {
      return createElement(BlockNotice, { text: this.props.t('block.error'), failed: true })
    }
    return this.props.children
  }
}

/** Layout hints that belong on the wrapper (the flex/grid item), not on the block itself. */
function wrapperStyle(block, index) {
  let style
  if (typeof block.grow === 'number' && Number.isFinite(block.grow) && block.grow !== 1) {
    // grow 0 = natural width (no share of the free space, no 160 px minimum)
    style =
      block.grow === 0
        ? { '--dbd-grow': 0, '--dbd-basis': 'auto', '--dbd-minw': '0px' }
        : { '--dbd-grow': block.grow }
  }
  if (Number.isInteger(block.span) && block.span > 1) {
    style = { ...style, '--dbd-span': Math.min(block.span, 6) }
  }
  if (Number.isInteger(index) && index >= 0) {
    style = { ...style, '--dbd-i': Math.min(index, 12) }
  }
  return style
}

/**
 * Render one block: evaluates `when`, wraps it in `<div class="dbd-block" data-dbd-id
 * data-dbd-type>` (the anchor for links and tests) and isolates failures.
 * @param {{ block: any, index?: number }} props  `index` staggers the entrance animation
 */
export function RenderBlock({ block, index }) {
  const b = useBoard()
  if (block === null || typeof block !== 'object') return null
  if (block.when !== undefined && block.when !== null && !b.bool(block.when, true)) return null

  const type = typeof block.type === 'string' ? block.type : ''
  const Block = hasOwn(BLOCKS, type) ? BLOCKS[type] : undefined
  const props = { className: 'dbd-block', 'data-dbd-id': block.id, 'data-dbd-type': type }
  const style = wrapperStyle(block, index)
  if (style) props.style = style

  return createElement(
    'div',
    props,
    Block
      ? createElement(BlockBoundary, { block, t: b.t }, createElement(Block, { block }))
      : createElement(BlockNotice, { text: b.t('block.unknown', { type }), failed: false }),
  )
}

/**
 * Render a list of blocks (children of a layout block, a card or a detail) with staggered
 * entrance indexes.
 * @param {{ blocks: any[] | undefined }} props
 */
export function RenderBlocks({ blocks }) {
  if (!Array.isArray(blocks)) return null
  return blocks.map((block, index) =>
    createElement(RenderBlock, {
      key: block && typeof block.id === 'string' ? block.id : index,
      block,
      index,
    }),
  )
}
