import { describe, expect, it } from 'vitest'
import { formatIssues, normalizeBoard } from '../../src/shared/normalize.js'
import { blockItems, walkBlocks } from '../../src/shared/walk.js'
import { BLOCK_TYPES, LIMITS } from '../../src/shared/limits.js'
import {
  blk,
  deepFreeze,
  errorsOf,
  has,
  norm,
  one,
  readJson,
  validFiles,
  warnsOf,
} from '../fixtures/norm-helpers.js'

/** Every element id (blocks, items, rows, nodes) of a normalized board. */
function allIds(board) {
  const ids = []
  walkBlocks(board, (b, info) => {
    ids.push(b.id)
    for (const { item } of blockItems(b, info.path)) if (item.id) ids.push(item.id)
  })
  return ids
}

describe('expressions and variables', () => {
  it('reports expression syntax errors as warnings and keeps the string', () => {
    const r = one({ type: 'text', text: 'a {{ 1 + }} b' })
    expect(r.board.tabs[0].blocks[0].text).toBe('a {{ 1 + }} b')
    expect(has(r, 'warn', 'blocks[0].text', 'expression error')).toBe(true)
    expect(
      has(one({ type: 'text', text: 'open {{ x' }), 'warn', 'blocks[0].text', 'expression error'),
    ).toBe(true)
  })

  it('warns about undeclared variables (once per name) and not about declared ones', () => {
    const r = norm({
      blocks: [
        { type: 'text', text: '{{ foo }}' },
        { type: 'text', text: '{{ foo + 1 }}' },
        { type: 'text', text: '{{ foo }} {{ bar }}' },
      ],
    })
    const unknown = warnsOf(r).filter((i) => i.message.includes('unknown variable'))
    expect(unknown.map((i) => i.message.match(/"(\w+)"/)[1]).sort()).toEqual(['bar', 'foo'])
    expect(unknown.find((i) => i.message.includes('"foo"')).message).toContain('and 2 more places')
    expect(unknown[0].message).toContain('declare it in "state"')
    expect(
      warnsOf(norm({ state: { foo: 1 }, blocks: [{ type: 'text', text: '{{ foo }}' }] })),
    ).toEqual([])
  })

  it('treats control ids (even defined later), set keys, chip sets and reserved names as declared', () => {
    const later = norm({
      blocks: [
        { type: 'text', text: '{{ n * 2 }}' },
        { type: 'slider', id: 'n' },
      ],
    })
    expect(later.issues).toEqual([])
    const viaAction = norm({
      blocks: [
        { type: 'actions', items: [{ label: 'a', set: { y: 1 } }] },
        { type: 'text', text: '{{ y }}' },
      ],
    })
    expect(viaAction.issues).toEqual([])
    const viaChip = norm({
      blocks: [
        { type: 'chips', items: [{ label: 'a', set: { z: 'q' } }] },
        { type: 'text', text: '{{ z }}' },
      ],
    })
    expect(viaChip.issues).toEqual([])
    const reserved = norm({
      blocks: [{ type: 'text', text: '{{ selected }} {{ tab }} {{ tabIndex }}' }],
    })
    expect(reserved.issues).toEqual([])
    const fns = norm({
      state: { x: 1.234 },
      blocks: [{ type: 'text', text: '{{ sum(1, 2) + round(x, 1) + max(x, 2) }}' }],
    })
    expect(fns.issues).toEqual([])
  })

  it('checks every dynamic field: titles, when, highlight, stats values, chart data, action text', () => {
    const r = norm({
      blocks: [
        { type: 'card', title: '{{ a }}', when: '{{ b > 1 }}', highlight: '{{ c }}' },
        { type: 'stats', items: [{ label: 'x', value: '{{ d }}' }] },
        { type: 'chart', series: [{ data: ['{{ e }}'] }] },
        { type: 'actions', items: [{ label: 'go', send: '{{ f }}' }] },
        { type: 'progress', value: '{{ g }}' },
      ],
    })
    const names = warnsOf(r)
      .map((i) => i.message.match(/variable "(\w+)"/)?.[1])
      .filter(Boolean)
      .sort()
    expect(names).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g'])
  })

  it('wraps bare expressions in boolean fields; understands constants', () => {
    const w = one({ type: 'text', text: 'x', when: 'step > 1' }, { state: { step: 0 } })
    expect(w.board.tabs[0].blocks[0].when).toBe('{{ step > 1 }}')
    expect(has(w, 'warn', 'blocks[0].when', 'treated as the expression')).toBe(true)
    expect('when' in blk({ type: 'text', text: 'x', when: true })).toBe(false)
    expect('when' in blk({ type: 'text', text: 'x', when: 'true' })).toBe(false)
    expect('when' in blk({ type: 'text', text: 'x', when: '' })).toBe(false)
    const hidden = one({ type: 'text', text: 'x', when: 'false' })
    expect(hidden.board.tabs[0].blocks[0].when).toBe(false)
    expect(has(hidden, 'warn', 'blocks[0].when', 'constant false')).toBe(true)
    const junk = one({ type: 'text', text: 'x', when: 'show if ready' })
    expect('when' in junk.board.tabs[0].blocks[0]).toBe(false)
    expect(has(junk, 'warn', 'blocks[0].when', 'could not read')).toBe(true)
    expect(blk({ type: 'text', text: 'x', visible: '{{ a }}' }, { state: { a: 1 } }).when).toBe(
      '{{ a }}',
    )
  })

  it('keeps dynamic strings verbatim and trims / cleans static ones', () => {
    expect(blk({ type: 'text', text: '  {{ a }}  ' }, { state: { a: 1 } }).text).toBe('  {{ a }}  ')
    expect(blk({ type: 'text', text: '   hi   ' }).text).toBe('hi')
    expect(blk({ type: 'card', title: 'a\nb\tc' }).title).toBe('a b c')
    expect(blk({ type: 'text', text: 'a\nb' }).text).toBe('a\nb')
    expect(blk({ type: 'card', title: 'x\u0007y\u202ez' }).title).toBe('xyz')
    expect(blk({ type: 'card', title: 'T'.repeat(300) }).title).toHaveLength(LIMITS.cardTitle)
    const clipped = one({ type: 'card', title: 'T'.repeat(300) })
    expect(has(clipped, 'warn', 'blocks[0].title', 'clipped')).toBe(true)
    expect(
      blk({ type: 'card', title: `${'{{ x }}'.repeat(60)}` }, { state: { x: 1 } }).title,
    ).toHaveLength(LIMITS.cardTitle)
  })
})

