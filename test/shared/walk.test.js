import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeBoard } from '../../src/shared/normalize.js'
import { blockItems, collectSelectables, walkBlocks } from '../../src/shared/walk.js'

const validDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'boards', 'valid')
const fixture = (name) =>
  normalizeBoard(JSON.parse(readFileSync(join(validDir, name), 'utf8'))).board
const norm = (raw) => normalizeBoard(raw).board

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) deepFreeze(child)
  }
  return value
}

const NESTED = {
  tabs: [
    {
      id: 't1',
      label: 'One',
      blocks: [
        {
          type: 'card',
          id: 'outer',
          title: 'Outer',
          detail: { blocks: [{ type: 'text', id: 'in_detail', text: 'x' }] },
          children: [{ type: 'card', id: 'inner', title: 'Inner' }],
        },
        {
          type: 'columns',
          id: 'cols',
          columns: [
            [{ type: 'text', id: 'c0', text: 'a' }],
            [{ type: 'text', id: 'c1', text: 'b' }],
          ],
        },
        {
          type: 'list',
          id: 'lst',
          items: [
            { text: 'item', id: 'li', detail: { blocks: [{ type: 'divider', id: 'in_item' }] } },
          ],
        },
      ],
    },
    {
      id: 't2',
      label: 'Two',
      blocks: [{ type: 'row', id: 'r', children: [{ type: 'text', id: 'rt', text: 'z' }] }],
    },
  ],
}

describe('walkBlocks', () => {
  it('visits every block depth-first (parents before children) across tabs', () => {
    const order = []
    walkBlocks(norm(NESTED), (b) => void order.push(b.id))
    expect(order).toEqual([
      'outer',
      'inner',
      'in_detail',
      'cols',
      'c0',
      'c1',
      'lst',
      'in_item',
      'r',
      'rt',
    ])
    expect(new Set(order).size).toBe(order.length)
  })

  it('reports tab, parent, path and depth', () => {
    const seen = new Map()
    walkBlocks(norm(NESTED), (b, info) => void seen.set(b.id, info))
    expect(seen.get('outer')).toMatchObject({ parent: null, depth: 0, path: 'tabs[0].blocks[0]' })
    expect(seen.get('outer').tab.id).toBe('t1')
    expect(seen.get('inner')).toMatchObject({ depth: 1, path: 'tabs[0].blocks[0].children[0]' })
    expect(seen.get('inner').parent.id).toBe('outer')
    expect(seen.get('in_detail')).toMatchObject({
      depth: 1,
      path: 'tabs[0].blocks[0].detail.blocks[0]',
    })
    expect(seen.get('c1').path).toBe('tabs[0].blocks[1].columns[1][0]')
    expect(seen.get('in_item')).toMatchObject({
      path: 'tabs[0].blocks[2].items[0].detail.blocks[0]',
    })
    expect(seen.get('in_item').parent.id).toBe('lst')
    expect(seen.get('rt').tab.id).toBe('t2')
  })

  it('info.path always equals the normalized block._path', () => {
    for (const file of readdirSync(validDir)) {
      const board = fixture(file)
      walkBlocks(board, (b, info) => {
        expect(b._path).toBe(info.path)
      })
    }
  })

  it('skips descendants when the visitor returns false', () => {
    const ids = []
    walkBlocks(norm(NESTED), (b) => {
      ids.push(b.id)
      return b.id === 'outer' ? false : undefined
    })
    expect(ids).not.toContain('inner')
    expect(ids).not.toContain('in_detail')
    expect(ids).toContain('c0')
  })

  it('does not mutate a deep-frozen board and tolerates garbage', () => {
    const board = deepFreeze(norm(NESTED))
    let n = 0
    expect(() => walkBlocks(board, () => void n++)).not.toThrow()
    expect(n).toBe(10)
    for (const junk of [
      null,
      undefined,
      5,
      'x',
      [],
      {},
      { tabs: 'no' },
      { tabs: [null, 3, { blocks: 'x' }] },
      { tabs: [{ blocks: [null, 7, 'a', { type: 'card', children: 'oops' }] }] },
    ]) {
      expect(() => walkBlocks(junk, () => {})).not.toThrow()
    }
    expect(() => walkBlocks(board, null)).not.toThrow()
  })

  it('does not loop forever on cyclic structures', () => {
    const card = { type: 'card', id: 'loop', children: [] }
    card.children.push(card)
    let n = 0
    walkBlocks({ tabs: [{ id: 't', blocks: [card] }] }, () => void n++)
    expect(n).toBe(1)
  })
})

