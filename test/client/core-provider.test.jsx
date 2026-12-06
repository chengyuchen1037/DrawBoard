// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act } from '@testing-library/react'
import {
  detectScheme,
  initialVars,
  SEND_RESET_MS,
  translate,
} from '../../src/client/board/provider.jsx'
import { EN, ZH } from '../../src/client/board/strings-core.js'
import { LIMITS } from '../../src/shared/limits.js'
import { deepFreeze, fakeHost, norm, renderProvider } from './helpers/board.jsx'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const TWO_TABS = {
  title: 'T',
  state: { n: 1, label: 'x' },
  tabs: [
    {
      id: 't1',
      label: 'One',
      selected: 'c1',
      blocks: [
        { type: 'card', id: 'c1', title: 'C1', detail: 'one' },
        { type: 'card', id: 'c1b', title: 'C1b', detail: 'one b' },
        { type: 'toggle', id: 'tg' },
        { type: 'slider', id: 's', min: 0, max: 10, value: 2 },
      ],
    },
    { id: 't2', label: 'Two', blocks: [{ type: 'card', id: 'c2', title: 'C2', detail: 'two' }] },
  ],
}

describe('initialVars', () => {
  it('derives control defaults and keeps valid board state', () => {
    const board = {
      state: { extra: 'x', bad: { a: 1 }, 'bad-name': 1, selected: 'nope' },
      tabs: [
        {
          id: 't',
          blocks: [
            { type: 'slider', id: 's', min: 5, max: 10 },
            { type: 'toggle', id: 'tg' },
            { type: 'choice', id: 'c', options: [{ value: 'a' }, { value: 'b' }] },
            { type: 'choice', id: 'm', multiple: true, options: ['x', 'y'] },
            { type: 'input', id: 'i' },
            { type: 'input', id: 'n', kind: 'number' },
            { type: 'player', id: 'p', min: 2, max: 9 },
            {
              type: 'card',
              id: 'k',
              children: [{ type: 'slider', id: 'nested', value: 7, max: 20 }],
            },
          ],
        },
      ],
    }
    expect(initialVars(board)).toEqual({
      extra: 'x',
      s: 5,
      tg: false,
      c: 'a',
      m: [],
      i: '',
      n: '',
      p: 2,
      nested: 7,
    })
  })

  it('applies block value → state → default precedence and clamps', () => {
    const slider = (extra) => ({
      state: { s: 8 },
      tabs: [{ id: 't', blocks: [{ type: 'slider', id: 's', min: 0, max: 10, ...extra }] }],
    })
    expect(initialVars(slider({})).s).toBe(8)
    expect(initialVars(slider({ value: 6 })).s).toBe(6)
    expect(initialVars({ ...slider({}), state: { s: 99 } }).s).toBe(10)
    const choice = {
      state: { m: ['x', 'zzz', 'y'], c: 'staging' },
      tabs: [
        {
          id: 't',
          blocks: [
            { type: 'choice', id: 'm', multiple: true, options: ['x', 'y'] },
            { type: 'choice', id: 'c', options: ['prod', 'dev'] },
          ],
        },
      ],
    }
    expect(initialVars(choice)).toEqual({ m: ['x', 'y'], c: 'staging' })
    const player = {
      tabs: [{ id: 't', blocks: [{ type: 'player', id: 'p', min: 0, max: 4, value: 100 }] }],
    }
    expect(initialVars(player).p).toBe(4)
  })

  it('never throws on garbage and does not mutate the board', () => {
    expect(initialVars(null)).toEqual({})
    expect(initialVars({ tabs: 'nope', state: 5 })).toEqual({})
    const board = deepFreeze({
      state: { a: 1 },
      tabs: [{ id: 't', blocks: [{ type: 'toggle', id: 'x' }] }],
    })
    expect(initialVars(board)).toEqual({ a: 1, x: false })
  })
})