describe('error classes (fixtures)', () => {
  const expectations = readJson('invalid', 'expectations.json')

  it.each(Object.entries(expectations))('%s is rejected with the expected error', (file, list) => {
    const r = norm(readJson('invalid', file), list[0].options)
    expect(r.board).toBeNull()
    for (const want of list) {
      const found = errorsOf(r).find(
        (e) => e.path === want.path && e.message.includes(want.message),
      )
      expect(
        found,
        `${file}: ${want.path} / ${want.message} in ${JSON.stringify(errorsOf(r).map((e) => [e.path, e.message]))}`,
      ).toBeTruthy()
    }
  })

  it('the html fixture is accepted only when html is allowed', () => {
    expect(
      norm(readJson('invalid', 'html-disabled.json'), { allowHtml: true }).board,
    ).not.toBeNull()
    expect(norm(readJson('invalid', 'html-disabled.json')).board).toBeNull()
  })

  it('collects several independent errors in one pass', () => {
    const r = norm({
      blocks: [
        { type: 'nope' },
        { type: 'slider' },
        { type: 'columns' },
        { type: 'player', id: 'p' },
        { type: 'choice', id: 'c' },
      ],
    })
    expect(errorsOf(r).length).toBeGreaterThanOrEqual(5)
    expect(r.board).toBeNull()
  })
})

describe('warning classes', () => {
  it('unknown and aliased tones, unknown icons', () => {
    const r = one({ type: 'card', tone: 'chartreuse', icon: 'sparkles' })
    expect(r.board.tabs[0].blocks[0].tone).toBe('neutral')
    expect('icon' in r.board.tabs[0].blocks[0]).toBe(false)
    expect(has(r, 'warn', 'blocks[0].tone', 'unknown tone')).toBe(true)
    expect(has(r, 'warn', 'blocks[0].icon', 'unknown icon')).toBe(true)
    const y = one({ type: 'card', tone: 'yellow' })
    expect(y.board.tabs[0].blocks[0].tone).toBe('amber')
    expect(has(y, 'warn', 'blocks[0].tone', 'read as "amber"')).toBe(true)
    for (const t of [
      'ok',
      'success',
      'warn',
      'warning',
      'error',
      'danger',
      'info',
      'tip',
      'muted',
    ]) {
      expect(one({ type: 'card', tone: t }).issues, t).toEqual([])
    }
    expect(one({ type: 'card', icon: '🙂' }).issues).toEqual([])
    expect(one({ type: 'card', icon: 'GEAR' }).board.tabs[0].blocks[0].icon).toBe('gear')
  })

  it('numeric and boolean strings are accepted with one warning per field', () => {
    const r = norm({
      blocks: [
        { type: 'slider', id: 'a', max: '10' },
        { type: 'slider', id: 'b', max: '20' },
        { type: 'toggle', id: 't', value: 'false' },
        { type: 'card', compact: 'yes' },
      ],
    })
    expect(r.board.tabs[0].blocks[0].max).toBe(10)
    expect(r.board.tabs[0].blocks[1].max).toBe(20)
    expect(r.board.tabs[0].blocks[3].compact).toBe(true)
    expect(warnsOf(r).filter((i) => i.message.includes('read as the number'))).toHaveLength(1)
    expect(
      warnsOf(r).filter((i) => i.message.includes('use a JSON boolean')).length,
    ).toBeGreaterThanOrEqual(1)
    const bad = one({ type: 'slider', id: 'a', max: 'lots' })
    expect(bad.board.tabs[0].blocks[0].max).toBe(100)
    expect(has(bad, 'warn', 'blocks[0].max', 'expected a number')).toBe(true)
  })

  it('nested JSON given as text is parsed (array and object fields)', () => {
    const r = one({
      type: 'stack',
      children:
        '[{"type":"table","columns":"[\\"a\\",\\"b\\"]","rows":"[[1,2]]"},{"type":"kv","items":"{\\"k\\": \\"v\\"}"}]',
    })
    const stack = r.board.tabs[0].blocks[0]
    expect(stack.children[0].columns.map((c) => c.label)).toEqual(['a', 'b'])
    expect(stack.children[0].rows[0].cells).toEqual([1, 2])
    expect(stack.children[1].items).toEqual([{ k: 'k', v: 'v', mono: false }])
    expect(warnsOf(r).some((i) => i.message.includes('JSON string'))).toBe(true)
    const tabs = norm({ tabs: '[{"label":"A","blocks":"[{\\"type\\":\\"divider\\"}]"}]' })
    expect(tabs.board.tabs[0].blocks).toHaveLength(1)
    // expressions that merely start with a brace or bracket are not JSON
    expect(blk({ type: 'text', text: '{{ x }}' }, { state: { x: 1 } }).text).toBe('{{ x }}')
    expect(blk({ type: 'text', text: '[link](https://example.com) text' }).text).toBe(
      '[link](https://example.com) text',
    )
  })

  it('wraps a single object where a list is expected', () => {
    const r = one({ type: 'stack', children: { type: 'divider' } })
    expect(r.board.tabs[0].blocks[0].children).toHaveLength(1)
    expect(has(r, 'warn', 'blocks[0].children', 'wrapped it in a list')).toBe(true)
    expect(norm({ blocks: { type: 'divider' } }).board.tabs[0].blocks).toHaveLength(1)
  })

  it('points out obviously misspelt fields: once per block type, five at most', () => {
    const dist = (r) => warnsOf(r).filter((i) => i.message.includes('did you mean'))
    const r = norm({
      blocks: [
        { type: 'card', subtitel: 'a' },
        { type: 'card', subtitel: 'b' },
      ],
    })
    expect(dist(r)).toHaveLength(1)
    expect(dist(r)[0].path).toBe('blocks[0].subtitel')
    expect(dist(r)[0].message).toContain('"subtitle"')
    const many = norm({
      blocks: [
        { type: 'card', titel: 'x' },
        { type: 'text', text: 'x', texts: 'y' },
        { type: 'heading', text: 'x', levl: 2 },
        { type: 'callout', text: 'x', titel: 'y' },
        { type: 'kv', items: { a: 1 }, colz: 2 },
        { type: 'code', code: 'x', wrapp: true },
        { type: 'divider', lable: 'x' },
      ],
    })
    expect(dist(many)).toHaveLength(5)
    // unknown but unrelated fields are dropped silently
    expect(
      norm({ blocks: [{ type: 'card', zebra: 1, flavour: 'x', whatever: [1] }] }).issues,
    ).toEqual([])
  })

  it('field names match case-insensitively and ignore - and _', () => {
    const c = blk({ type: 'card', Title: 'T', badge_tone: 'red', badge: 'b', 'sub-title': 'S' })
    expect(c).toMatchObject({ title: 'T', badgeTone: 'red', subtitle: 'S' })
    expect(one({ TYPE: 'card', Title: 'x' }).issues).toEqual([])
  })

  it('reports unknown enum values and wrong types without failing', () => {
    const r = one({
      type: 'stack',
      gap: 'huge',
      align: 'diagonal',
      children: [{ type: 'divider' }],
    })
    expect(r.board.tabs[0].blocks[0]).toMatchObject({ gap: 'md', align: 'stretch' })
    expect(has(r, 'warn', 'blocks[0].gap', 'unknown value')).toBe(true)
    const t = one({ type: 'card', title: { nested: 1 }, text: 5, badge: true })
    expect(t.board.tabs[0].blocks[0]).toMatchObject({ text: '5', badge: 'true' })
    expect('title' in t.board.tabs[0].blocks[0]).toBe(false)
    expect(has(t, 'warn', 'blocks[0].title', 'expected text')).toBe(true)
  })
})

