import { describe, expect, it } from 'vitest'
import {
  DESCRIPTION,
  OUTPUT_SCHEMA,
  PARAMETERS,
  TOOL_NAME,
  createDrawBoardTool,
  renderResult,
  summarizeStats,
} from '../../src/host/tool.js'
import { DEFAULT_CONFIG, resolveConfig } from '../../src/host/config.js'
import { checkSupportedSchema } from '../helpers/dsh-json-schema.js'

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) deepFreeze(child)
  }
  return value
}

const tool = createDrawBoardTool(DEFAULT_CONFIG)

const SIMPLE = {
  title: 'Demo',
  tabs: [
    {
      label: 'Overview',
      blocks: [
        { type: 'card', id: 'a', title: 'A', detail: 'about A' },
        { type: 'card', id: 'b', title: 'B' },
      ],
      links: [{ from: 'a', to: 'b', animated: true }],
    },
  ],
}

describe('tool definition', () => {
  it('has the documented name and the fields the registry requires', () => {
    expect(tool.name).toBe('draw_board')
    expect(TOOL_NAME).toBe('draw_board')
    expect(typeof tool.description).toBe('string')
    expect(typeof tool.execute).toBe('function')
    expect(typeof tool.output.render).toBe('function')
    expect(tool.isConcurrencySafe({})).toBe(true)
  })

  it('uses only the JSON-Schema subset DSH supports', () => {
    expect(checkSupportedSchema(PARAMETERS, 'parameters')).toEqual([])
    expect(checkSupportedSchema(OUTPUT_SCHEMA, 'output')).toEqual([])
    expect(PARAMETERS.type).toBe('object')
  })

  it('keeps the model-facing description short and points at the skill', () => {
    expect(DESCRIPTION.length).toBeLessThan(2400)
    expect(DESCRIPTION).toContain('`drawboard` skill')
    expect(DESCRIPTION).toContain('draw')
  })
})