describe('expressions & scope', () => {
  it('evaluates text/value/bool/num against variables and selection', () => {
    const { rt } = renderProvider({ ...TWO_TABS, state: { a: 2, name: 'Bob' } })
    expect(rt.text('{{ a * 3 }} units')).toBe('6 units')
    expect(rt.value('{{ a }}')).toBe(2)
    expect(rt.value('plain')).toBe('plain')
    expect(rt.bool('{{ a > 1 }}')).toBe(true)
    expect(rt.bool('{{ a > 5 }}', true)).toBe(false)
    expect(rt.num('{{ a + 1 }}')).toBe(3)
    expect(rt.num(undefined, 7)).toBe(7)
    expect(rt.text(undefined)).toBe('')
    expect(rt.text(null)).toBe('')
    expect(rt.text(42)).toBe('42')
    expect(rt.text('{{ nope }}')).toBe('—')
    expect(rt.text('{{ selected }}|{{ tab }}|{{ tabIndex }}')).toBe('c1|t1|0')
  })

  it('exposes variables, selection and tab through scope', () => {
    const { rt } = renderProvider(TWO_TABS)
    expect(rt.scope).toMatchObject({
      n: 1,
      s: 2,
      tg: false,
      selected: 'c1',
      tab: 't1',
      tabIndex: 0,
    })
    act(() => rt.setTab('t2'))
    expect(rt.scope).toMatchObject({ selected: '', tab: 't2', tabIndex: 1 })
  })

  it('resolves tones through b.tone()', () => {
    const { rt } = renderProvider({ ...TWO_TABS, accent: 'purple' })
    expect(rt.tone('ok')).toBe('green')
    expect(rt.tone('@accent')).toBe('purple')
    expect(rt.tone('nope')).toBe('neutral')
    expect(rt.tone(undefined)).toBe('neutral')
    expect(rt.tone('pink')).toBe('pink')
  })
})

describe('variables', () => {
  it('setVar/setVars update, ignore bad names and support updater functions', () => {
    const { rt } = renderProvider(TWO_TABS)
    act(() => rt.setVar('n', 5))
    expect(rt.vars.n).toBe(5)
    act(() => rt.setVar('n', (prev) => prev + 1))
    expect(rt.vars.n).toBe(6)
    act(() =>
      rt.setVars({ label: 'y', tg: true, 'bad-name': 1, selected: 'hack', tab: 'x', __proto__: 1 }),
    )
    expect(rt.vars.label).toBe('y')
    expect(rt.vars.tg).toBe(true)
    expect(rt.vars['bad-name']).toBeUndefined()
    expect(rt.scope.selected).toBe('c1')
    expect(rt.scope.tab).toBe('t1')
    act(() => rt.setVar('n', Number.NaN))
    act(() => rt.setVar('label', { evil: true }))
    expect(rt.vars.n).toBe(6)
    expect(rt.vars.label).toBe('y')
  })

  it('keeps arrays as string arrays and bails out on equal values', () => {
    const { rt } = renderProvider(TWO_TABS)
    act(() => rt.setVar('tags', ['a', 'b', 3, {}]))
    expect(rt.vars.tags).toEqual(['a', 'b', '3'])
    const before = rt.vars
    act(() => rt.setVar('n', 1))
    expect(rt.vars).toBe(before)
  })

  it('tracks dirty and reset() restores variables, selection and tab', () => {
    const { rt } = renderProvider(TWO_TABS)
    expect(rt.dirty).toBe(false)
    const epoch = rt.epoch
    act(() => {
      rt.setVar('n', 9)
      rt.toggleSelect('c1b')
      rt.setTab('t2')
    })
    expect(rt.dirty).toBe(true)
    act(() => rt.reset())
    expect(rt.vars.n).toBe(1)
    expect(rt.selected).toBe('c1')
    expect(rt.tabId).toBe('t1')
    expect(rt.dirty).toBe(false)
    expect(rt.epoch).toBe(epoch + 1)
  })
})