describe('ids and paths', () => {
  it('auto ids are b1, b2, … in document order and never collide with explicit ids', () => {
    const b = norm({
      blocks: [
        { type: 'divider' },
        { type: 'divider', id: 'b2' },
        { type: 'divider' },
        { type: 'divider', id: 'b4' },
        { type: 'divider' },
      ],
    }).board
    expect(b.tabs[0].blocks.map((x) => x.id)).toEqual(['b1', 'b2', 'b3', 'b4', 'b5'])
  })

  it('every id on the board is unique (blocks, nested blocks, items)', () => {
    for (const file of validFiles) {
      const ids = allIds(norm(readJson('valid', file), { allowHtml: true }).board)
      expect(new Set(ids).size, file).toBe(ids.length)
    }
  })

  it('items with a detail always get an id (s1, s2, …); items without keep only explicit ids', () => {
    const b = norm({
      blocks: [
        {
          type: 'list',
          items: [
            'plain',
            { text: 'with', detail: 'd' },
            { text: 'explicit', id: 'keep' },
            { text: 'also', detail: 'd2' },
            { text: 's1 taken', id: 's1', detail: 'd3' },
          ],
        },
      ],
    }).board.tabs[0].blocks[0]
    expect(b.items[0]).toEqual({ text: 'plain' })
    expect(b.items[1].id).toBe('s2')
    expect(b.items[2]).toEqual({ text: 'explicit', id: 'keep' })
    expect(b.items[3].id).toBe('s3')
    expect(b.items[4].id).toBe('s1')
  })

  it('assigns _path relative to the normalized board', () => {
    const b = norm({
      tabs: [
        {
          label: 'A',
          blocks: [
            { type: 'divider' },
            {
              type: 'card',
              id: 'c',
              children: [{ type: 'divider' }, { type: 'divider' }],
              detail: { blocks: [{ type: 'divider' }] },
            },
          ],
        },
      ],
    }).board
    const card = b.tabs[0].blocks[1]
    expect(b.tabs[0].blocks[0]._path).toBe('tabs[0].blocks[0]')
    expect(card._path).toBe('tabs[0].blocks[1]')
    expect(card.children[1]._path).toBe('tabs[0].blocks[1].children[1]')
    expect(card.detail.blocks[0]._path).toBe('tabs[0].blocks[1].detail.blocks[0]')
    const single = norm({
      blocks: [{ type: 'columns', columns: [[{ type: 'divider' }], [{ type: 'divider' }]] }],
    }).board
    expect(single.tabs[0].blocks[0].columns[1][0]._path).toBe('tabs[0].blocks[0].columns[1][0]')
  })

  it('sanitizes invalid ids consistently, including references to them', () => {
    const r = norm({
      blocks: [
        { type: 'card', id: 'My Card', title: 'a' },
        { type: 'card', id: '服务器', title: 'b' },
        { type: 'card', id: 7, title: 'c' },
        { type: 'card', id: 'x'.repeat(100), title: 'd' },
      ],
      links: [{ from: 'My Card', to: '服务器' }],
    })
    const ids = r.board.tabs[0].blocks.map((b) => b.id)
    expect(ids[0]).toBe('My_Card')
    expect(ids[1]).toMatch(/^[A-Za-z0-9_.:-]{1,64}$/)
    expect(ids[1]).not.toBe('服务器')
    expect(ids[2]).toBe('7')
    expect(ids[3]).toHaveLength(64)
    expect(r.board.tabs[0].links).toEqual([
      {
        from: 'My_Card',
        to: ids[1],
        style: 'solid',
        animated: false,
        arrow: 'end',
        curve: 'smooth',
      },
    ])
    expect(has(r, 'warn', 'blocks[0].id', 'characters outside')).toBe(true)
    expect(
      norm({
        blocks: [
          { type: 'card', id: '服务器' },
          { type: 'card', id: '数据库' },
        ],
      }).board,
    ).not.toBeNull()
  })

  it('reports duplicate ids across tabs and nesting levels', () => {
    const r = norm({
      tabs: [
        { label: 'A', blocks: [{ type: 'card', id: 'x', children: [{ type: 'card', id: 'y' }] }] },
        { label: 'B', blocks: [{ type: 'list', items: [{ text: 'a', id: 'y' }] }] },
      ],
    })
    expect(r.board).toBeNull()
    expect(has(r, 'error', 'tabs[1].blocks[0].items[0].id', 'duplicate id "y"')).toBe(true)
    expect(errorsOf(r)[0].message).toContain('first used at tabs[0].blocks[0].children[0]')
  })
})

