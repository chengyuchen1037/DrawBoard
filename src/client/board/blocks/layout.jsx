// Layout blocks: stack, row, grid, columns. They only arrange children (through RenderBlocks);
// all sizing lives in the stylesheet, driven by data attributes and a few CSS variables.
import { useBoard } from '../context.js'
import { RenderBlocks } from '../registry.js'

const GAPS = ['sm', 'md', 'lg']
const ALIGNS = ['start', 'center', 'end', 'stretch']
const JUSTIFIES = ['start', 'center', 'end', 'between']

const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback)

/** Vertical stack. */
export function StackBlock({ block }) {
  return (
    <div
      className="dbd-stack"
      data-gap={pick(block.gap, GAPS, 'md')}
      data-align={pick(block.align, ALIGNS, 'stretch')}
    >
      <RenderBlocks blocks={block.children} />
    </div>
  )
}

/** Horizontal flow: children share the width by `grow` and wrap under ~160 px. */
export function RowBlock({ block }) {
  return (
    <div
      className="dbd-hstack"
      data-gap={pick(block.gap, GAPS, 'md')}
      data-align={pick(block.align, ALIGNS, 'stretch')}
      data-justify={pick(block.justify, JUSTIFIES, 'start')}
      data-wrap={block.wrap === false ? 'false' : 'true'}
    >
      <RenderBlocks blocks={block.children} />
    </div>
  )
}

/** Grid with N equal columns, or as many columns as fit `min` px ("auto"). */
export function GridBlock({ block }) {
  const b = useBoard()
  const cols =
    Number.isInteger(block.cols) && block.cols >= 1 && block.cols <= 6 ? block.cols : 'auto'
  const min = Math.min(600, Math.max(120, b.num(block.min, 200)))
  return (
    <div
      className="dbd-grid"
      data-gap={pick(block.gap, GAPS, 'md')}
      data-cols={cols}
      style={{ '--dbd-min': `${min}px` }}
    >
      <RenderBlocks blocks={block.children} />
    </div>
  )
}

/**
 * Independent vertical stacks side by side (top-aligned). `weights` become `fr` tracks,
 * normalized so they always fill the width; below ~560 px the board collapses to one column.
 */
export function ColumnsBlock({ block }) {
  const columns = Array.isArray(block.columns) ? block.columns.filter(Array.isArray) : []
  const raw = columns.map((_, index) => {
    const weight = Array.isArray(block.weights) ? block.weights[index] : undefined
    return typeof weight === 'number' && Number.isFinite(weight) && weight > 0 ? weight : 1
  })
  const total = raw.reduce((sum, weight) => sum + weight, 0) || 1
  const template = raw.map((weight) => `minmax(0, ${(weight / total).toFixed(4)}fr)`).join(' ')
  return (
    <div
      className="dbd-columns"
      data-gap={pick(block.gap, GAPS, 'md')}
      data-count={columns.length}
      style={{ '--dbd-cols': template }}
    >
      {columns.map((blocks, index) => (
        <div className="dbd-column" key={index}>
          <RenderBlocks blocks={blocks} />
        </div>
      ))}
    </div>
  )
}