describe('tabs & selection', () => {
  it('starts from tab.selected and toggles per tab', () => {
    const { rt } = renderProvider(TWO_TABS)
    expect(rt.selected).toBe('c1')
    expect(rt.isSelected('c1')).toBe(true)
    expect(rt.isSelected('c1b')).toBe(false)
    act(() => rt.toggleSelect('c1b'))
    expect(rt.selected).toBe('c1b')
    act(() => rt.toggleSelect('c1b'))
    expect(rt.selected).toBe('')
    act(() => rt.setTab('t2'))
    act(() => rt.toggleSelect('c2'))
    expect(rt.selected).toBe('c2')
    act(() => rt.setTab('t1'))
    expect(rt.selected).toBe('')
    act(() => rt.setTab('t2'))
    expect(rt.selected).toBe('c2')
  })

  it('select() sets, clears, switches to the owning tab and ignores unknown ids', () => {
    const { rt } = renderProvider(TWO_TABS)
    act(() => rt.select('c2'))
    expect(rt.tabId).toBe('t2')
    expect(rt.selected).toBe('c2')
    act(() => rt.select('c2'))
    expect(rt.selected).toBe('c2')
    act(() => rt.select(null))
    expect(rt.selected).toBe('')
    act(() => rt.select('ghost'))
    expect(rt.selected).toBe('')
    act(() => rt.toggleSelect(''))
    act(() => rt.setTab('nope'))
    expect(rt.tabId).toBe('t2')
  })

  it('indexes selectables and exposes tabs', () => {
    const { rt } = renderProvider(TWO_TABS)
    expect([...rt.selectables.keys()].sort()).toEqual(['c1', 'c1b', 'c2'])
    expect(rt.tabs.map((t) => t.id)).toEqual(['t1', 't2'])
    expect(rt.tab.id).toBe('t1')
  })
})

describe('send / draft', () => {
  it('sends trimmed text, walks sending → sent → idle and returns the host result', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const host = fakeHost()
    const { rt } = renderProvider(TWO_TABS, { host })
    expect(rt.sendState).toEqual({ status: 'idle' })
    let result
    await act(async () => {
      result = await rt.send('  Deploy it  ')
    })
    expect(host.sendPrompt).toHaveBeenCalledWith('Deploy it')
    expect(result).toEqual({ ok: true })
    expect(rt.sendState).toEqual({ status: 'sent' })
    act(() => {
      vi.advanceTimersByTime(SEND_RESET_MS + 10)
    })
    expect(rt.sendState).toEqual({ status: 'idle' })
  })

  it('guards double submits while a send is pending', async () => {
    let finish
    const host = fakeHost({ sendPrompt: vi.fn(() => new Promise((resolve) => (finish = resolve))) })
    const { rt } = renderProvider(TWO_TABS, { host })
    let first
    act(() => {
      first = rt.send('one')
    })
    expect(rt.sendState.status).toBe('sending')
    let second
    await act(async () => {
      second = await rt.send('two')
    })
    expect(second).toEqual({ ok: false, error: 'busy' })
    await act(async () => {
      finish({ ok: true })
      await first
    })
    expect(host.sendPrompt).toHaveBeenCalledTimes(1)
    expect(rt.sendState.status).toBe('sent')
  })

  it('reports host failures and rejections as error state', async () => {
    const host = fakeHost({ sendPrompt: vi.fn(async () => ({ ok: false, error: 'queue full' })) })
    const { rt } = renderProvider(TWO_TABS, { host })
    let result
    await act(async () => {
      result = await rt.send('x')
    })
    expect(result).toEqual({ ok: false, error: 'queue full' })
    expect(rt.sendState).toEqual({ status: 'error', error: 'queue full' })
    host.sendPrompt.mockRejectedValueOnce(new Error('boom'))
    await act(async () => {
      result = await rt.send('y')
    })
    expect(result).toEqual({ ok: false, error: 'boom' })
    expect(rt.sendState.status).toBe('error')
  })

  it('ignores empty text, clips to LIMITS.send and honours canSend', async () => {
    const host = fakeHost()
    const { rt } = renderProvider(TWO_TABS, { host })
    let result
    await act(async () => {
      result = await rt.send('   ')
    })
    expect(result.ok).toBe(false)
    expect(host.sendPrompt).not.toHaveBeenCalled()
    await act(async () => {
      await rt.send('x'.repeat(LIMITS.send + 50))
    })
    expect(host.sendPrompt.mock.calls[0][0]).toHaveLength(LIMITS.send)

    const blocked = fakeHost({ canSend: false })
    const second = renderProvider(TWO_TABS, { host: blocked })
    expect(second.rt.canSend).toBe(false)
    await act(async () => {
      result = await second.rt.send('hello')
    })
    expect(result).toEqual({ ok: false, error: 'unavailable' })
    expect(blocked.sendPrompt).not.toHaveBeenCalled()
  })

  it('drafts clipped text and ignores empty drafts', () => {
    const host = fakeHost()
    const { rt } = renderProvider(TWO_TABS, { host })
    expect(rt.canDraft).toBe(true)
    act(() => rt.draft('Deploy but '))
    expect(host.draftPrompt).toHaveBeenCalledWith('Deploy but ')
    act(() => rt.draft('   '))
    expect(host.draftPrompt).toHaveBeenCalledTimes(1)
    act(() => rt.draft('y'.repeat(LIMITS.send + 5)))
    expect(host.draftPrompt.mock.calls[1][0]).toHaveLength(LIMITS.send)
    const none = renderProvider(TWO_TABS, { host: {} })
    expect(none.rt.canDraft).toBe(false)
    expect(none.rt.canSend).toBe(false)
  })
})

