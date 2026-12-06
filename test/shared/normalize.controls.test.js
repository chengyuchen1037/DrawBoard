import { describe, expect, it } from 'vitest'
import { LIMITS } from '../../src/shared/limits.js'
import { blk, errorsOf, has, norm, one } from '../fixtures/norm-helpers.js'

describe('controls: ids', () => {
  it('require an id that is a valid variable name', () => {
    for (const type of ['slider', 'toggle', 'choice', 'input', 'player']) {
      const extra = type === 'choice' ? { options: ['a'] } : type === 'player' ? { max: 3 } : {}
      const missing = one({ type, ...extra })
      expect(missing.board, type).toBeNull()
      expect(has(missing, 'error', 'blocks[0]', 'needs an "id"')).toBe(true)
      const dashed = one({ type, id: 'my-control', ...extra })
      expect(has(dashed, 'error', 'blocks[0].id', 'not a valid variable name')).toBe(true)
      expect(errorsOf(dashed)[0].hint).toContain('my_control')
      expect(one({ type, id: 'ok_name', ...extra }).board).not.toBeNull()
    }
  })

  it('reject reserved, forbidden and duplicate names', () => {
    for (const id of ['selected', 'tab', 'tabIndex']) {
      expect(has(one({ type: 'toggle', id }), 'error', 'blocks[0].id', 'reserved')).toBe(true)
    }
    expect(one({ type: 'toggle', id: '__proto__' }).board).toBeNull()
    expect(one({ type: 'toggle', id: 'constructor' }).board).toBeNull()
    expect(one({ type: 'toggle', id: 'a.b' }).board).toBeNull()
    expect(one({ type: 'toggle', id: '1abc' }).board).toBeNull()
    const dup = norm({
      blocks: [
        { type: 'toggle', id: 'x' },
        { type: 'slider', id: 'x' },
      ],
    })
    expect(dup.board).toBeNull()
    expect(has(dup, 'error', 'blocks[1].id', 'duplicate id "x"')).toBe(true)
  })
})