describe('selection', () => {
  const cards = (extra = {}) => [
    { type: 'card', id: 'a', title: 'A', detail: 'da', ...extra.a },
    { type: 'card', id: 'b', title: 'B', detail: 'db', ...extra.b },
  ]

  it('uses the card flagged selected as tab.selected, and syncs card.selected', () => {
    const b = norm({ tabs: [{ label: 'T', blocks: cards({ b: { selected: true } }) }] }).board
    expect(b.tabs[0].selected).toBe('b')
    expect(b.tabs[0].blocks.map((c) => c.selected)).toEqual([false, true])
  })

  it('an explicit tab.selected wins over flags; the first flag wins among several', () => {
    const exp = norm({
      tabs: [{ label: 'T', selected: 'a', blocks: cards({ b: { selected: true } }) }],
    })
    expect(exp.board.tabs[0].selected).toBe('a')
    expect(exp.board.tabs[0].blocks.map((c) => c.selected)).toEqual([true, false])
    expect(has(exp, 'warn', 'tabs[0].blocks[1]', 'more than one item is marked selected')).toBe(
      true,
    )
    const many = norm({
      tabs: [{ label: 'T', blocks: cards({ a: { selected: true }, b: { selected: true } }) }],
    })
    expect(many.board.tabs[0].selected).toBe('a')
    expect(many.board.tabs[0].blocks.map((c) => c.selected)).toEqual([true, false])
    expect(warnsOf(many).filter((i) => i.message.includes('more than one'))).toHaveLength(1)
  })

  it('warns about a tab.selected that is not a selectable item of the tab and falls back', () => {
    const r = norm({
      tabs: [{ label: 'T', selected: 'nope', blocks: cards({ b: { selected: true } }) }],
    })
    expect(r.board.tabs[0].selected).toBe('b')
    expect(has(r, 'warn', 'tabs[0].selected', 'not a selectable item')).toBe(true)
    const plain = norm({
      tabs: [{ label: 'T', selected: 'p', blocks: [{ type: 'card', id: 'p' }] }],
    })
    expect('selected' in plain.board.tabs[0]).toBe(false)
    expect(has(plain, 'warn', 'tabs[0].selected')).toBe(true)
  })

  it('accepts selected on any item with a detail (not only cards) and keeps tabs independent', () => {
    const b = norm({
      tabs: [
        {
          label: 'One',
          blocks: [
            {
              type: 'list',
              items: [
                { text: 'a', detail: 'x' },
                { text: 'b', detail: 'y', selected: true },
              ],
            },
          ],
        },
        {
          label: 'Two',
          blocks: [
            { type: 'chips', items: [{ label: 'c', id: 'cc', detail: 'z', selected: true }] },
          ],
        },
        { label: 'Three', blocks: [{ type: 'card', id: 'k', detail: 'q' }] },
      ],
    }).board
    expect(b.tabs[0].selected).toBe(b.tabs[0].blocks[0].items[1].id)
    expect('selected' in b.tabs[0].blocks[0].items[1]).toBe(false)
    expect(b.tabs[1].selected).toBe('cc')
    expect('selected' in b.tabs[2]).toBe(false)
    expect(b.tabs[2].blocks[0].selected).toBe(false)
  })
})