describe('blockItems', () => {
  it('lists list items, rows, chips, steps and nodes with kind and path', () => {
    const board = fixture('selectables.json')
    const kinds = new Set()
    walkBlocks(board, (b, info) => {
      for (const it of blockItems(b, info.path)) {
        kinds.add(it.kind)
        expect(it.path.startsWith(info.path)).toBe(true)
        expect(typeof it.item).toBe('object')
      }
    })
    expect([...kinds].sort()).toEqual(['chips', 'list', 'node', 'steps', 'table'])
    expect(blockItems({ type: 'text', text: 'x' })).toEqual([])
    expect(blockItems(null)).toEqual([])
    expect(blockItems({ type: 'list', items: 'bad' })).toEqual([])
  })
})

describe('collectSelectables', () => {
  it('indexes every kind of item that carries a detail, keyed by id', () => {
    const map = collectSelectables(fixture('selectables.json'))
    const kinds = new Map([...map.values()].map((s) => [s.id, s.kind]))
    expect(kinds.get('card_a')).toBe('card')
    expect(kinds.get('list_a')).toBe('list')
    expect(kinds.get('row_b')).toBe('table')
    expect(kinds.get('chip_a')).toBe('chips')
    expect(kinds.get('step_two')).toBe('steps')
    expect(kinds.get('n1')).toBe('node')
    expect(kinds.get('card_s')).toBe('card')
    expect(map.size).toBe(12)
  })

  it('gives title, detail, tone and tab id', () => {
    const map = collectSelectables(fixture('selectables.json'))
    expect(map.get('card_a')).toMatchObject({
      title: 'A card',
      tabId: 'all',
      detail: { title: 'Card detail', meta: 'card' },
    })
    expect(map.get('list_a').title).toBe('List item with detail')
    expect(map.get('row_b').title).toBe('with detail')
    expect(map.get('chip_a').title).toBe('chip A')
    expect(map.get('step_two').title).toBe('Two')
    expect(map.get('n2')).toMatchObject({ title: 'Node 2', tone: 'purple' })
    expect(map.get('card_s').tabId).toBe('second')
    expect(map.get('card_a').tone).toBe('neutral')
    expect('tone' in map.get('list_a')).toBe(false)
  })

  it('skips items without a detail and carries card tone and mono', () => {
    const map = collectSelectables(fixture('module-explorer.json'))
    expect(map.has('asr')).toBe(false)
    expect(map.get('client')).toMatchObject({ kind: 'card', tone: 'teal' })
    expect(map.get('cache')).toMatchObject({ mono: true })
    expect(map.get('jobstore').tone).toBe('amber')
    expect(map.get('server').title).toBe('server.py')
  })

  it('first occurrence wins and detail-less / id-less items are ignored', () => {
    const board = {
      tabs: [
        {
          id: 'a',
          blocks: [
            { type: 'card', id: 'dup', title: 'First', detail: { text: 'x' } },
            { type: 'card', id: 'dup', title: 'Second', detail: { text: 'y' } },
            { type: 'card', title: 'No id', detail: { text: 'z' } },
            { type: 'card', id: 'nodetail', title: 'Plain' },
            { type: 'card', id: 'emptydetail', detail: {} },
            {
              type: 'list',
              items: [
                { text: 'a', id: 'x', detail: { text: 'q' } },
                { text: 'b', detail: { text: 'q' } },
              ],
            },
          ],
        },
      ],
    }
    const map = collectSelectables(board)
    expect([...map.keys()].sort()).toEqual(['dup', 'x'])
    expect(map.get('dup').title).toBe('First')
  })

  it('finds selectable cards nested inside other details and is safe on garbage', () => {
    const map = collectSelectables(
      norm({
        blocks: [
          {
            type: 'card',
            id: 'o',
            detail: { blocks: [{ type: 'card', id: 'deep', title: 'Deep', detail: 'd' }] },
          },
        ],
      }),
    )
    expect(map.has('deep')).toBe(true)
    expect(collectSelectables(null).size).toBe(0)
    expect(
      collectSelectables({
        tabs: [
          {
            id: 'x',
            blocks: [{ type: 'table', rows: [{ cells: [null], id: 'r', detail: { text: 't' } }] }],
          },
        ],
      }).get('r').title,
    ).toBe('')
    expect(() => collectSelectables(deepFreeze(fixture('selectables.json')))).not.toThrow()
  })
})