describe('t()', () => {
  it('uses the host translation, then defaultValue, then built-in English, then the key', () => {
    const host = fakeHost({
      t: vi.fn((key, params) => (key === 'detail.hint' ? `HINT ${params?.x}` : key)),
    })
    const { rt } = renderProvider(TWO_TABS, { host })
    expect(rt.t('detail.hint', { x: 1 })).toBe('HINT 1')
    expect(rt.t('detail.close')).toBe(EN['detail.close'])
    expect(rt.t('unknown.key')).toBe('unknown.key')
    expect(rt.t('unknown.key', { defaultValue: 'Fallback' })).toBe('Fallback')
  })

  it('never throws when host.t is missing or throws and fills {placeholders}', () => {
    const { rt } = renderProvider(TWO_TABS, { host: fakeHost() })
    expect(rt.t('detail.hint')).toBe(EN['detail.hint'])
    expect(rt.t('block.unknown', { type: 'zzz' })).toBe('Unknown block type “zzz”')
    expect(
      translate(() => {
        throw new Error('x')
      }, 'detail.hint'),
    ).toBe(EN['detail.hint'])
    expect(translate(undefined, 'a.b')).toBe('a.b')
  })

  it('ships EN and ZH with identical, non-empty keys', () => {
    expect(Object.keys(ZH).sort()).toEqual(Object.keys(EN).sort())
    for (const key of Object.keys(EN)) {
      expect(EN[key].length).toBeGreaterThan(0)
      expect(ZH[key].length).toBeGreaterThan(0)
      expect([...(EN[key].match(/\{\w+\}/g) ?? [])].sort()).toEqual(
        [...(ZH[key].match(/\{\w+\}/g) ?? [])].sort(),
      )
    }
  })
})