describe('links and references', () => {
  const two = (links, extra = {}) =>
    norm({
      tabs: [
        {
          label: 'T',
          links,
          blocks: [
            { type: 'card', id: 'a' },
            { type: 'card', id: 'b' },
          ],
        },
      ],
      ...extra,
    })

  it('normalizes links with defaults and aliases', () => {
    const l = two([
      { from: 'a', to: 'b' },
      {
        source: 'a',
        target: 'b',
        text: 'lbl',
        dashed: true,
        bidirectional: true,
        curve: 'straight',
        animated: true,
        tone: 'ok',
      },
      'b -> a: back',
    ]).board.tabs[0].links
    expect(l[0]).toEqual({
      from: 'a',
      to: 'b',
      style: 'solid',
      animated: false,
      arrow: 'end',
      curve: 'smooth',
    })
    expect(l[1]).toEqual({
      from: 'a',
      to: 'b',
      label: 'lbl',
      style: 'dashed',
      animated: true,
      arrow: 'both',
      tone: 'green',
      curve: 'straight',
    })
    expect(l[2]).toMatchObject({ from: 'b', to: 'a', label: 'back' })
  })

  it('drops links with missing endpoints (warning) and explains cross-tab links', () => {
    const r = two([{ from: 'a', to: 'zzz' }, { from: 'a', to: 'b' }, { from: 'a' }, 5])
    expect(r.board.tabs[0].links).toHaveLength(1)
    expect(has(r, 'warn', 'tabs[0].links[0]', '"zzz" is not an id in this tab')).toBe(true)
    expect(has(r, 'warn', 'tabs[0].links[2]', 'needs "from" and "to"')).toBe(true)
    const cross = norm({
      tabs: [
        { label: 'One', blocks: [{ type: 'card', id: 'a' }] },
        { label: 'Two', links: [{ from: 'x', to: 'a' }], blocks: [{ type: 'card', id: 'x' }] },
      ],
    })
    expect(cross.board.tabs[1].links).toEqual([])
    expect(has(cross, 'warn', 'tabs[1].links[0]', 'is in tab "One"')).toBe(true)
  })

  it('links may point at items with ids (chips, rows, nodes, steps)', () => {
    const r = norm({
      tabs: [
        {
          label: 'T',
          links: [
            { from: 'chip1', to: 'node1' },
            { from: 'row1', to: 'step1' },
          ],
          blocks: [
            { type: 'chips', items: [{ label: 'c', id: 'chip1' }] },
            { type: 'diagram', nodes: [{ id: 'node1', label: 'N' }] },
            { type: 'table', columns: ['a'], rows: [{ cells: ['x'], id: 'row1' }] },
            { type: 'steps', items: [{ title: 's', id: 'step1' }] },
          ],
        },
      ],
    })
    expect(r.board.tabs[0].links).toHaveLength(2)
    expect(warnsOf(r)).toEqual([])
  })

  it('single-view links go to the hidden tab; top-level links with tabs move into the right tab', () => {
    const single = norm({
      blocks: [
        { type: 'card', id: 'a' },
        { type: 'card', id: 'b' },
      ],
      links: [{ from: 'a', to: 'b' }],
    })
    expect(single.board.tabs[0].links).toHaveLength(1)
    const tabbed = norm({
      tabs: [
        {
          label: 'One',
          blocks: [
            { type: 'card', id: 'a' },
            { type: 'card', id: 'b' },
          ],
        },
        {
          label: 'Two',
          blocks: [
            { type: 'card', id: 'c' },
            { type: 'card', id: 'd' },
          ],
        },
      ],
      links: [
        { from: 'c', to: 'd' },
        { from: 'a', to: 'c' },
      ],
    })
    expect(tabbed.board.tabs.map((t) => t.links.length)).toEqual([0, 1])
    expect(has(tabbed, 'warn', undefined, 'moved into the tab')).toBe(true)
    expect(has(tabbed, 'warn', 'links[1]', 'does not connect two ids of one tab')).toBe(true)
  })

  it('caps links at 80 per tab', () => {
    const links = Array.from({ length: 90 }, () => ({ from: 'a', to: 'b' }))
    const r = two(links)
    expect(r.board.tabs[0].links).toHaveLength(LIMITS.linksPerTab)
    expect(has(r, 'warn', 'tabs[0].links', 'only the first 80')).toBe(true)
  })

  it('validates action select targets', () => {
    const r = norm({
      blocks: [
        { type: 'card', id: 'sel', detail: 'd' },
        { type: 'card', id: 'plain' },
        {
          type: 'actions',
          items: [
            { label: 'ok', select: 'sel' },
            { label: 'nodetail', select: 'plain' },
            { label: 'unknown', select: 'ghost' },
          ],
        },
      ],
    })
    expect(warnsOf(r).filter((i) => i.message.includes('select target'))).toHaveLength(2)
    expect(has(r, 'warn', 'blocks[2].items[1].select', 'has no "detail"')).toBe(true)
    expect(has(r, 'warn', 'blocks[2].items[2].select', 'does not match any item id')).toBe(true)
    expect(r.board.tabs[0].blocks[2].items[2].select).toBe('ghost')
  })
})

describe('stats', () => {
  it('counts tabs, blocks (nested, nodes excluded), nodes, edges, links, actions, controls and byType', () => {
    const r = norm({
      tabs: [
        {
          label: 'A',
          links: [{ from: 'c', to: 'd' }],
          blocks: [
            {
              type: 'card',
              id: 'c',
              children: [{ type: 'card', id: 'd' }],
              detail: { blocks: [{ type: 'text', text: 'x' }] },
            },
            {
              type: 'diagram',
              nodes: [
                { id: 'n1', label: '1' },
                { id: 'n2', label: '2' },
              ],
              edges: [{ from: 'n1', to: 'n2' }],
            },
            {
              type: 'actions',
              items: [
                { label: 'a', send: 'x' },
                { label: 'b', send: 'y' },
              ],
            },
            { type: 'slider', id: 's' },
            { type: 'toggle', id: 't' },
          ],
        },
        { label: 'B', blocks: [{ type: 'text', text: 'hi' }] },
      ],
    })
    expect(r.stats).toMatchObject({
      tabs: 2,
      blocks: 8,
      nodes: 2,
      edges: 1,
      links: 1,
      actions: 2,
      controls: 2,
    })
    expect(r.stats.byType).toEqual({
      card: 2,
      text: 2,
      diagram: 1,
      actions: 1,
      slider: 1,
      toggle: 1,
    })
    expect(r.stats.bytes).toBeGreaterThan(100)
  })

  it('reports zero counts (and the byte size) for rejected input', () => {
    const r = norm('not json')
    expect(r.stats).toEqual({
      tabs: 0,
      blocks: 0,
      nodes: 0,
      edges: 0,
      links: 0,
      actions: 0,
      controls: 0,
      bytes: 8,
      byType: {},
    })
    expect(norm({ blocks: [{ type: 'divider' }, { type: 'zzz' }] }).stats.blocks).toBe(1)
  })
})

