import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatIssues, normalizeBoard } from '../../src/shared/normalize.js'
import { walkBlocks } from '../../src/shared/walk.js'
import { BLOCK_TYPES, ENUMS, LIMITS, TONES } from '../../src/shared/limits.js'

const fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'boards')
const readJson = (...p) => JSON.parse(readFileSync(join(fixtures, ...p), 'utf8'))
const validFiles = readdirSync(join(fixtures, 'valid')).filter((f) => f.endsWith('.json'))

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) deepFreeze(child)
  }
  return value
}

const norm = (raw, options) => normalizeBoard(raw, options)
/** Normalize a one-block board and return the result. */
const one = (block, extra = {}) => normalizeBoard({ blocks: [block], ...extra })
/** The normalized block (null when the board was rejected). */
const blk = (block, extra) => one(block, extra).board?.tabs[0].blocks[0]
const errorsOf = (r) => r.issues.filter((i) => i.level === 'error')
const warnsOf = (r) => r.issues.filter((i) => i.level === 'warn')
const has = (r, level, path, text) =>
  r.issues.some(
    (i) =>
      i.level === level &&
      (path === undefined || i.path === path) &&
      (text === undefined || i.message.includes(text)),
  )

describe('result shape', () => {
  it('returns { board, issues, stats } and a versioned board for a minimal input', () => {
    const r = norm({ blocks: [{ type: 'text', text: 'hi' }] })
    expect(Object.keys(r).sort()).toEqual(['board', 'issues', 'stats'])
    expect(r.board.v).toBe(1)
    expect(r.issues).toEqual([])
    expect(r.board.tabs).toHaveLength(1)
  })

  it('board is null exactly when there is an error', () => {
    expect(norm({ blocks: [{ type: 'text', text: 'ok' }] }).board).not.toBeNull()
    const bad = norm({ blocks: [{ type: 'nope' }] })
    expect(bad.board).toBeNull()
    expect(errorsOf(bad).length).toBeGreaterThan(0)
    // warnings alone never reject
    const warned = norm({ blocks: [{ type: 'card', tone: 'chartreuse' }] })
    expect(warned.board).not.toBeNull()
    expect(warnsOf(warned).length).toBeGreaterThan(0)
  })

  it('every issue has level, path, message (and an optional hint string)', () => {
    const r = norm({ blocks: [{ type: 'card', tone: 'x', bogus: 1 }, { type: 'zzz' }, 7] })
    expect(r.issues.length).toBeGreaterThan(2)
    for (const i of r.issues) {
      expect(['error', 'warn']).toContain(i.level)
      expect(typeof i.path).toBe('string')
      expect(typeof i.message).toBe('string')
      expect(i.hint === undefined || typeof i.hint === 'string').toBe(true)
    }
  })
})

describe('input handling', () => {
  it('accepts a JSON string and reports its byte size', () => {
    const text = JSON.stringify({ title: 'é✓', blocks: [{ type: 'text', text: 'hi' }] })
    const r = norm(text)
    expect(r.board.title).toBe('é✓')
    expect(r.stats.bytes).toBe(Buffer.byteLength(text, 'utf8'))
    const obj = { blocks: [{ type: 'text', text: 'ü' }] }
    expect(norm(obj).stats.bytes).toBe(Buffer.byteLength(JSON.stringify(obj), 'utf8'))
  })

  it('rejects invalid JSON text with an error issue', () => {
    const r = norm('{ "blocks": [ ')
    expect(r.board).toBeNull()
    expect(has(r, 'error', '', 'not valid JSON')).toBe(true)
  })

  it('repairs code fences, comments and trailing commas in JSON text (warning)', () => {
    const text = '```json\n{ "blocks": [ { "type": "text", "text": "a", }, ], // note\n}\n```'
    const r = norm(text)
    expect(r.board.tabs[0].blocks[0].text).toBe('a')
    expect(has(r, 'warn', '', 'repaired')).toBe(true)
  })

  it('unwraps common wrappers (list, nested key, double-encoded string)', () => {
    const inner = { blocks: [{ type: 'text', text: 'x' }] }
    for (const wrapped of [
      [inner],
      { board: inner },
      { arguments: inner },
      JSON.stringify(JSON.stringify(inner)),
    ]) {
      const r = norm(wrapped)
      expect(r.board?.tabs[0].blocks[0].text).toBe('x')
      expect(r.issues.some((i) => i.level === 'warn')).toBe(true)
    }
  })

  it('never throws on garbage inputs and reports an error', () => {
    const cyclic = {}
    cyclic.self = cyclic
    const inputs = [
      undefined,
      null,
      0,
      42,
      true,
      'nope',
      '',
      '[]',
      '{}',
      [],
      {},
      [1, 2],
      () => 1,
      Symbol('x'),
      cyclic,
      { n: 10n },
    ]
    for (const input of inputs) {
      let r
      expect(() => (r = norm(input))).not.toThrow()
      expect(r.board).toBeNull()
      expect(errorsOf(r).length).toBeGreaterThan(0)
      expect(r.stats.tabs).toBe(0)
    }
  })

  it('tolerates null-prototype objects and throwing getters', () => {
    const block = Object.assign(Object.create(null), { type: 'text', text: 'proto-less' })
    const root = Object.assign(Object.create(null), { blocks: [block] })
    expect(norm(root).board.tabs[0].blocks[0].text).toBe('proto-less')
    const hostile = {
      title: 'x',
      get blocks() {
        throw new Error('boom')
      },
    }
    let r
    expect(() => (r = norm(hostile))).not.toThrow()
    expect(r.board).toBeNull()
    expect(has(r, 'error', '', 'cannot be read')).toBe(true)
    const hostileNested = {
      blocks: [
        {
          type: 'text',
          get text() {
            throw new Error('nested')
          },
        },
      ],
    }
    expect(() => norm(hostileNested)).not.toThrow()
    expect(norm(hostileNested).board).toBeNull()
  })

  it('tolerates hostile options', () => {
    const options = {
      get allowHtml() {
        throw new Error('x')
      },
    }
    expect(() => norm({ blocks: [{ type: 'text', text: 'a' }] }, options)).not.toThrow()
    expect(norm({ blocks: [{ type: 'text', text: 'a' }] }, null).board).not.toBeNull()
    expect(
      norm({ blocks: [{ type: 'text', text: 'a' }] }, { maxBlocks: 'many', maxSpecBytes: -1 })
        .board,
    ).not.toBeNull()
  })

  it('does not mutate a deep-frozen input and gives the same result as the thawed copy', () => {
    for (const file of validFiles) {
      const raw = readJson('valid', file)
      const frozen = deepFreeze(structuredClone(raw))
      let a
      expect(() => (a = norm(frozen, { allowHtml: true }))).not.toThrow()
      expect(a.board, file).not.toBeNull()
      expect(JSON.stringify(a.board)).toBe(JSON.stringify(norm(raw, { allowHtml: true }).board))
      expect(JSON.stringify(frozen)).toBe(JSON.stringify(raw))
    }
  })

  it('does not mutate a deep-frozen normalized board when normalizing it again', () => {
    const first = norm(readJson('valid', 'module-explorer.json'))
    const again = norm(deepFreeze(structuredClone(first.board)))
    expect(again.board).toEqual(first.board)
  })
})