describe('motion, scheme, flags', () => {
  it('motion follows board.animate and prefers-reduced-motion (reactively)', () => {
    const listeners = new Set()
    const query = {
      matches: false,
      media: '',
      addEventListener: (_t, fn) => listeners.add(fn),
      removeEventListener: (_t, fn) => listeners.delete(fn),
    }
    vi.stubGlobal('matchMedia', () => query)
    const { rt } = renderProvider(TWO_TABS)
    expect(rt.motion).toBe(true)
    query.matches = true
    act(() => listeners.forEach((fn) => fn()))
    expect(rt.motion).toBe(false)
    expect(renderProvider({ ...TWO_TABS, animate: false }).rt.motion).toBe(false)
  })

  it('scheme comes from the host or is detected from the background colour', () => {
    expect(renderProvider(TWO_TABS, { host: fakeHost({ scheme: 'dark' }) }).rt.scheme).toBe('dark')
    vi.spyOn(window, 'getComputedStyle').mockImplementation(() => ({
      backgroundColor: 'rgb(24, 24, 22)',
      colorScheme: '',
    }))
    const detected = renderProvider(TWO_TABS, { host: { sendPrompt: vi.fn() } })
    expect(detected.rt.scheme).toBe('dark')
  })

  it('detectScheme understands rgb(), color(srgb) and falls back', () => {
    const stub = (backgroundColor, colorScheme = '') =>
      vi
        .spyOn(window, 'getComputedStyle')
        .mockImplementation(() => ({ backgroundColor, colorScheme }))
    stub('rgb(255, 255, 255)')
    expect(detectScheme(document.body)).toBe('light')
    stub('color(srgb 0.1 0.1 0.12)')
    expect(detectScheme(document.body)).toBe('dark')
    stub('rgba(0, 0, 0, 0)', 'dark')
    expect(detectScheme(document.body)).toBe('dark')
    stub('rgba(0, 0, 0, 0)')
    expect(detectScheme(document.body)).toBe('light')
  })

  it('exposes allowHtml (true only when the host says so) and variant', () => {
    expect(renderProvider(TWO_TABS, { host: fakeHost({ allowHtml: true }) }).rt.allowHtml).toBe(
      true,
    )
    expect(renderProvider(TWO_TABS, { host: fakeHost({ allowHtml: false }) }).rt.allowHtml).toBe(
      false,
    )
    expect(renderProvider(TWO_TABS).rt.variant).toBe('live')
  })

  it('keeps html off when the host does not give allowHtml (fail closed)', () => {
    // a host without the field, a missing host, and values that are not the boolean true
    expect(renderProvider(TWO_TABS).rt.allowHtml).toBe(false)
    expect(renderProvider(TWO_TABS, { host: null }).rt.allowHtml).toBe(false)
    for (const allowHtml of [undefined, null, 'true', 1, {}]) {
      const { rt } = renderProvider(TWO_TABS, { host: fakeHost({ allowHtml }) })
      expect(rt.allowHtml, String(allowHtml)).toBe(false)
    }
    // it follows the host when the setting arrives later
    const view = renderProvider(TWO_TABS, { host: fakeHost({ allowHtml: false }) })
    expect(view.rt.allowHtml).toBe(false)
    view.rerenderWith(view.board, fakeHost({ allowHtml: true }))
    expect(view.rt.allowHtml).toBe(true)
  })

  it('has no other surprises in variant', () => {
    expect(renderProvider(TWO_TABS, { variant: 'pinned' }).rt.variant).toBe('pinned')
    expect(renderProvider(TWO_TABS, { variant: 'weird' }).rt.variant).toBe('live')
  })
})