describe('limits', () => {
  const nest = (levels) => {
    let node = { type: 'text', text: 'leaf' }
    for (let i = 1; i < levels; i++) node = { type: 'stack', children: [node] }
    return node
  }

  it('allows nesting up to the maximum depth and rejects deeper boards', () => {
    expect(norm({ blocks: [nest(LIMITS.maxDepth)] }).board).not.toBeNull()
    const deep = norm({ blocks: [nest(LIMITS.maxDepth + 1)] })
    expect(deep.board).toBeNull()
    expect(errorsOf(deep)).toHaveLength(1)
    expect(has(deep, 'error', undefined, `nested more than ${LIMITS.maxDepth}`)).toBe(true)
  })

  it('counts nested blocks against maxBlocks', () => {
    const blocks = Array.from({ length: 10 }, () => ({ type: 'divider' }))
    expect(norm({ blocks }, { maxBlocks: 10 }).board).not.toBeNull()
    const over = norm(
      { blocks: [...blocks, { type: 'card', children: [{ type: 'divider' }] }] },
      { maxBlocks: 10 },
    )
    expect(over.board).toBeNull()
    expect(errorsOf(over)).toHaveLength(1)
    expect(has(over, 'error', 'blocks[10]', 'too many blocks')).toBe(true)
    const nested = norm({ blocks: [{ type: 'stack', children: blocks }] }, { maxBlocks: 10 })
    expect(nested.board).toBeNull()
    expect(
      norm({ blocks: Array.from({ length: LIMITS.maxBlocks + 1 }, () => ({ type: 'divider' })) })
        .board,
    ).toBeNull()
  })

  it('enforces maxSpecBytes before doing any work', () => {
    const raw = { blocks: [{ type: 'text', text: 'x'.repeat(500) }] }
    const r = norm(raw, { maxSpecBytes: 300 })
    expect(r.board).toBeNull()
    expect(has(r, 'error', '', 'bytes; the limit is 300')).toBe(true)
    expect(r.stats.bytes).toBe(Buffer.byteLength(JSON.stringify(raw)))
    const big = norm({ blocks: [{ type: 'text', text: 'y'.repeat(LIMITS.maxSpecBytes) }] })
    expect(big.board).toBeNull()
    expect(big.stats.blocks).toBe(0)
  })

  it('survives absurdly deep or huge raw input', () => {
    let deepArray = []
    for (let i = 0; i < 200000; i++) deepArray = [deepArray]
    let r
    expect(() => (r = norm(deepArray))).not.toThrow()
    expect(r.board).toBeNull()
    const text = `${'['.repeat(100000)}${']'.repeat(100000)}`
    expect(() => norm(text)).not.toThrow()
    expect(norm(text).board).toBeNull()
  })
})

describe('idempotency', () => {
  it('normalizing a normalized valid fixture returns an equal board with no issues', () => {
    for (const file of validFiles) {
      const first = norm(readJson('valid', file), { allowHtml: true })
      expect(first.issues, file).toEqual([])
      const again = norm(first.board, { allowHtml: true })
      expect(again.board, file).toEqual(first.board)
      expect(JSON.stringify(again.board), file).toBe(JSON.stringify(first.board))
      expect(again.issues, file).toEqual([])
      expect({ ...again.stats, bytes: 0 }).toEqual({ ...first.stats, bytes: 0 })
    }
  })

  it('is idempotent for boards that needed many repairs', () => {
    const sink = {
      name: 'Sink',
      accent: 'ok',
      detail: 'below',
      state: '{"n": "3", "tags": ["a"]}',
      tabs: [
        {
          title: 'One',
          blocks: [
            {
              type: 'GROUP',
              name: 'g',
              description: 'd {{ n }}',
              items: [{ type: 'md', content: 'hi' }],
              detail: 'more',
              selected: 'true',
              tone: 'ok',
              badge: 'b',
            },
            { type: 'h3', text: 'H' },
            { type: 'metrics', items: ['CPU: 40%'] },
            { type: 'bar', value: 'n * 10' },
            { type: 'graph', nodes: ['A', 'B'], edges: ['A -> B'] },
            { type: 'button', label: 'Go', send: 'x' },
            { type: 'select', id: 'sel', options: { a: 'A', b: 'B' }, value: 'zzz' },
            { type: 'range', id: 'rng', max: '10', value: '99' },
            {
              type: 'timeline',
              current: '1',
              items: ['x', { name: 'y', desc: 'z', status: 'complete' }],
            },
            { type: 'table', rows: [{ a: 1, b: 2 }, { a: 3 }] },
            { type: 'chart', kind: 'doughnut', data: { x: '1', y: '2' } },
            {
              type: 'columns',
              columns: [{ blocks: [{ type: 'divider' }] }, { items: [{ type: 'divider' }] }],
              weights: [3],
            },
            { type: 'list', items: ['a', { text: 'b', detail: 'd', selected: true }] },
          ],
          links: ['g -> sel'],
        },
      ],
    }
    const first = norm(sink)
    expect(first.board).not.toBeNull()
    expect(warnsOf(first).length).toBeGreaterThan(10)
    const again = norm(first.board)
    expect(again.board).toEqual(first.board)
    expect(norm(again.board).board).toEqual(first.board)
  })
})

describe('formatIssues', () => {
  const issues = [
    { level: 'warn', path: 'w[0]', message: 'warned', hint: 'fix it' },
    { level: 'error', path: 'blocks[1]', message: 'broken', hint: 'use "x"' },
    { level: 'error', path: '', message: 'board level' },
    { level: 'warn', path: 'w[1]', message: 'again' },
  ]

  it('lists errors first as `path: message (hint)` lines, tagging levels only when mixed', () => {
    const text = formatIssues(issues)
    expect(text.split('\n')).toEqual([
      'error blocks[1]: broken (use "x")',
      'error board level',
      'warn w[0]: warned (fix it)',
      'warn w[1]: again',
    ])
    expect(formatIssues(issues.filter((i) => i.level === 'error'))).toBe(
      'blocks[1]: broken (use "x")\nboard level',
    )
    expect(formatIssues(issues.filter((i) => i.level === 'warn'))).toBe(
      'w[0]: warned (fix it)\nw[1]: again',
    )
  })

  it('truncates to max with an "… and N more" line', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      level: 'error',
      path: `p[${i}]`,
      message: `m${i}`,
    }))
    const lines = formatIssues(many).split('\n')
    expect(lines).toHaveLength(13)
    expect(lines[12]).toBe('\u2026 and 18 more')
    expect(formatIssues(many, 3).split('\n')).toEqual([
      'p[0]: m0',
      'p[1]: m1',
      'p[2]: m2',
      '\u2026 and 27 more',
    ])
    expect(formatIssues(many, 0).split('\n')).toHaveLength(13)
  })

  it('is safe for odd input and keeps every line short', () => {
    expect(formatIssues([])).toBe('')
    expect(formatIssues(null)).toBe('')
    expect(formatIssues([null, 5, { level: 'error', message: 'm' }])).toBe('m')
    expect(
      formatIssues([{ level: 'error', path: 'p', message: 'x'.repeat(2000) }]).length,
    ).toBeLessThanOrEqual(420)
    const real = norm({ blocks: [{ type: 'nope' }] })
    expect(formatIssues(real.issues)).toContain('unknown block type')
  })
})