describe('board fields', () => {
  it('applies board defaults', () => {
    const b = norm({ blocks: [{ type: 'divider' }] }).board
    expect(b).toMatchObject({ v: 1, accent: 'brand', detail: 'bottom', animate: true, state: {} })
    expect('title' in b).toBe(false)
    expect('height' in b).toBe(false)
  })

  it('keeps and cleans title, subtitle, footer, icon and id', () => {
    const b = norm({
      id: 'my board',
      name: '  Hello\n World  ',
      subtitle: 'v1',
      footer: 'small print',
      icon: 'server',
      accent: 'purple',
      animate: false,
      height: 300,
      detail: 'side',
      blocks: [{ type: 'divider' }],
    }).board
    expect(b).toMatchObject({
      title: 'Hello World',
      subtitle: 'v1',
      footer: 'small print',
      icon: 'server',
      accent: 'purple',
      animate: false,
      height: 300,
      detail: 'side',
    })
    expect(b.id).toBe('my_board')
  })

  it('maps tone aliases for the accent and never leaks "@accent" as board accent', () => {
    expect(norm({ accent: 'ok', blocks: [{ type: 'divider' }] }).board.accent).toBe('green')
    expect(norm({ accent: 'accent', blocks: [{ type: 'divider' }] }).board.accent).toBe('brand')
    const r = norm({ accent: 'chartreuse', blocks: [{ type: 'divider' }] })
    expect(r.board.accent).toBe('brand')
    expect(has(r, 'warn', 'accent', 'unknown tone')).toBe(true)
  })

  it('clamps height, validates detail mode and icons', () => {
    expect(norm({ height: 5000, blocks: [{ type: 'divider' }] }).board.height).toBe(
      LIMITS.boardHeight[1],
    )
    expect(norm({ height: 10, blocks: [{ type: 'divider' }] }).board.height).toBe(
      LIMITS.boardHeight[0],
    )
    const r = norm({ detail: 'sideways', icon: 'not-an-icon', blocks: [{ type: 'divider' }] })
    expect(r.board.detail).toBe('bottom')
    expect('icon' in r.board).toBe(false)
    expect(has(r, 'warn', 'detail', 'unknown value')).toBe(true)
    expect(has(r, 'warn', 'icon', 'unknown icon')).toBe(true)
    expect(norm({ icon: '🚀', blocks: [{ type: 'divider' }] }).board.icon).toBe('🚀')
    expect(norm({ icon: 'Database', blocks: [{ type: 'divider' }] }).board.icon).toBe('db')
  })

  it('sanitizes state: variable names, value types, caps', () => {
    const r = norm({
      state: {
        replicas: 3,
        name: 'x',
        on: true,
        list: ['a', 2],
        'bad-name': 1,
        selected: 1,
        tab: 2,
        nested: { a: 1 },
        nul: null,
      },
      blocks: [{ type: 'divider' }],
    })
    expect(r.board.state).toEqual({ replicas: 3, name: 'x', on: true, list: ['a', '2'] })
    expect(has(r, 'warn', 'state.bad-name', 'not a valid variable name')).toBe(true)
    expect(has(r, 'warn', 'state.selected')).toBe(true)
    expect(has(r, 'warn', 'state.nested')).toBe(true)
    const many = Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`v${i}`, i]))
    expect(
      Object.keys(norm({ state: many, blocks: [{ type: 'divider' }] }).board.state),
    ).toHaveLength(LIMITS.stateKeys)
    const proto = JSON.parse(
      '{"state":{"__proto__":{"x":1},"constructor":2,"ok":1},"blocks":[{"type":"divider"}]}',
    )
    expect(norm(proto).board.state).toEqual({ ok: 1 })
  })

  it('accepts state as a JSON string and clips long state strings', () => {
    const r = norm({ state: '{"a": 1}', blocks: [{ type: 'divider' }] })
    expect(r.board.state).toEqual({ a: 1 })
    expect(has(r, 'warn', 'state', 'JSON string')).toBe(true)
    const long = norm({ state: { s: 'x'.repeat(5000) }, blocks: [{ type: 'divider' }] })
    expect(long.board.state.s).toHaveLength(LIMITS.send)
  })

  it('warns about an obviously misspelt board field (once)', () => {
    const r = norm({ titel: 'x', subtitel: 'y', blocks: [{ type: 'divider' }] })
    const w = warnsOf(r).filter((i) => i.message.includes('did you mean'))
    expect(w).toHaveLength(1)
    expect(w[0].message).toContain('"title"')
    // unrelated unknown fields are dropped silently
    expect(norm({ colour: 'red', blocks: [{ type: 'divider' }] }).issues).toEqual([])
  })
})

describe('tabs', () => {
  it('turns a blocks-only board into one hidden tab', () => {
    const t = norm({ blocks: [{ type: 'divider' }] }).board.tabs
    expect(t).toHaveLength(1)
    expect(t[0]).toMatchObject({ id: 'main', label: '', hidden: true, links: [] })
    expect(t[0].blocks).toHaveLength(1)
  })

  it('assigns unique tab ids and labels and keeps explicit ones', () => {
    const b = norm({
      tabs: [
        { label: 'A', blocks: [{ type: 'divider' }] },
        { id: 'tab1', label: 'B', blocks: [{ type: 'divider' }] },
        { title: 'C', blocks: [{ type: 'divider' }], icon: 'gear' },
        { name: 'D', icon: '🔥', blocks: [{ type: 'divider' }] },
      ],
    }).board
    expect(b.tabs.map((t) => t.label)).toEqual(['A', 'B', 'C', 'D'])
    expect(new Set(b.tabs.map((t) => t.id)).size).toBe(4)
    expect(b.tabs[1].id).toBe('tab1')
    expect(b.tabs[0].id).not.toBe('tab1')
    expect(b.tabs.every((t) => t.hidden === false)).toBe(true)
    expect(b.tabs[2].icon).toBe('gear')
    expect(b.tabs[3].icon).toBe('🔥')
  })

  it('reports duplicate tab ids and names unlabeled tabs', () => {
    const dup = norm({
      tabs: [
        { id: 'x', label: 'A', blocks: [{ type: 'divider' }] },
        { id: 'x', label: 'B', blocks: [{ type: 'divider' }] },
      ],
    })
    expect(dup.board).toBeNull()
    expect(has(dup, 'error', 'tabs[1].id', 'duplicate tab id')).toBe(true)
    const unnamed = norm({
      tabs: [{ blocks: [{ type: 'divider' }] }, { label: 'Two', blocks: [{ type: 'divider' }] }],
    })
    expect(unnamed.board.tabs[0].label).toBe('Tab 1')
    expect(has(unnamed, 'warn', 'tabs[0]', 'no "label"')).toBe(true)
  })

  it('prefers tabs over blocks, and warns', () => {
    const r = norm({
      tabs: [{ label: 'A', blocks: [{ type: 'divider' }] }],
      blocks: [{ type: 'text', text: 'ignored' }],
    })
    expect(r.board.tabs).toHaveLength(1)
    expect(has(r, 'warn', 'blocks', 'ignored')).toBe(true)
    // empty tabs fall back to blocks
    expect(norm({ tabs: [], blocks: [{ type: 'divider' }] }).board.tabs[0].id).toBe('main')
  })

  it('clips to 12 tabs, accepts a JSON string and a label→blocks map', () => {
    const tabs = Array.from({ length: 15 }, (_, i) => ({
      label: `T${i}`,
      blocks: [{ type: 'divider' }],
    }))
    const r = norm({ tabs })
    expect(r.board.tabs).toHaveLength(LIMITS.maxTabs)
    expect(has(r, 'warn', 'tabs', 'only the first 12')).toBe(true)
    expect(norm({ tabs: JSON.stringify(tabs.slice(0, 2)) }).board.tabs).toHaveLength(2)
    const map = norm({
      tabs: {
        Overview: [{ type: 'divider' }],
        Details: { icon: 'gear', blocks: [{ type: 'divider' }] },
      },
    })
    expect(map.board.tabs.map((t) => t.label)).toEqual(['Overview', 'Details'])
    expect(map.board.tabs[1].icon).toBe('gear')
  })

  it('accepts hidden only for a single-tab board', () => {
    const single = norm({
      tabs: [{ label: 'Only', hidden: true, blocks: [{ type: 'divider' }] }],
    }).board
    expect(single.tabs[0]).toMatchObject({ label: 'Only', hidden: true })
    const multi = norm({
      tabs: [
        { label: 'A', hidden: true, blocks: [{ type: 'divider' }] },
        { label: 'B', blocks: [{ type: 'divider' }] },
      ],
    })
    expect(multi.board.tabs[0].hidden).toBe(false)
    expect(has(multi, 'warn', 'tabs[0]', 'single tab')).toBe(true)
  })

  it('skips non-object tabs with a warning and rejects a board with only empty tabs', () => {
    const r = norm({ tabs: [7, { label: 'ok', blocks: [{ type: 'divider' }] }] })
    expect(r.board.tabs).toHaveLength(1)
    expect(has(r, 'warn', 'tabs[0]', 'must be an object')).toBe(true)
    expect(norm({ tabs: [{ label: 'x', blocks: [] }] }).board).toBeNull()
  })
})