describe('persistence', () => {
  const persistWith = (saved) => ({ load: vi.fn(() => saved), save: vi.fn() })

  it('merges a persisted snapshot and ignores what no longer fits', () => {
    const persist = persistWith({
      tabId: 't2',
      vars: { n: 9, tg: 'not-a-boolean', gone: 1, s: 7 },
      selected: { t1: 'c1b', zzz: 'x', t2: 'ghost' },
    })
    const { rt } = renderProvider(TWO_TABS, { host: fakeHost({ persist }) })
    expect(persist.load).toHaveBeenCalledTimes(1)
    expect(rt.tabId).toBe('t2')
    expect(rt.vars).toMatchObject({ n: 9, s: 7, tg: false })
    expect(rt.vars.gone).toBeUndefined()
    expect(rt.selected).toBe('')
    act(() => rt.setTab('t1'))
    expect(rt.selected).toBe('c1b')
  })

  it('saves after changes (coalesced) and never during the first render', async () => {
    const persist = persistWith(undefined)
    const { rt } = renderProvider(TWO_TABS, { host: fakeHost({ persist }) })
    await act(async () => {})
    expect(persist.save).not.toHaveBeenCalled()
    await act(async () => {
      rt.setVar('n', 1)
      rt.setVar('n', 2)
      rt.toggleSelect('c1b')
    })
    expect(persist.save).toHaveBeenCalledTimes(1)
    expect(persist.save).toHaveBeenLastCalledWith({
      tabId: 't1',
      vars: { n: 2, label: 'x', tg: false, s: 2 },
      selected: { t1: 'c1b' },
    })
  })

  it('reset() saves the pristine snapshot right away', async () => {
    const persist = persistWith(undefined)
    const { rt } = renderProvider(TWO_TABS, { host: fakeHost({ persist }) })
    await act(async () => rt.setVar('n', 4))
    persist.save.mockClear()
    await act(async () => rt.reset())
    expect(persist.save).toHaveBeenCalledTimes(1)
    expect(persist.save.mock.calls[0][0]).toEqual({
      tabId: 't1',
      vars: { n: 1, label: 'x', tg: false, s: 2 },
      selected: { t1: 'c1' },
    })
  })

  it('records an explicitly cleared initial selection and flushes on unmount', async () => {
    const persist = persistWith(undefined)
    const { rt, unmount } = renderProvider(TWO_TABS, { host: fakeHost({ persist }) })
    act(() => rt.toggleSelect('c1')) // deselect the initial selection
    unmount() // before the microtask: the cleanup flushes synchronously
    expect(persist.save).toHaveBeenCalledTimes(1)
    expect(persist.save.mock.calls[0][0].selected).toEqual({ t1: '' })
    await Promise.resolve()
    expect(persist.save).toHaveBeenCalledTimes(1)
  })

  it('swallows persistence errors', async () => {
    const persist = {
      load: vi.fn(() => {
        throw new Error('load')
      }),
      save: vi.fn(() => {
        throw new Error('save')
      }),
    }
    const { rt } = renderProvider(TWO_TABS, { host: fakeHost({ persist }) })
    await act(async () => rt.setVar('n', 3))
    expect(rt.vars.n).toBe(3)
    expect(persist.save).toHaveBeenCalled()
  })
})

describe('board prop handling', () => {
  it('never mutates a frozen board', () => {
    const board = deepFreeze(norm(TWO_TABS))
    const { rt } = renderProvider(board)
    act(() => {
      rt.setVar('n', 3)
      rt.toggleSelect('c1b')
      rt.setTab('t2')
      rt.reset()
    })
    expect(rt.vars.n).toBe(1)
  })

  it('keeps state for a re-normalized identical board and resets for new content', () => {
    const view = renderProvider(TWO_TABS)
    act(() => view.rt.setVar('n', 8))
    view.rerenderWith(norm(TWO_TABS))
    expect(view.rt.vars.n).toBe(8)
    const epoch = view.rt.epoch
    view.rerenderWith(norm({ ...TWO_TABS, state: { n: 3, label: 'z' } }))
    expect(view.rt.vars.n).toBe(3)
    expect(view.rt.epoch).toBeGreaterThan(epoch)
  })

  it('tolerates a missing board', () => {
    const view = renderProvider({ blocks: [{ type: 'text', text: 'x' }] })
    view.rerender(<span />)
    expect(view.rt.tabs.length).toBe(1)
  })
})