// ---------------------------------------------------------------------------------------------
// Fuzzing: random JSON and mutated fixtures must never throw, and every accepted board is stable
// ---------------------------------------------------------------------------------------------

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const KEYS = [
  'type',
  'id',
  'title',
  'text',
  'label',
  'children',
  'items',
  'blocks',
  'tabs',
  'nodes',
  'edges',
  'links',
  'from',
  'to',
  'columns',
  'rows',
  'cells',
  'series',
  'data',
  'options',
  'detail',
  'state',
  'value',
  'min',
  'max',
  'tone',
  'status',
  'when',
  'selected',
  'set',
  'send',
  'select',
  'weights',
  'cols',
  'kind',
  'icon',
  'badge',
  'current',
  'html',
  'code',
  'unit',
  'labels',
  'spark',
  'marks',
  'multiple',
  'draft',
  'primary',
]
const ALIASES = [
  'md',
  'group',
  'button',
  'h1',
  'ol',
  'graph',
  'kpi',
  'radio',
  'textarea',
  'timeline',
  'GROUP',
  'Card',
]
const STRINGS = [
  '',
  ' ',
  'x',
  'hello world',
  '{{ a }}',
  '{{ 1 + }}',
  '{{ x',
  '[]',
  '{}',
  '[{"type":"divider"}]',
  '{"a":1}',
  'true',
  'false',
  '12',
  '-3.5',
  'a -> b',
  'ok',
  'warn',
  'blue',
  'LR',
  'a'.repeat(3000),
  '\u0000\u202e\u200d😀',
  'a\nb',
  '__proto__',
  'constructor',
  'selected',
  'tab',
  'my-id',
  '服务器',
]

function pick(rnd, list) {
  return list[Math.floor(rnd() * list.length)]
}

function randScalar(rnd) {
  const r = rnd()
  if (r < 0.1) return null
  if (r < 0.2) return rnd() < 0.5
  if (r < 0.4) return Math.floor(rnd() * 20) - 5
  if (r < 0.45) return rnd() * 1000 - 500
  if (r < 0.47) return 1e308
  return pick(rnd, STRINGS)
}

function randJson(rnd, depth) {
  const r = rnd()
  if (depth <= 0 || r < 0.3) return randScalar(rnd)
  if (r < 0.55) return Array.from({ length: Math.floor(rnd() * 4) }, () => randJson(rnd, depth - 1))
  const o = {}
  for (let i = 0, n = Math.floor(rnd() * 6); i < n; i++)
    o[pick(rnd, KEYS)] = randJson(rnd, depth - 1)
  return o
}

function randBlock(rnd, depth) {
  const type =
    rnd() < 0.15 ? pick(rnd, ALIASES) : rnd() < 0.05 ? randScalar(rnd) : pick(rnd, BLOCK_TYPES)
  const block = { type }
  for (let i = 0, n = Math.floor(rnd() * 7); i < n; i++) {
    const key = pick(rnd, KEYS)
    block[key] =
      rnd() < 0.3 && depth > 0
        ? Array.from({ length: Math.floor(rnd() * 3) }, () =>
            rnd() < 0.7 ? randBlock(rnd, depth - 1) : randJson(rnd, 2),
          )
        : randJson(rnd, 2)
  }
  return block
}

function randBoard(rnd) {
  const board = {}
  if (rnd() < 0.5)
    board.tabs = Array.from({ length: Math.floor(rnd() * 4) }, () => ({
      label: pick(rnd, STRINGS),
      blocks: Array.from({ length: Math.floor(rnd() * 4) }, () => randBlock(rnd, 3)),
      links: randJson(rnd, 2),
    }))
  else board.blocks = Array.from({ length: Math.floor(rnd() * 6) }, () => randBlock(rnd, 3))
  if (rnd() < 0.3) board.state = randJson(rnd, 2)
  if (rnd() < 0.2) board.links = randJson(rnd, 2)
  return board
}

function mutate(rnd, value, depth = 0) {
  if (value === null || typeof value !== 'object') return rnd() < 0.2 ? randScalar(rnd) : value
  const copy = Array.isArray(value) ? [...value] : { ...value }
  const keys = Object.keys(copy)
  if (!keys.length) return copy
  const n = 1 + Math.floor(rnd() * 3)
  for (let i = 0; i < n; i++) {
    const key = pick(rnd, keys)
    const r = rnd()
    if (r < 0.2) {
      if (Array.isArray(copy)) copy.splice(Number(key), 1)
      else delete copy[key]
    } else if (r < 0.45) copy[key] = randJson(rnd, 2)
    else if (r < 0.55 && !Array.isArray(copy)) copy[pick(rnd, KEYS)] = copy[key]
    else if (depth < 6) copy[key] = mutate(rnd, copy[key], depth + 1)
  }
  return copy
}