// A minimal valid block for each canonical type (used by the alias tests).
const MIN = {
  card: {},
  text: { text: 'x' },
  heading: { text: 'x' },
  chips: { items: ['a'] },
  stats: { items: [{ label: 'a', value: 1 }] },
  progress: { value: 1 },
  diagram: { nodes: [{ id: 'n', label: 'N' }] },
  actions: { items: [{ label: 'a', send: 'x' }] },
  choice: { id: 'c', options: ['a'] },
  toggle: { id: 't' },
  input: { id: 'i' },
  slider: { id: 's' },
  steps: { items: ['a'] },
  divider: {},
  callout: { text: 'x' },
  code: { code: 'x' },
  kv: { items: { a: 1 } },
  list: { items: ['a'] },
  stack: { children: [{ type: 'divider' }] },
  row: { children: [{ type: 'divider' }] },
  chart: { series: [{ data: [1, 2] }] },
}

describe('block type aliases', () => {
  const aliases = [
    ['group', 'card'],
    ['module', 'card'],
    ['box', 'card'],
    ['panel', 'card'],
    ['md', 'text'],
    ['markdown', 'text'],
    ['paragraph', 'text'],
    ['p', 'text'],
    ['richtext', 'text'],
    ['header', 'heading'],
    ['h1', 'heading'],
    ['h2', 'heading'],
    ['h3', 'heading'],
    ['tag', 'chips'],
    ['tags', 'chips'],
    ['badges', 'chips'],
    ['labels', 'chips'],
    ['metric', 'stats'],
    ['metrics', 'stats'],
    ['stat', 'stats'],
    ['kpi', 'stats'],
    ['kpis', 'stats'],
    ['bar', 'progress'],
    ['gauge', 'progress'],
    ['graph', 'diagram'],
    ['flow', 'diagram'],
    ['flowchart', 'diagram'],
    ['network', 'diagram'],
    ['dag', 'diagram'],
    ['buttons', 'actions'],
    ['button', 'actions'],
    ['select', 'choice'],
    ['radio', 'choice'],
    ['dropdown', 'choice'],
    ['checkbox', 'toggle'],
    ['switch', 'toggle'],
    ['textbox', 'input'],
    ['textarea', 'input'],
    ['field', 'input'],
    ['range', 'slider'],
    ['timeline', 'steps'],
    ['stepper', 'steps'],
    ['wizard', 'steps'],
    ['separator', 'divider'],
    ['hr', 'divider'],
    ['note', 'callout'],
    ['alert', 'callout'],
    ['banner', 'callout'],
    ['pre', 'code'],
    ['snippet', 'code'],
    ['props', 'kv'],
    ['properties', 'kv'],
    ['kvs', 'kv'],
    ['bullets', 'list'],
    ['ul', 'list'],
    ['ol', 'list'],
    ['vstack', 'stack'],
    ['hstack', 'row'],
    ['barchart', 'chart'],
  ]

  it.each(aliases)('maps type "%s" to "%s" with a warning', (alias, canonical) => {
    const r = one({
      type: alias,
      ...(alias === 'button' ? { label: 'a', send: 'x' } : MIN[canonical]),
    })
    expect(r.board, alias).not.toBeNull()
    expect(r.board.tabs[0].blocks[0].type).toBe(canonical)
    expect(has(r, 'warn', 'blocks[0].type', `use "${canonical}"`)).toBe(true)
  })

  it('applies alias presets (level, ordered, variant, multiline, single button)', () => {
    expect(blk({ type: 'h1', text: 'a' }).level).toBe(1)
    expect(blk({ type: 'h3', text: 'a' }).level).toBe(3)
    expect(blk({ type: 'header', text: 'a' }).level).toBe(2)
    expect(blk({ type: 'h2', text: 'a', level: 1 }).level).toBe(1)
    expect(blk({ type: 'ol', items: ['a'] }).ordered).toBe(true)
    expect(blk({ type: 'ul', items: ['a'] }).ordered).toBe(false)
    expect(blk({ type: 'radio', id: 'r', options: ['a', 'b'] }).variant).toBe('radio')
    expect(blk({ type: 'textarea', id: 'i' })).toMatchObject({
      type: 'input',
      multiline: true,
      rows: 3,
    })
    expect(blk({ type: 'barchart', series: [{ data: [1] }] }).kind).toBe('bar')
  })

  it('maps a single `button` block to an actions block with one item', () => {
    const a = blk({ type: 'button', label: 'Go', send: 'do it', primary: true })
    expect(a.type).toBe('actions')
    expect(a.items).toHaveLength(1)
    expect(a.items[0]).toMatchObject({ label: 'Go', send: 'do it', primary: true, tone: 'primary' })
    expect(blk({ type: 'button', label: 'Edit', draft: 'text' }).items[0].draft).toBe('text')
    expect(norm({ blocks: [{ type: 'button', label: 'Nothing' }] }).board).toBeNull()
  })

  it('is case-insensitive and ignores spacing in type names', () => {
    for (const type of ['CARD', ' Card ', 'cArD']) {
      const r = one({ type })
      expect(r.board.tabs[0].blocks[0].type).toBe('card')
    }
    const r = one({ type: 'Rich Text', text: 'x' })
    expect(r.board.tabs[0].blocks[0].type).toBe('text')
    expect(has(r, 'warn', 'blocks[0].type')).toBe(true)
  })

  it('rejects unknown, missing and non-string types with a helpful error', () => {
    const r = one({ type: 'grph', nodes: [] })
    expect(r.board).toBeNull()
    expect(has(r, 'error', 'blocks[0].type', 'unknown block type')).toBe(true)
    expect(errorsOf(r)[0].message).toContain('did you mean "graph"')
    expect(errorsOf(r)[0].hint).toContain('stack')
    expect(has(one({ text: 'x' }), 'error', 'blocks[0]', 'no "type"')).toBe(true)
    expect(has(one({ type: 7 }), 'error', 'blocks[0].type', 'must be text')).toBe(true)
    expect(has(one('plain string'), 'error', 'blocks[0]', 'must be an object')).toBe(true)
    expect(has(one(null), 'error', 'blocks[0]')).toBe(true)
    expect(has(one([1]), 'error', 'blocks[0]')).toBe(true)
  })

  it('knows every canonical block type', () => {
    for (const type of BLOCK_TYPES) {
      const r = one({ type, ...MIN[type] })
      if (!MIN[type] && !['columns', 'table', 'html', 'player'].includes(type)) continue
      if (['columns', 'table', 'player'].includes(type)) continue
      expect(r.issues.filter((i) => i.path === 'blocks[0].type')).toEqual([])
    }
  })
})