describe('slider / toggle / choice / input / player values', () => {
  it('slider: defaults and value precedence (block → state → min)', () => {
    expect(blk({ type: 'slider', id: 'n' })).toMatchObject({
      min: 0,
      max: 100,
      step: 1,
      value: 0,
      format: 'number',
    })
    expect(blk({ type: 'slider', id: 'n', min: 5, max: 9 }).value).toBe(5)
    expect(blk({ type: 'slider', id: 'n', value: 30 }, { state: { n: 70 } }).value).toBe(30)
    expect(blk({ type: 'slider', id: 'n' }, { state: { n: 70 } }).value).toBe(70)
    expect(blk({ type: 'slider', id: 'n' }, { state: { n: '70' } }).value).toBe(70)
    expect(blk({ type: 'slider', id: 'n' }, { state: { n: 'abc' } }).value).toBe(0)
  })

  it('slider: clamps, swaps, repairs and validates', () => {
    const over = one({ type: 'slider', id: 'n', max: 10, value: 50 })
    expect(over.board.tabs[0].blocks[0].value).toBe(10)
    expect(has(over, 'warn', 'blocks[0].value', 'above the maximum')).toBe(true)
    const fromState = one({ type: 'slider', id: 'n', max: 10 }, { state: { n: 99 } })
    expect(fromState.board.tabs[0].blocks[0].value).toBe(10)
    expect(has(fromState, 'warn', 'state.n', 'clamped')).toBe(true)
    expect(blk({ type: 'slider', id: 'n', min: 10, max: 0 })).toMatchObject({ min: 0, max: 10 })
    expect(blk({ type: 'slider', id: 'n', min: 3, max: 3 }).max).toBe(4)
    expect(blk({ type: 'slider', id: 'n', step: 0 }).step).toBe(1)
    expect(blk({ type: 'slider', id: 'n', max: '10', step: '2' })).toMatchObject({
      max: 10,
      step: 2,
    })
    expect(
      blk({ type: 'slider', id: 'n', format: 'percentage', unit: '%', hint: 'h', label: 'L' }),
    ).toMatchObject({ format: 'percent', unit: '%', hint: 'h', label: 'L' })
    expect(blk({ type: 'slider', id: 'n', marks: [0, 50, 500, 'x', '75'] }).marks).toEqual([
      0, 50, 75,
    ])
  })

  it('toggle: boolean values from block, strings or state', () => {
    expect(blk({ type: 'toggle', id: 't' }).value).toBe(false)
    expect(blk({ type: 'toggle', id: 't', value: true }).value).toBe(true)
    expect(blk({ type: 'toggle', id: 't', value: 'true' }).value).toBe(true)
    expect(blk({ type: 'toggle', id: 't' }, { state: { t: true } }).value).toBe(true)
    expect(blk({ type: 'toggle', id: 't', value: false }, { state: { t: true } }).value).toBe(false)
    expect(blk({ type: 'checkbox', id: 't', label: 'L', hint: 'H' })).toMatchObject({
      type: 'toggle',
      label: 'L',
      hint: 'H',
    })
  })

  it('choice: option shorthands, defaults and value validation', () => {
    const c = blk({
      type: 'choice',
      id: 'c',
      options: [
        'a',
        { value: 'b', label: 'B', hint: 'h', icon: 'gear', tone: 'ok' },
        { label: 'Only label' },
        4,
      ],
    })
    expect(c.options).toEqual([
      { value: 'a', label: 'a' },
      { value: 'b', label: 'B', hint: 'h', icon: 'gear', tone: 'green' },
      { value: 'Only label', label: 'Only label' },
      { value: '4', label: '4' },
    ])
    expect(c).toMatchObject({ multiple: false, variant: 'pills', value: 'a' })
    expect(blk({ type: 'choice', id: 'c', options: ['a', 'b'], value: 'b' }).value).toBe('b')
    expect(blk({ type: 'choice', id: 'c', options: ['a', 'b'] }, { state: { c: 'b' } }).value).toBe(
      'b',
    )
    const bad = one({ type: 'choice', id: 'c', options: ['a', 'b'], value: 'zzz' })
    expect(bad.board.tabs[0].blocks[0].value).toBe('a')
    expect(has(bad, 'warn', 'blocks[0].value', 'not one of the options')).toBe(true)
    expect(
      blk({ type: 'choice', id: 'c', options: { prod: 'Production', dev: 'Dev' } }).options,
    ).toEqual([
      { value: 'prod', label: 'Production' },
      { value: 'dev', label: 'Dev' },
    ])
    expect(blk({ type: 'choice', id: 'c', options: ['a', 'a', 'b'] }).options).toHaveLength(2)
    expect(blk({ type: 'choice', id: 'c', options: ['a'], variant: 'segmented' }).variant).toBe(
      'pills',
    )
    expect(blk({ type: 'choice', id: 'c', options: ['a'], variant: 'cards' }).variant).toBe('cards')
    expect(
      blk({ type: 'choice', id: 'c', options: Array.from({ length: 30 }, (_, i) => `o${i}`) })
        .options,
    ).toHaveLength(LIMITS.choiceOptions)
    expect(has(one({ type: 'choice', id: 'c' }), 'error', 'blocks[0].options', 'no options')).toBe(
      true,
    )
    expect(one({ type: 'choice', id: 'c', options: [] }).board).toBeNull()
  })

  it('choice: multiple selection values', () => {
    const m = blk({ type: 'choice', id: 'c', multiple: true, options: ['a', 'b', 'c'] })
    expect(m.value).toEqual([])
    expect(
      blk({
        type: 'choice',
        id: 'c',
        multiple: true,
        options: ['a', 'b', 'c'],
        value: ['a', 'c', 'zz'],
      }).value,
    ).toEqual(['a', 'c'])
    expect(
      blk({
        type: 'choice',
        id: 'c',
        multiple: true,
        options: ['a', 'b', 'c'],
        max: 2,
        value: ['a', 'b', 'c'],
      }),
    ).toMatchObject({ value: ['a', 'b'], max: 2 })
    expect(
      blk({ type: 'choice', id: 'c', multiple: true, options: ['a', 'b'] }, { state: { c: ['b'] } })
        .value,
    ).toEqual(['b'])
    expect('max' in blk({ type: 'choice', id: 'c', options: ['a', 'b'], max: 1 })).toBe(false)
  })

  it('input: kinds, rows, limits and value precedence', () => {
    expect(blk({ type: 'input', id: 'i' })).toMatchObject({
      kind: 'text',
      multiline: false,
      value: '',
    })
    expect('rows' in blk({ type: 'input', id: 'i' })).toBe(false)
    expect(blk({ type: 'input', id: 'i', multiline: true })).toMatchObject({
      multiline: true,
      rows: 3,
    })
    expect(
      blk({ type: 'input', id: 'i', multiline: true, rows: 99, maxLength: 99999 }),
    ).toMatchObject({ rows: 12, maxLength: 2000 })
    expect(blk({ type: 'input', id: 'i', placeholder: 'p', label: 'L' })).toMatchObject({
      placeholder: 'p',
      label: 'L',
    })
    expect(blk({ type: 'input', id: 'n', kind: 'number' }).value).toBe(0)
    expect(blk({ type: 'input', id: 'n', kind: 'numeric', value: '5' })).toMatchObject({
      kind: 'number',
      value: 5,
    })
    expect(blk({ type: 'input', id: 'i', value: 'a' }, { state: { i: 'b' } }).value).toBe('a')
    expect(blk({ type: 'input', id: 'i' }, { state: { i: 'b' } }).value).toBe('b')
    expect(blk({ type: 'input', id: 'i', value: '' }, { state: { i: 'b' } }).value).toBe('')
    expect(blk({ type: 'input', id: 'i', maxLength: 3, value: 'abcdef' }).value).toHaveLength(3)
    expect(blk({ type: 'input', id: 'n', kind: 'number' }, { state: { n: 42 } }).value).toBe(42)
  })

  it('player: requires max, applies defaults, clamps the value', () => {
    expect(blk({ type: 'player', id: 'p', max: 4 })).toMatchObject({
      min: 0,
      max: 4,
      step: 1,
      value: 0,
      interval: 1200,
      autoplay: false,
      loop: true,
    })
    expect(
      blk({
        type: 'player',
        id: 'p',
        max: '4',
        value: 2,
        interval: 50,
        autoplay: true,
        loop: false,
        label: 'Step {{ p }}',
      }),
    ).toMatchObject({
      max: 4,
      value: 2,
      interval: 300,
      autoplay: true,
      loop: false,
      label: 'Step {{ p }}',
    })
    expect(blk({ type: 'player', id: 'p', max: 4 }, { state: { p: 3 } }).value).toBe(3)
    expect(blk({ type: 'player', id: 'p', max: 4, value: 99 }).value).toBe(4)
    expect(blk({ type: 'player', id: 'p', min: 1, max: 4 }).value).toBe(1)
    const noMax = one({ type: 'player', id: 'p' })
    expect(noMax.board).toBeNull()
    expect(has(noMax, 'error', 'blocks[0]', 'needs "max"')).toBe(true)
    for (const max of [0, -2, 'many'])
      expect(one({ type: 'player', id: 'p', max }).board).toBeNull()
    const inverted = one({ type: 'player', id: 'p', min: 9, max: 4 })
    expect(inverted.board.tabs[0].blocks[0].min).toBe(3)
    expect(has(inverted, 'warn', 'blocks[0].min', 'must be below max')).toBe(true)
  })
})