/** The invariants every result must satisfy, whatever the input. */
function checkResult(input, label) {
  const frozen = deepFreeze(structuredClone(input))
  let r
  try {
    r = normalizeBoard(frozen)
  } catch (e) {
    throw new Error(`${label}: normalizeBoard threw ${e}\n${JSON.stringify(input).slice(0, 600)}`)
  }
  const hasError = r.issues.some((i) => i.level === 'error')
  expect(r.board === null, `${label}: board null iff error`).toBe(hasError)
  expect(Number.isFinite(r.stats.bytes), label).toBe(true)
  for (const i of r.issues) {
    expect(typeof i.message, label).toBe('string')
    expect(typeof i.path, label).toBe('string')
  }
  if (r.board) {
    const json = JSON.stringify(r.board)
    expect(typeof json, label).toBe('string')
    const again = normalizeBoard(deepFreeze(JSON.parse(json)))
    expect(again.board, `${label}: idempotent\n${JSON.stringify(input).slice(0, 800)}`).toEqual(
      r.board,
    )
    const ids = allIds(r.board)
    expect(new Set(ids).size, `${label}: unique ids`).toBe(ids.length)
    walkBlocks(r.board, (b) => {
      expect(BLOCK_TYPES).toContain(b.type)
      expect(typeof b._path).toBe('string')
    })
  }
  expect(() => formatIssues(r.issues)).not.toThrow()
  return r
}

describe('fuzz', () => {
  it('never throws on random JSON values', () => {
    const rnd = mulberry32(1234)
    for (let i = 0; i < 600; i++) checkResult(randJson(rnd, 4), `json#${i}`)
  })

  it('never throws on random blocks-shaped boards and keeps accepted boards stable', () => {
    const rnd = mulberry32(98765)
    let accepted = 0
    for (let i = 0; i < 500; i++) {
      const r = checkResult(randBoard(rnd), `board#${i}`)
      if (r.board) accepted++
    }
    expect(accepted).toBeGreaterThan(40)
  })

  it('never throws on mutated valid fixtures and keeps accepted boards stable', () => {
    const rnd = mulberry32(424242)
    const base = validFiles.map((f) => readJson('valid', f))
    let accepted = 0
    for (let i = 0; i < 600; i++) {
      const r = checkResult(mutate(rnd, pick(rnd, base)), `mutant#${i}`)
      if (r.board) accepted++
    }
    expect(accepted).toBeGreaterThan(100)
  })

  it('never throws on random text', () => {
    const rnd = mulberry32(777)
    const alphabet = '{}[]",:\\ \n"type"blocks01truenull{{}}éz'
    for (let i = 0; i < 300; i++) {
      const text = Array.from(
        { length: Math.floor(rnd() * 80) },
        () => alphabet[Math.floor(rnd() * alphabet.length)],
      ).join('')
      let r
      expect(() => (r = normalizeBoard(text)), JSON.stringify(text)).not.toThrow()
      expect(r.board === null).toBe(r.issues.some((x) => x.level === 'error'))
    }
  })
})

describe('performance and hostile text', () => {
  const timed = (fn) => {
    const start = performance.now()
    const value = fn()
    return { ms: performance.now() - start, value }
  }

  it('handles adversarial whitespace / underscore / arrow strings in linear time', () => {
    const n = 15000 // stays below maxSpecBytes so the strings actually reach the normalizer
    const board = {
      title: `a${' '.repeat(n)}b`,
      blocks: [
        { type: 'card', id: `${'_'.repeat(n)}x`, title: `${'\t'.repeat(n)}t` },
        { type: 'card', id: 'k', text: `${' \n'.repeat(n / 2)}z` },
        { type: 'code', code: `x${' '.repeat(n)}y`, title: ' '.repeat(n) },
        { type: 'slider', id: `${'-'.repeat(n)}` },
        {
          type: 'diagram',
          nodes: [{ id: 'a', label: 'A' }],
          edges: [`${' '.repeat(n)}->`, `a${' '.repeat(n)}`],
        },
        { type: 'kv', items: [`${' '.repeat(n)}`, `${'k'.repeat(n)}: v`] },
        { type: 'stats', items: [`${' '.repeat(n)}`] },
      ],
    }
    const { ms, value } = timed(() => norm(board))
    expect(ms).toBeLessThan(2000)
    expect(value.board).toBeNull()
    expect(has(value, 'error', 'blocks[3].id', 'not a valid variable name')).toBe(true)
  })

  it('normalizes a maximum-size board quickly', () => {
    const blocks = Array.from({ length: LIMITS.maxBlocks }, (_, i) => ({
      type: 'card',
      id: `card_${i}`,
      title: `Card ${i}`,
      text: 'Some body text with `code` and **bold** {{ n }}',
      badge: 'b',
      detail: { title: `D${i}`, text: 'detail' },
    }))
    const raw = {
      state: { n: 1 },
      tabs: [
        { label: 'A', blocks: blocks.slice(0, 300) },
        { label: 'B', blocks: blocks.slice(300) },
      ],
    }
    const { ms, value } = timed(() => norm(raw))
    expect(value.board).not.toBeNull()
    expect(value.stats.blocks).toBe(LIMITS.maxBlocks)
    expect(ms).toBeLessThan(1500)
    const big = {
      blocks: [
        {
          type: 'diagram',
          nodes: Array.from({ length: 60 }, (_, i) => ({ id: `n${i}`, label: `Node ${i}` })),
          edges: Array.from({ length: 150 }, (_, i) => ({
            from: `n${i % 60}`,
            to: `n${(i * 7 + 1) % 60}`,
          })),
        },
        {
          type: 'table',
          columns: Array.from({ length: 20 }, (_, i) => `c${i}`),
          rows: Array.from({ length: 200 }, (_, r) => Array.from({ length: 20 }, (_, c) => r * c)),
        },
      ],
    }
    const t = timed(() => norm(big))
    expect(t.value.board).not.toBeNull()
    expect(t.value.stats.edges).toBe(150)
    expect(t.ms).toBeLessThan(1500)
  })
})