describe('layout blocks', () => {
  it('stack: defaults, alias fields and gap spellings', () => {
    const s = blk({ type: 'stack', children: [{ type: 'divider' }] })
    expect(s).toMatchObject({ gap: 'md', align: 'stretch' })
    expect(s.children).toHaveLength(1)
    const r = one({
      type: 'stack',
      items: [{ type: 'divider' }],
      blocks: [{ type: 'text', text: 'ignored' }],
      gap: 'large',
      align: 'left',
    })
    const b = r.board.tabs[0].blocks[0]
    expect(b.children.map((c) => c.type)).toEqual(['divider'])
    expect(b).toMatchObject({ gap: 'lg', align: 'start' })
    expect(has(r, 'warn', 'blocks[0].items', '"items" is not a stack field')).toBe(true)
    expect(blk({ type: 'stack', gap: 4, children: [{ type: 'divider' }] }).gap).toBe('sm')
    const empty = one({ type: 'stack' })
    expect(has(empty, 'warn', 'blocks[0]', 'no children')).toBe(true)
  })

  it('row: defaults and enum aliases', () => {
    expect(blk({ type: 'row', children: [{ type: 'divider' }] })).toMatchObject({
      gap: 'md',
      align: 'stretch',
      justify: 'start',
      wrap: true,
    })
    expect(
      blk({
        type: 'row',
        justify: 'space-between',
        wrap: false,
        align: 'middle',
        children: [{ type: 'divider' }],
      }),
    ).toMatchObject({ justify: 'between', wrap: false, align: 'center' })
  })

  it('grid: columns, min and clamping', () => {
    const kids = [{ type: 'divider' }]
    expect(blk({ type: 'grid', children: kids })).toMatchObject({
      cols: 'auto',
      min: 200,
      gap: 'md',
    })
    expect(blk({ type: 'grid', cols: 3, min: 300, children: kids })).toMatchObject({
      cols: 3,
      min: 300,
    })
    const s = one({ type: 'grid', cols: '2', children: kids })
    expect(s.board.tabs[0].blocks[0].cols).toBe(2)
    expect(has(s, 'warn', 'blocks[0].cols', 'read as the number 2')).toBe(true)
    const big = one({ type: 'grid', cols: 9, min: 50, children: kids })
    expect(big.board.tabs[0].blocks[0]).toMatchObject({ cols: 6, min: 120 })
    expect(blk({ type: 'grid', cols: 'AUTO', children: kids }).cols).toBe('auto')
  })

  it('columns: weights default to 1 and are repaired when they do not match', () => {
    const cols = [[{ type: 'divider' }], [{ type: 'divider' }], [{ type: 'divider' }]]
    expect(blk({ type: 'columns', columns: cols }).weights).toEqual([1, 1, 1])
    expect(blk({ type: 'columns', columns: cols, weights: [2, 1, 0.5] }).weights).toEqual([
      2, 1, 0.5,
    ])
    const r = one({ type: 'columns', columns: cols, weights: [2] })
    expect(r.board.tabs[0].blocks[0].weights).toEqual([2, 1, 1])
    expect(has(r, 'warn', 'blocks[0].weights', '1 weights for 3 columns')).toBe(true)
    expect(blk({ type: 'columns', columns: cols, weights: [1, 2, 3, 4] }).weights).toEqual([
      1, 2, 3,
    ])
    expect(blk({ type: 'columns', columns: cols, weights: [100, 0, 1] }).weights).toEqual([
      10, 0.2, 1,
    ])
  })

  it('columns: accepts {blocks|children|items} wrappers, single blocks, cols alias, JSON strings', () => {
    const d = { type: 'divider' }
    for (const key of ['blocks', 'children', 'items']) {
      const r = one({ type: 'columns', columns: [{ [key]: [d] }, { [key]: [d, d] }] })
      const b = r.board.tabs[0].blocks[0]
      expect(b.columns.map((c) => c.length)).toEqual([1, 2])
      expect(has(r, 'warn', undefined, 'plain list of blocks')).toBe(true)
    }
    const single = one({ type: 'columns', columns: [d, d] })
    expect(single.board.tabs[0].blocks[0].columns.map((c) => c.length)).toEqual([1, 1])
    expect(blk({ type: 'columns', cols: [[d], [d]] }).columns).toHaveLength(2)
    expect(
      blk({ type: 'columns', columns: '[[{"type":"divider"}],[{"type":"divider"}]]' }).columns,
    ).toHaveLength(2)
    expect(
      blk({ type: 'columns', columns: [{ weight: 3, blocks: [d] }, { blocks: [d] }] }).weights,
    ).toEqual([3, 1])
  })

  it('columns: no columns is an error; more than 6 are clipped', () => {
    for (const bad of [
      { type: 'columns' },
      { type: 'columns', columns: [] },
      { type: 'columns', columns: [7, null] },
    ]) {
      const r = one(bad)
      expect(r.board).toBeNull()
      expect(errorsOf(r).some((e) => e.message.includes('no columns'))).toBe(true)
    }
    const many = Array.from({ length: 8 }, () => [{ type: 'divider' }])
    const r = one({ type: 'columns', columns: many })
    expect(r.board.tabs[0].blocks[0].columns).toHaveLength(LIMITS.columns)
    expect(has(r, 'warn', 'blocks[0].columns', 'only the first 6')).toBe(true)
  })
})

describe('card', () => {
  it('applies every default', () => {
    expect(blk({ type: 'card' })).toMatchObject({
      type: 'card',
      tone: 'neutral',
      children: [],
      selected: false,
      highlight: false,
      pulse: false,
      mono: false,
      compact: false,
      collapsible: false,
      open: true,
    })
    const c = blk({ type: 'card', id: 'x' })
    for (const k of ['title', 'subtitle', 'text', 'icon', 'badge', 'badgeTone', 'status', 'detail'])
      expect(k in c).toBe(false)
  })

  it('reads aliases: name/heading→title, description/desc/body/content→text', () => {
    expect(blk({ type: 'card', name: 'N', description: 'D' })).toMatchObject({
      title: 'N',
      text: 'D',
    })
    expect(blk({ type: 'card', heading: 'H', desc: 'E' })).toMatchObject({ title: 'H', text: 'E' })
    expect(blk({ type: 'card', body: 'B' }).text).toBe('B')
    expect(blk({ type: 'card', content: 'C' }).text).toBe('C')
    const withBlocks = blk({ type: 'card', content: [{ type: 'divider' }] })
    expect(withBlocks.children).toHaveLength(1)
    expect('text' in withBlocks).toBe(false)
    expect(blk({ type: 'card', blocks: [{ type: 'divider' }] }).children).toHaveLength(1)
  })

  it('badge tone follows the tone unless given; tones and statuses are canonical', () => {
    expect(blk({ type: 'card', badge: 'b', tone: 'blue' })).toMatchObject({
      badgeTone: 'blue',
      tone: 'blue',
    })
    expect(blk({ type: 'card', badge: 'b', tone: 'blue', badgeTone: 'red' }).badgeTone).toBe('red')
    expect('badgeTone' in blk({ type: 'card', tone: 'blue', badgeTone: 'red' })).toBe(false)
    expect(blk({ type: 'card', tone: 'ok' }).tone).toBe('green')
    expect(blk({ type: 'card', tone: 'danger' }).tone).toBe('red')
    expect(blk({ type: 'card', tone: 'info' }).tone).toBe('blue')
    expect(blk({ type: 'card', tone: 'muted' }).tone).toBe('neutral')
    expect(blk({ type: 'card', tone: 'accent' }).tone).toBe('@accent')
    expect(blk({ type: 'card', tone: 'BLUE' }).tone).toBe('blue')
    expect(blk({ type: 'card', status: 'warn' }).status).toBe('warn')
    expect(blk({ type: 'card', status: 'success' }).status).toBe('ok')
    expect(blk({ type: 'card', status: '{{ x > 1 ? "ok" : "error" }}' }).status).toBe(
      '{{ x > 1 ? "ok" : "error" }}',
    )
  })

  it('accordion/collapsible aliases set collapsible; flags accept booleans as strings', () => {
    expect(blk({ type: 'accordion', title: 'a' }).collapsible).toBe(true)
    const r = one({ type: 'card', compact: 'true', open: 'false' })
    expect(r.board.tabs[0].blocks[0]).toMatchObject({ compact: true, open: false })
    expect(has(r, 'warn', undefined, 'use a JSON boolean')).toBe(true)
  })

  it('dynamic highlight/pulse stay strings; bare expressions are wrapped', () => {
    const c = blk(
      { type: 'card', highlight: '{{ phase == 1 }}', pulse: 'phase == 2' },
      { state: { phase: 1 } },
    )
    expect(c.highlight).toBe('{{ phase == 1 }}')
    expect(c.pulse).toBe('{{ phase == 2 }}')
  })

  it('nests children and details; selected needs a detail', () => {
    const c = blk({
      type: 'card',
      id: 'o',
      children: [{ type: 'card', id: 'i', title: 'inner' }],
      detail: { title: 'T', meta: 'M', text: 'X', blocks: [{ type: 'divider' }] },
    })
    expect(c.children[0].id).toBe('i')
    expect(c.detail).toMatchObject({ title: 'T', meta: 'M', text: 'X' })
    expect(c.detail.blocks).toHaveLength(1)
    const r = one({ type: 'card', selected: true })
    expect(r.board.tabs[0].blocks[0].selected).toBe(false)
    expect(has(r, 'warn', 'blocks[0].selected', 'needs a detail')).toBe(true)
  })

  it('detail shorthands: string, object with aliases, empty and JSON string', () => {
    expect(blk({ type: 'card', detail: 'plain **md**' }).detail).toEqual({ text: 'plain **md**' })
    expect(blk({ type: 'card', detail: { name: 'N', content: 'C' } }).detail).toEqual({
      title: 'N',
      text: 'C',
    })
    expect(blk({ type: 'card', detail: '{"title":"J","text":"K"}' }).detail).toEqual({
      title: 'J',
      text: 'K',
    })
    expect(blk({ type: 'card', detail: [{ type: 'divider' }] }).detail.blocks).toHaveLength(1)
    const empty = one({ type: 'card', detail: {} })
    expect('detail' in empty.board.tabs[0].blocks[0]).toBe(false)
    expect(has(empty, 'warn', 'blocks[0].detail', 'empty')).toBe(true)
    expect('detail' in blk({ type: 'card', detail: '' })).toBe(false)
  })
})