describe('execute', () => {
  it('accepts a valid board and returns stats', async () => {
    const value = await tool.execute(deepFreeze(structuredClone(SIMPLE)), {})
    expect(value.ok).toBe(true)
    expect(value.title).toBe('Demo')
    expect(value.stats.tabs).toBe(1)
    expect(value.stats.blocks).toBe(2)
    expect(Array.isArray(value.warnings)).toBe(true)
    // the schema the registry will validate the value against
    expect(value).toEqual(expect.objectContaining({ ok: true, title: 'Demo' }))
  })

  it('returns the board id when one was given', async () => {
    const value = await tool.execute({ ...SIMPLE, id: 'arch' }, {})
    expect(value.id).toBe('arch')
  })

  it('rejects an unusable board with an actionable list of problems', async () => {
    await expect(tool.execute({ title: 'No content' }, {})).rejects.toThrow(/rejected the board/)
    await expect(
      tool.execute({ blocks: [{ type: 'definitely-not-a-block' }] }, {}),
    ).rejects.toThrow(/blocks\[0\]/)
    await expect(tool.execute({ blocks: [{ type: 'nope' }] }, {})).rejects.toThrow(/drawboard/)
  })

  it('accepts a board passed as a JSON string', async () => {
    const value = await tool.execute(JSON.stringify(SIMPLE), {})
    expect(value.ok).toBe(true)
  })

  it('honours allowHtml=false', async () => {
    const strict = createDrawBoardTool({ ...DEFAULT_CONFIG, allowHtml: false })
    const board = { blocks: [{ type: 'html', html: '<b>hi</b>' }] }
    await expect(strict.execute(board, {})).rejects.toThrow(/html/i)
    const lenient = createDrawBoardTool({ ...DEFAULT_CONFIG, allowHtml: true })
    await expect(lenient.execute(board, {})).resolves.toMatchObject({ ok: true })
  })

  it('rejects html blocks under the default configuration', async () => {
    const board = { blocks: [{ type: 'html', html: '<b>hi</b>' }] }
    for (const config of [DEFAULT_CONFIG, resolveConfig(undefined), resolveConfig({})]) {
      await expect(createDrawBoardTool(config).execute(board, {})).rejects.toThrow(
        /html blocks are disabled/,
      )
    }
    // nested inside a tab, too
    const nested = { tabs: [{ label: 'T', blocks: board.blocks }] }
    await expect(tool.execute(nested, {})).rejects.toThrow(/html blocks are disabled/)
  })

  it('accepts html blocks once the operator sets allowHtml to true (or "true")', async () => {
    const board = { blocks: [{ type: 'html', html: '<b>hi</b>' }] }
    for (const allowHtml of [true, 'true']) {
      const enabled = createDrawBoardTool(resolveConfig({ allowHtml }))
      await expect(enabled.execute(board, {})).resolves.toMatchObject({ ok: true })
    }
    // a YAML typo leaves html off
    const typo = createDrawBoardTool(resolveConfig({ allowHtml: 'off' }))
    await expect(typo.execute(board, {})).rejects.toThrow(/html blocks are disabled/)
  })

  it('honours maxBlocks', async () => {
    const small = createDrawBoardTool({ ...DEFAULT_CONFIG, maxBlocks: 10 })
    const blocks = Array.from({ length: 12 }, (_, i) => ({ type: 'text', text: `t${i}` }))
    await expect(small.execute({ blocks }, {})).rejects.toThrow(/rejected the board/)
  })

  it('surfaces warnings but still succeeds', async () => {
    const value = await tool.execute(
      { blocks: [{ type: 'card', title: 'X', tone: 'chartreuse', mystery: 1 }] },
      {},
    )
    expect(value.ok).toBe(true)
    expect(value.warningCount).toBeGreaterThan(0)
    expect(value.warnings.length).toBeLessThanOrEqual(8)
    for (const line of value.warnings) expect(line.length).toBeLessThanOrEqual(220)
  })

  it('observes an already-aborted signal', async () => {
    const controller = new AbortController()
    controller.abort(new Error('stop'))
    await expect(tool.execute(SIMPLE, { signal: controller.signal })).rejects.toThrow('stop')
  })
})

describe('result rendering', () => {
  it('summarizes counts compactly', () => {
    expect(summarizeStats({ tabs: 1, blocks: 1 })).toBe('1 tab, 1 block')
    expect(
      summarizeStats({
        tabs: 3,
        blocks: 24,
        nodes: 6,
        links: 2,
        edges: 4,
        controls: 1,
        actions: 2,
      }),
    ).toBe('3 tabs, 24 blocks, 6 diagram nodes, 6 links, 1 control, 2 actions')
    expect(summarizeStats({})).toBe('')
  })

  it('tells the model how interactions come back and not to restate the board', async () => {
    const value = await tool.execute(SIMPLE, {})
    const [{ type, text }] = tool.output.render(SIMPLE, value)
    expect(type).toBe('text')
    expect(text).toMatch(/^Board "Demo" displayed \(/)
    expect(text).toMatch(/next message/)
    expect(text).toMatch(/Don't restate/)
  })

  it('lists warnings in the result text, truncating long lists', () => {
    const text = renderResult({
      title: '',
      stats: { blocks: 1 },
      warnings: ['a: one', 'b: two'],
      warningCount: 5,
    })
    expect(text).toContain('Warnings (5, rendered anyway): a: one; b: two; …')
    expect(text.startsWith('Board displayed')).toBe(true)
  })

  it('persists lossless presentation metadata for the Client', async () => {
    const value = await tool.execute(SIMPLE, {})
    const meta = tool.output.presentationMeta(SIMPLE, value)
    expect(meta.drawboard).toBe(1)
    expect(JSON.parse(JSON.stringify(meta))).toEqual(meta)
  })
})