describe('actions', () => {
  it('applies item defaults and keeps the action fields', () => {
    const a = blk({ type: 'actions', items: [{ label: 'Go', send: 'do it' }] })
    expect(a.align).toBe('start')
    expect(a.items).toEqual([
      { label: 'Go', send: 'do it', tone: 'neutral', primary: false, disabled: false },
    ])
    const full = blk({
      type: 'actions',
      align: 'end',
      items: [
        {
          label: 'X',
          send: 's',
          draft: 'd',
          set: { n: 1, flag: true, txt: 'a', list: ['p'] },
          select: 'node',
          primary: true,
          icon: 'bolt',
          confirm: 'Sure?',
          disabled: '{{ n > 3 }}',
          hint: 'tip',
        },
      ],
    })
    expect(full.align).toBe('end')
    expect(full.items[0]).toEqual({
      label: 'X',
      send: 's',
      draft: 'd',
      set: { n: 1, flag: true, txt: 'a', list: ['p'] },
      select: 'node',
      tone: 'primary',
      primary: true,
      icon: 'bolt',
      confirm: 'Sure?',
      disabled: '{{ n > 3 }}',
      hint: 'tip',
    })
  })

  it('reconciles tone and primary', () => {
    const items = blk({
      type: 'actions',
      items: [
        { label: 'a', send: 'x', tone: 'danger' },
        { label: 'b', send: 'x', tone: 'primary' },
        { label: 'c', send: 'x', primary: true, tone: 'success' },
        { label: 'd', send: 'x', tone: 'destructive' },
        { label: 'e', send: 'x', tone: 'secondary' },
      ],
    }).items
    expect(items.map((i) => [i.tone, i.primary])).toEqual([
      ['danger', false],
      ['primary', true],
      ['success', true],
      ['danger', false],
      ['neutral', false],
    ])
  })

  it('accepts string items, buttons alias and a block that is itself a button', () => {
    const s = one({ type: 'actions', items: ['Yes', 'No'] })
    expect(s.board.tabs[0].blocks[0].items.map((i) => [i.label, i.send])).toEqual([
      ['Yes', 'Yes'],
      ['No', 'No'],
    ])
    expect(has(s, 'warn', 'blocks[0].items[0]', 'action given as text')).toBe(true)
    expect(blk({ type: 'actions', buttons: [{ label: 'a', send: 'x' }] }).items).toHaveLength(1)
    expect(blk({ type: 'actions', label: 'Direct', send: 'hello' }).items[0]).toMatchObject({
      label: 'Direct',
      send: 'hello',
    })
  })

  it('requires one of send/draft/set/select (error) and a label (warning)', () => {
    const none = one({ type: 'actions', items: [{ label: 'Go' }, { label: 'Ok', send: 'x' }] })
    expect(none.board).toBeNull()
    expect(has(none, 'error', 'blocks[0].items[0]', 'at least one of')).toBe(true)
    expect(errorsOf(none)).toHaveLength(1)
    const noLabel = one({ type: 'actions', items: [{ send: 'Deploy now' }] })
    expect(noLabel.board.tabs[0].blocks[0].items[0].label).toBe('Deploy now')
    expect(has(noLabel, 'warn', 'blocks[0].items[0]', 'no "label"')).toBe(true)
    expect(
      one({ type: 'actions', items: [{ label: 'Reset', set: { a: 1 } }] }).board,
    ).not.toBeNull()
    expect(one({ type: 'actions', items: [{ label: 'Open', select: 'x' }] }).board).not.toBeNull()
  })

  it('handles confirm booleans, bad set keys and clips', () => {
    const r = one({
      type: 'actions',
      items: [
        { label: 'a', send: 'x', confirm: true },
        { label: 'b', set: { 'bad-key': 1, ok: 2, tab: 3 } },
        { label: 'c', send: 's'.repeat(3000) },
      ],
    })
    const items = r.board.tabs[0].blocks[0].items
    expect(items[0].confirm).toBe('Are you sure?')
    expect(items[1].set).toEqual({ ok: 2 })
    expect(items[2].send).toHaveLength(LIMITS.send)
    expect(has(r, 'warn', 'blocks[0].items[1].set.bad-key', 'not a settable variable name')).toBe(
      true,
    )
    expect(
      blk({
        type: 'actions',
        items: Array.from({ length: 15 }, (_, i) => ({ label: `a${i}`, send: 'x' })),
      }).items,
    ).toHaveLength(LIMITS.actionItems)
  })
})