describe('content blocks', () => {
  it('text: defaults, aliases, arrays and size spellings', () => {
    expect(blk({ type: 'text', text: 'hi' })).toMatchObject({
      text: 'hi',
      size: 'md',
      align: 'start',
      muted: false,
      mono: false,
    })
    expect('tone' in blk({ type: 'text', text: 'hi' })).toBe(false)
    expect(
      blk({ type: 'text', content: 'c', size: 'large', align: 'right', tone: 'warn', muted: true }),
    ).toMatchObject({ text: 'c', size: 'lg', align: 'end', tone: 'amber', muted: true })
    expect(blk({ type: 'text', text: ['a', 'b'] }).text).toBe('a\nb')
    expect(blk({ type: 'text', text: 'a\r\nb\u0000c' }).text).toBe('a\nbc')
    const empty = one({ type: 'text' })
    expect(empty.board.tabs[0].blocks[0].text).toBe('')
    expect(has(empty, 'warn', 'blocks[0]', 'no text')).toBe(true)
  })

  it('heading: level from type, number or string; clamped', () => {
    expect(blk({ type: 'heading', text: 'h' })).toMatchObject({ level: 2, text: 'h' })
    expect(blk({ type: 'heading', text: 'h', level: '3' }).level).toBe(3)
    expect(blk({ type: 'heading', text: 'h', level: 'h1' }).level).toBe(1)
    expect(blk({ type: 'heading', text: 'h', level: 9 }).level).toBe(3)
    expect(blk({ type: 'heading', text: 'h', icon: 'gear', badge: 'new' })).toMatchObject({
      icon: 'gear',
      badge: 'new',
    })
    expect(blk({ type: 'heading', title: 'via title' }).text).toBe('via title')
  })

  it('kv: object form, pairs, "k: v" strings, key/value objects', () => {
    const items = (raw) => blk({ type: 'kv', items: raw }).items
    expect(items({ CPU: '4', RAM: 16, ok: true })).toEqual([
      { k: 'CPU', v: '4', mono: false },
      { k: 'RAM', v: '16', mono: false },
      { k: 'ok', v: 'true', mono: false },
    ])
    expect(
      items([
        ['a', 1],
        ['b', 'two'],
      ]),
    ).toEqual([
      { k: 'a', v: '1', mono: false },
      { k: 'b', v: 'two', mono: false },
    ])
    expect(items(['host: db01', 'port:5432'])).toEqual([
      { k: 'host', v: 'db01', mono: false },
      { k: 'port', v: '5432', mono: false },
    ])
    expect(
      items([
        { key: 'a', value: 1, tone: 'ok', mono: true },
        { label: 'b', value: 'x' },
      ]),
    ).toEqual([
      { k: 'a', v: '1', tone: 'green', mono: true },
      { k: 'b', v: 'x', mono: false },
    ])
    expect(blk({ type: 'kv', items: { a: 1 }, cols: '2' }).cols).toBe(2)
    expect(blk({ type: 'kv', items: { a: 1 } }).cols).toBe(1)
    expect(blk({ type: 'kv', items: { a: 1 }, cols: 9 }).cols).toBe(3)
    expect(has(one({ type: 'kv', items: [] }), 'warn', 'blocks[0]', 'no items')).toBe(true)
  })

  it('list: strings become {text}, options and aliases', () => {
    const l = blk({
      type: 'list',
      items: ['a', { text: 'b', icon: 'check', tone: 'ok' }, { label: 'c' }, 4],
    })
    expect(l.items).toEqual([
      { text: 'a' },
      { text: 'b', icon: 'check', tone: 'green' },
      { text: 'c' },
      { text: '4' },
    ])
    expect(l).toMatchObject({ ordered: false, dense: false })
    expect(blk({ type: 'list', items: ['a'], ordered: true, dense: true })).toMatchObject({
      ordered: true,
      dense: true,
    })
    const bad = one({ type: 'list', items: ['a', null, '', {}, 5, [1]] })
    expect(bad.board.tabs[0].blocks[0].items.map((i) => i.text)).toEqual(['a', '5'])
    expect(warnsOf(bad).length).toBeGreaterThan(1)
  })

  it('code: defaults, aliases and literal (never interpolated) content', () => {
    const c = blk({ type: 'code', code: 'x = {{ not_a_var }}\n' })
    expect(c).toMatchObject({ code: 'x = {{ not_a_var }}', wrap: false, copy: true })
    expect(one({ type: 'code', code: '{{ 1 + }}' }).issues).toEqual([])
    expect(blk({ type: 'code', source: 'a', language: 'Python', filename: 'a.py' })).toMatchObject({
      code: 'a',
      lang: 'python',
      title: 'a.py',
    })
    expect(blk({ type: 'code', code: 'a', maxHeight: 9999 }).maxHeight).toBe(800)
    expect(blk({ type: 'code', code: '\n\n  indented\n\n' }).code).toBe('  indented')
    const r = one({ type: 'code', code: 'a', lang: 'not a language!' })
    expect('lang' in r.board.tabs[0].blocks[0]).toBe(false)
    expect(has(r, 'warn', 'blocks[0].lang')).toBe(true)
    expect(has(one({ type: 'code' }), 'warn', 'blocks[0]', 'empty')).toBe(true)
    const huge = one({ type: 'code', code: 'x'.repeat(LIMITS.code + 10) })
    expect(huge.board.tabs[0].blocks[0].code).toHaveLength(LIMITS.code)
    expect(has(huge, 'warn', 'blocks[0].code', 'clipped')).toBe(true)
  })

  it('stats: items, spark, string items and limits', () => {
    const s = blk({
      type: 'stats',
      items: [
        {
          label: 'Req',
          value: '1.2M',
          delta: '+8%',
          unit: '/s',
          hint: 'last day',
          tone: 'ok',
          icon: 'chart',
          spark: [1, '2', 3, 'x'],
        },
        { name: 'Errors', val: 3 },
        'CPU: 40%',
      ],
    })
    expect(s.items[0]).toEqual({
      label: 'Req',
      value: '1.2M',
      unit: '/s',
      delta: '+8%',
      tone: 'green',
      hint: 'last day',
      icon: 'chart',
      spark: [1, 2, 3],
    })
    expect(s.items[1]).toEqual({ label: 'Errors', value: 3 })
    expect(s.items[2]).toEqual({ label: 'CPU', value: '40%' })
    const many = one({
      type: 'stats',
      items: Array.from({ length: 15 }, (_, i) => ({ label: `l${i}`, value: i })),
    })
    expect(many.board.tabs[0].blocks[0].items).toHaveLength(LIMITS.statsItems)
    expect(has(many, 'warn', 'blocks[0].items', 'only the first 12')).toBe(true)
    const sp = blk({
      type: 'stats',
      items: [{ label: 'a', value: 1, spark: Array.from({ length: 60 }, (_, i) => i) }],
    })
    expect(sp.items[0].spark).toHaveLength(LIMITS.sparkPoints)
  })

  it('progress: defaults, segments, dynamic and bare-expression values', () => {
    expect(blk({ type: 'progress', value: 40 })).toMatchObject({
      value: 40,
      max: 100,
      variant: 'bar',
      format: 'percent',
      animated: false,
    })
    expect('segments' in blk({ type: 'progress', value: 1, segments: 8 })).toBe(false)
    expect(blk({ type: 'progress', value: 1, variant: 'segments' }).segments).toBe(10)
    expect(blk({ type: 'progress', value: 1, variant: 'segments', segments: 99 }).segments).toBe(20)
    expect(
      blk({ type: 'progress', value: '{{ done / total * 100 }}' }, { state: { done: 1, total: 2 } })
        .value,
    ).toBe('{{ done / total * 100 }}')
    const bare = one(
      { type: 'progress', value: 'done / total * 100' },
      { state: { done: 1, total: 2 } },
    )
    expect(bare.board.tabs[0].blocks[0].value).toBe('{{ done / total * 100 }}')
    expect(has(bare, 'warn', 'blocks[0].value', 'treated as the expression')).toBe(true)
    expect(blk({ type: 'progress', value: '45' }).value).toBe(45)
    expect(blk({ type: 'progress', value: 5, max: 0 }).max).toBe(100)
    expect(
      blk({ type: 'progress', value: 5, variant: 'circular', format: 'ratio', tone: 'warn' }),
    ).toMatchObject({ variant: 'ring', format: 'fraction', tone: 'amber' })
    expect(blk({ type: 'progress' }).value).toBe(0)
    expect(blk({ type: 'progress', value: '70%' }).value).toBe(70)
    expect(blk({ type: 'progress', value: ' 50 % ', max: 20 }).value).toBe(10)
  })

  it('chips: strings, objects, set maps and details', () => {
    const c = blk({
      type: 'chips',
      items: [
        'a',
        { label: 'b', tone: 'ok', icon: '⚡', set: { mode: 'fast', n: 2, 'bad-key': 1 } },
        { text: 'c' },
      ],
    })
    expect(c.items[0]).toEqual({ label: 'a' })
    expect(c.items[1]).toEqual({
      label: 'b',
      tone: 'green',
      icon: '⚡',
      set: { mode: 'fast', n: 2 },
    })
    expect(c.items[2]).toEqual({ label: 'c' })
    const d = blk({
      type: 'chips',
      items: [
        { label: 'x', detail: 'more' },
        { label: 'y', id: 'why' },
      ],
    })
    expect(d.items[0]).toMatchObject({ id: expect.any(String), detail: { text: 'more' } })
    expect(d.items[1]).toEqual({ label: 'y', id: 'why' })
  })

  it('callout: default tone, aliases and unknown tones', () => {
    expect(blk({ type: 'callout', text: 'x' })).toMatchObject({ tone: 'info', text: 'x' })
    for (const [given, want] of [
      ['warning', 'warn'],
      ['danger', 'error'],
      ['ok', 'success'],
      ['hint', 'tip'],
      ['muted', 'neutral'],
      ['TIP', 'tip'],
    ]) {
      expect(blk({ type: 'callout', text: 'x', tone: given }).tone).toBe(want)
    }
    expect(
      blk({ type: 'callout', message: 'm', heading: 'h', kind: 'error', icon: 'alert' }),
    ).toMatchObject({ text: 'm', title: 'h', tone: 'error', icon: 'alert' })
    const r = one({ type: 'callout', text: 'x', tone: 'purple' })
    expect(r.board.tabs[0].blocks[0].tone).toBe('info')
    expect(has(r, 'warn', 'blocks[0].tone', 'unknown value')).toBe(true)
  })

  it('divider: optional label', () => {
    expect(blk({ type: 'divider' })).toMatchObject({ type: 'divider' })
    expect(blk({ type: 'divider', label: 'or' }).label).toBe('or')
  })

  it('steps: orientation, statuses, current and shorthand items', () => {
    const s = blk({
      type: 'steps',
      current: 1,
      items: [
        'a',
        { title: 'b', text: 'c', status: 'completed', badge: 'x', icon: 'check' },
        { text: 'only text' },
      ],
    })
    expect(s.current).toBe(1)
    expect(s.orientation).toBe('horizontal')
    expect(s.items[0]).toEqual({ title: 'a' })
    expect(s.items[1]).toEqual({ title: 'b', text: 'c', status: 'done', icon: 'check', badge: 'x' })
    expect(s.items[2].title).toBe('only text')
    const long = blk({ type: 'steps', items: Array.from({ length: 8 }, (_, i) => `s${i}`) })
    expect(long.orientation).toBe('vertical')
    expect('current' in long).toBe(false)
    expect(blk({ type: 'steps', items: ['a'], orientation: 'column' }).orientation).toBe('vertical')
    expect(
      blk({ type: 'steps', items: ['a'], current: '{{ phase }}' }, { state: { phase: 0 } }).current,
    ).toBe('{{ phase }}')
    expect(blk({ type: 'steps', items: ['a'], current: '2' }).current).toBe(2)
    expect(
      blk({
        type: 'steps',
        items: [
          { title: 'x', status: 'failed' },
          { title: 'y', status: 'weird' },
        ],
      }).items.map((i) => i.status),
    ).toEqual(['error', undefined])
  })
})

describe('table', () => {
  it('normalizes string columns and array rows (cells padded to the column count)', () => {
    const t = blk({
      type: 'table',
      columns: ['A', 'B', 'C'],
      rows: [
        [1, 'x'],
        ['p', 'q', 'r', 's'],
        [true, null, 2.5],
      ],
    })
    expect(t.columns).toEqual([
      { label: 'A', align: 'start', mono: false },
      { label: 'B', align: 'start', mono: false },
      { label: 'C', align: 'start', mono: false },
    ])
    expect(t.rows.map((r) => r.cells)).toEqual([
      [1, 'x', ''],
      ['p', 'q', 'r'],
      [true, null, 2.5],
    ])
    expect(t).toMatchObject({ dense: false, striped: true, sortable: false })
    expect(
      has(
        one({ type: 'table', columns: ['A'], rows: [[1, 2]] }),
        'warn',
        'blocks[0].rows[0]',
        'extra cells dropped',
      ),
    ).toBe(true)
  })

  it('column objects: label aliases, key, align, width, mono, tone', () => {
    const t = blk({
      type: 'table',
      columns: [
        { label: 'N', key: 'n', align: 'right', width: 80, mono: true, tone: 'ok' },
        { title: 'Size', width: '30%', align: 'numeric' },
        { key: 'only_key', width: 'wide' },
      ],
      rows: [],
    })
    expect(t.columns[0]).toEqual({
      label: 'N',
      key: 'n',
      align: 'end',
      width: 80,
      mono: true,
      tone: 'green',
    })
    expect(t.columns[1]).toEqual({ label: 'Size', align: 'end', width: '30%', mono: false })
    expect(t.columns[2]).toEqual({
      label: 'only_key',
      key: 'only_key',
      align: 'start',
      mono: false,
    })
  })

  it('projects object rows onto column keys or labels, and reads {cells, detail, tone, id}', () => {
    const t = blk({
      type: 'table',
      columns: [{ label: 'Name', key: 'name' }, 'Size'],
      rows: [
        { name: 'a', Size: 3 },
        { NAME: 'b', size: 4 },
        { cells: ['c', 5], tone: 'warn', id: 'rowc', detail: 'more' },
        { name: 'd' },
      ],
    })
    expect(t.rows[0].cells).toEqual(['a', 3])
    expect(t.rows[1].cells).toEqual(['b', 4])
    expect(t.rows[2]).toMatchObject({
      cells: ['c', 5],
      tone: 'amber',
      id: 'rowc',
      detail: { text: 'more' },
    })
    expect(t.rows[3].cells).toEqual(['d', ''])
    const meta = blk({
      type: 'table',
      columns: ['A'],
      rows: [{ A: 'x', detail: 'd', tone: 'red' }],
    })
    expect(meta.rows[0]).toMatchObject({ cells: ['x'], tone: 'red', detail: { text: 'd' } })
    expect(typeof meta.rows[0].id).toBe('string')
  })

  it('derives columns from object rows, or blank headers from array rows', () => {
    const o = blk({
      type: 'table',
      rows: [
        { id: 1, name: 'a' },
        { id: 2, name: 'b', extra: 'x' },
      ],
    })
    expect(o.columns.map((c) => c.label)).toEqual(['id', 'name', 'extra'])
    expect(o.rows[1].cells).toEqual([2, 'b', 'x'])
    const a = blk({ type: 'table', rows: [[1, 2], [3]] })
    expect(a.columns.map((c) => c.label)).toEqual(['', ''])
    expect(a.rows[1].cells).toEqual([3, ''])
    expect(blk({ type: 'table', headers: ['x'], data: [['y']] }).rows[0].cells).toEqual(['y'])
  })

  it('clips rows/columns, cleans cells and reports an empty table', () => {
    const rows = Array.from({ length: 250 }, (_, i) => [i])
    const t = one({ type: 'table', columns: ['n'], rows })
    expect(t.board.tabs[0].blocks[0].rows).toHaveLength(LIMITS.tableRows)
    expect(has(t, 'warn', 'blocks[0].rows', 'only the first 200')).toBe(true)
    const cols = one({
      type: 'table',
      columns: Array.from({ length: 25 }, (_, i) => `c${i}`),
      rows: [],
    })
    expect(cols.board.tabs[0].blocks[0].columns).toHaveLength(LIMITS.tableCols)
    expect(
      blk({ type: 'table', columns: ['a'], rows: [['x'.repeat(500)], [{ k: 1 }]] }).rows.map(
        (r) => r.cells[0].length,
      ),
    ).toEqual([LIMITS.cell, 7])
    const empty = one({ type: 'table' })
    expect(empty.board).toBeNull()
    expect(has(empty, 'error', 'blocks[0]', 'no columns and no rows')).toBe(true)
    expect(has(one({ type: 'table', columns: ['a'] }), 'warn', 'blocks[0]', 'no rows')).toBe(true)
  })
})

describe('chart', () => {
  it('applies defaults and keeps series data', () => {
    const c = blk({
      type: 'chart',
      labels: ['a', 'b'],
      series: [{ name: 's', data: [1, 2], tone: 'ok' }],
    })
    expect(c).toMatchObject({
      kind: 'bar',
      labels: ['a', 'b'],
      stacked: false,
      legend: false,
      grid: true,
      smooth: false,
      height: 180,
    })
    expect(c.series).toEqual([{ name: 's', data: [1, 2], tone: 'green' }])
    expect('title' in c).toBe(false)
  })

  it('kind aliases, legend defaults and pie behaviour', () => {
    expect(blk({ type: 'chart', kind: 'column', series: [{ data: [1] }] }).kind).toBe('bar')
    expect(blk({ type: 'chart', kind: 'doughnut', series: [{ data: [1] }] })).toMatchObject({
      kind: 'donut',
      legend: true,
    })
    expect(blk({ type: 'chart', kind: 'pie', series: [{ data: [1] }] }).legend).toBe(true)
    expect(blk({ type: 'chart', series: [{ data: [1] }, { data: [2] }] }).legend).toBe(true)
    expect(
      blk({ type: 'chart', kind: 'line', legend: false, series: [{ data: [1] }, { data: [2] }] })
        .legend,
    ).toBe(false)
    const r = one({ type: 'chart', kind: 'scatter', series: [{ data: [1] }] })
    expect(r.board.tabs[0].blocks[0].kind).toBe('bar')
    expect(has(r, 'warn', 'blocks[0].kind', 'unknown value')).toBe(true)
  })

  it('pads labels to the data length and warns about a mismatch', () => {
    const c = blk({ type: 'chart', series: [{ data: [5, 6, 7] }] })
    expect(c.labels).toEqual(['1', '2', '3'])
    const r = one({ type: 'chart', labels: ['a'], series: [{ data: [1, 2] }] })
    expect(r.board.tabs[0].blocks[0].labels).toEqual(['a', '2'])
    expect(has(r, 'warn', 'blocks[0].labels', '1 labels but a series has 2 values')).toBe(true)
  })

  it('accepts Chart.js datasets, bare data, label→value maps and point lists', () => {
    const ds = blk({
      type: 'chart',
      labels: ['x', 'y'],
      datasets: [
        { label: 'one', data: [1, 2] },
        { label: 'two', data: [3, 4] },
      ],
    })
    expect(ds.series.map((s) => s.name)).toEqual(['one', 'two'])
    const bare = blk({ type: 'chart', labels: ['x', 'y'], data: [3, 4] })
    expect(bare.series).toEqual([{ data: [3, 4] }])
    const map = blk({ type: 'chart', kind: 'pie', data: { Chrome: 60, Safari: 30 } })
    expect(map.labels).toEqual(['Chrome', 'Safari'])
    expect(map.series[0].data).toEqual([60, 30])
    const named = blk({ type: 'chart', series: { a: [1, 2], b: [3, 4] } })
    expect(named.series.map((s) => s.name)).toEqual(['a', 'b'])
    const points = blk({
      type: 'chart',
      data: [
        { label: 'A', value: 1 },
        { name: 'B', y: 2 },
      ],
    })
    expect(points.labels).toEqual(['A', 'B'])
    expect(points.series[0].data).toEqual([1, 2])
    expect(
      blk({
        type: 'chart',
        series: [
          [1, 2],
          [3, 4],
        ],
      }).series,
    ).toHaveLength(2)
  })

  it('coerces numeric strings, keeps expressions, replaces junk with 0', () => {
    const r = one(
      { type: 'chart', series: [{ data: ['3', '{{ x * 2 }}', 'oops', null, 4] }] },
      { state: { x: 1 } },
    )
    expect(r.board.tabs[0].blocks[0].series[0].data).toEqual([3, '{{ x * 2 }}', 0, 0, 4])
    expect(warnsOf(r).length).toBeGreaterThan(0)
  })

  it('clips series and points, reports a chart without data', () => {
    const many = Array.from({ length: 10 }, () => ({ data: [1] }))
    expect(blk({ type: 'chart', series: many }).series).toHaveLength(LIMITS.chartSeries)
    expect(
      blk({ type: 'chart', series: [{ data: Array.from({ length: 300 }, (_, i) => i) }] }).series[0]
        .data,
    ).toHaveLength(LIMITS.chartPoints)
    for (const bad of [
      { type: 'chart' },
      { type: 'chart', series: [] },
      { type: 'chart', series: [{ data: [] }] },
    ]) {
      const r = one(bad)
      expect(r.board).toBeNull()
      expect(errorsOf(r).some((e) => e.message.includes('no series data'))).toBe(true)
    }
    expect(blk({ type: 'chart', series: [{ data: [1] }], height: 9999 }).height).toBe(
      LIMITS.chartHeight[1],
    )
  })
})

describe('diagram', () => {
  const node = (id, extra = {}) => ({ id, label: id.toUpperCase(), ...extra })

  it('applies node and edge defaults', () => {
    const d = blk({
      type: 'diagram',
      nodes: [node('a'), node('b')],
      edges: [{ from: 'a', to: 'b' }],
    })
    expect(d).toMatchObject({ direction: 'LR', curve: 'smooth' })
    expect(d.nodes[0]).toEqual({
      id: 'a',
      label: 'A',
      shape: 'box',
      highlight: false,
      pulse: false,
    })
    expect(d.edges[0]).toEqual({
      from: 'a',
      to: 'b',
      style: 'solid',
      animated: false,
      arrow: 'end',
    })
    expect('nodeGap' in d).toBe(false)
  })

  it('reads node fields and aliases', () => {
    const d = blk({
      type: 'diagram',
      nodes: [
        {
          id: 'q',
          name: 'Queue',
          description: 'sub',
          shape: 'database',
          tone: 'warn',
          badge: 'x',
          status: 'success',
          icon: 'queue',
          detail: 'd',
        },
        'Plain label',
      ],
    })
    expect(d.nodes[0]).toMatchObject({
      id: 'q',
      label: 'Queue',
      sub: 'sub',
      shape: 'db',
      tone: 'amber',
      badge: 'x',
      status: 'ok',
      icon: 'queue',
    })
    expect(d.nodes[0].detail).toEqual({ text: 'd' })
    expect(d.nodes[1]).toMatchObject({ id: 'Plain_label', label: 'Plain label' })
  })

  it('direction, curve and gaps', () => {
    expect(blk({ type: 'diagram', nodes: [node('a')], direction: 'td' }).direction).toBe('TB')
    expect(blk({ type: 'diagram', nodes: [node('a')], direction: 'rl' }).direction).toBe('RL')
    expect(blk({ type: 'diagram', nodes: [node('a')], direction: 'diagonal' }).direction).toBe('LR')
    expect(
      blk({
        type: 'diagram',
        nodes: [node('a')],
        curve: 'orthogonal',
        nodeGap: 20,
        rankGap: 5000,
        height: 300,
      }),
    ).toMatchObject({ curve: 'orthogonal', nodeGap: 20, rankGap: 400, height: 300 })
  })

  it('accepts edges as strings, lists, aliases and label references', () => {
    const d = blk({
      type: 'diagram',
      nodes: [node('a'), node('b'), node('c', { label: 'Third' })],
      edges: [
        'a -> b: go',
        ['b', 'c'],
        { source: 'a', target: 'Third', dashed: true, text: 'lbl' },
        'c <-> a',
      ],
    })
    expect(d.edges.map((e) => [e.from, e.to])).toEqual([
      ['a', 'b'],
      ['b', 'c'],
      ['a', 'c'],
      ['c', 'a'],
    ])
    expect(d.edges[0].label).toBe('go')
    expect(d.edges[2]).toMatchObject({ style: 'dashed', label: 'lbl' })
    expect(d.edges[3].arrow).toBe('both')
    expect(
      blk({
        type: 'diagram',
        nodes: [node('a'), node('b')],
        links: [
          { from: 'a', to: 'b', arrow: 'none', style: 'dotted', animated: true, tone: 'red' },
        ],
      }).edges[0],
    ).toMatchObject({ arrow: 'none', style: 'dotted', animated: true, tone: 'red' })
  })

  it('drops edges to unknown nodes with a warning but keeps self-loops', () => {
    const r = one({
      type: 'diagram',
      nodes: [node('a')],
      edges: [{ from: 'a', to: 'zzz' }, { from: 'a', to: 'a' }, { from: 'a' }],
    })
    const d = r.board.tabs[0].blocks[0]
    expect(d.edges).toEqual([{ from: 'a', to: 'a', style: 'solid', animated: false, arrow: 'end' }])
    expect(has(r, 'warn', 'blocks[0].edges[0]', '"zzz" is not a node id')).toBe(true)
    expect(has(r, 'warn', 'blocks[0].edges[2]', 'needs "from" and "to"')).toBe(true)
  })

  it('accepts an object map of nodes and derives ids when missing', () => {
    const d = blk({
      type: 'diagram',
      nodes: { api: { label: 'API' }, db: 'Database' },
      edges: [{ from: 'api', to: 'db' }],
    })
    expect(d.nodes.map((n) => [n.id, n.label])).toEqual([
      ['api', 'API'],
      ['db', 'Database'],
    ])
    const r = one({
      type: 'diagram',
      nodes: [{ label: 'Same' }, { label: 'Same' }, { label: 'Other thing' }],
    })
    expect(r.board.tabs[0].blocks[0].nodes.map((n) => n.id)).toEqual([
      'Same',
      'Same-2',
      'Other_thing',
    ])
    expect(has(r, 'warn', 'blocks[0].nodes[0]', 'no "id"')).toBe(true)
  })

  it('errors without nodes or with duplicate node ids; clips big graphs', () => {
    expect(has(one({ type: 'diagram', nodes: [] }), 'error', 'blocks[0].nodes', 'no nodes')).toBe(
      true,
    )
    expect(has(one({ type: 'diagram' }), 'error', 'blocks[0].nodes', 'no nodes')).toBe(true)
    expect(
      has(
        one({ type: 'diagram', nodes: [node('a'), node('a')] }),
        'error',
        'blocks[0].nodes[1].id',
        'duplicate id',
      ),
    ).toBe(true)
    const nodes = Array.from({ length: 70 }, (_, i) => node(`n${i}`))
    expect(blk({ type: 'diagram', nodes }).nodes).toHaveLength(LIMITS.diagramNodes)
    const edges = Array.from({ length: 160 }, () => ({ from: 'n0', to: 'n1' }))
    expect(blk({ type: 'diagram', nodes, edges }).edges).toHaveLength(LIMITS.diagramEdges)
  })
})

describe('html', () => {
  // html blocks are off unless allowHtml is exactly true, so these tests opt in
  const allowed = (block) => norm({ blocks: [block] }, { allowHtml: true })
  const allowedBlock = (block) => allowed(block).board?.tabs[0].blocks[0]

  it('applies defaults and keeps the markup verbatim', () => {
    const h = allowedBlock({
      type: 'html',
      html: '  <div>{{ literal }}</div>\n<script>1</script> ',
    })
    expect(h).toMatchObject({
      html: '<div>{{ literal }}</div>\n<script>1</script>',
      height: 240,
      autoHeight: true,
    })
    expect(
      allowedBlock({ type: 'html', html: 'x', height: 5000, autoHeight: false, title: 'T' }),
    ).toMatchObject({ height: 800, autoHeight: false, title: 'T' })
    expect(allowed({ type: 'html', html: '{{ 1 + }}' }).issues).toEqual([])
  })

  it('is rejected unless allowHtml is exactly true (fail closed)', () => {
    const spec = { blocks: [{ type: 'html', html: '<b/>' }] }
    // no second argument, and every option value other than the boolean true
    expect(normalizeBoard(spec).board).toBeNull()
    for (const options of [
      undefined,
      null,
      {},
      { maxBlocks: 10 },
      { allowHtml: undefined },
      { allowHtml: false },
      { allowHtml: 'true' },
      { allowHtml: 1 },
    ]) {
      const off = normalizeBoard(spec, options)
      expect(off.board, JSON.stringify(options)).toBeNull()
      expect(has(off, 'error', 'blocks[0]', 'html blocks are disabled')).toBe(true)
    }
    expect(normalizeBoard(spec, { allowHtml: true }).board).not.toBeNull()
  })

  it('clips huge markup', () => {
    const huge = allowedBlock({ type: 'html', html: 'x'.repeat(LIMITS.html + 5) })
    expect(huge.html).toHaveLength(LIMITS.html)
  })
})

// @@APPEND@@
