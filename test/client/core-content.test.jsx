// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { KvBlock, TableBlock } from '../../src/client/board/blocks/content.jsx'
import { renderBlock, renderProvider } from './helpers/board.jsx'

afterEach(() => {
  vi.useRealTimers()
  delete document.execCommand
})

describe('text & heading', () => {
  it('text: rich text, variables and presentation attributes', () => {
    const { container } = renderBlock(
      {
        type: 'text',
        id: 't',
        text: '**bold** n={{ n }}',
        size: 'lg',
        align: 'center',
        muted: true,
        mono: true,
        tone: 'ok',
      },
      { state: { n: 4 } },
    )
    const el = container.querySelector('.dbd-text')
    expect(el.getAttribute('data-size')).toBe('lg')
    expect(el.getAttribute('data-align')).toBe('center')
    expect(el.getAttribute('data-muted')).toBe('true')
    expect(el.getAttribute('data-mono')).toBe('true')
    expect(el.getAttribute('data-tone')).toBe('green')
    expect(el.querySelector('strong').textContent).toBe('bold')
    expect(el.textContent).toContain('n=4')
  })

  it('text: HTML in a string is shown as text, never injected', () => {
    const { container } = renderBlock({
      type: 'text',
      id: 't',
      text: '<img src=x onerror=alert(1)> <script>boom()</script>',
    })
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('script')).toBeNull()
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>')
  })

  it('heading: level → aria-level, icon and badge', () => {
    const { container } = renderBlock(
      { type: 'heading', id: 'h', text: 'Title {{ n }}', level: 1, icon: 'bolt', badge: 'new' },
      { state: { n: 2 } },
    )
    const heading = screen.getByRole('heading', { name: /Title 2/ })
    expect(heading.getAttribute('aria-level')).toBe('4')
    expect(heading.getAttribute('data-level')).toBe('1')
    expect(container.querySelector('[data-icon="bolt"]')).toBeTruthy()
    expect(container.querySelector('.dbd-badge').textContent).toBe('new')
  })

  it('heading defaults to level 2', () => {
    renderBlock({ type: 'heading', id: 'h', text: 'Plain' })
    expect(screen.getByRole('heading', { name: 'Plain' }).getAttribute('aria-level')).toBe('5')
  })

  it('divider: plain and labeled separators', () => {
    const plain = renderBlock({ type: 'divider', id: 'd' })
    expect(
      plain.container.querySelector('[role="separator"]').getAttribute('data-labeled'),
    ).toBeNull()
    plain.unmount()
    renderBlock({ type: 'divider', id: 'd2', label: 'More' })
    const sep = screen.getByRole('separator', { name: 'More' })
    expect(sep.textContent).toBe('More')
  })
})

describe('kv', () => {
  it('renders rows with rich inline values, mono and tone', () => {
    const { container } = renderBlock(
      {
        type: 'kv',
        id: 'k',
        cols: 2,
        items: [
          { k: 'Mode', v: '**stdio**', tone: 'blue' },
          { k: 'GPU {{ n }}', v: 'RTX', mono: true },
        ],
      },
      { state: { n: 1 } },
    )
    expect(container.querySelector('.dbd-kv').getAttribute('data-cols')).toBe('2')
    const rows = container.querySelectorAll('.dbd-kv-row')
    expect(rows.length).toBe(2)
    expect(rows[0].querySelector('dt').textContent).toBe('Mode')
    expect(rows[0].querySelector('dd strong').textContent).toBe('stdio')
    expect(rows[0].querySelector('dd').getAttribute('data-tone')).toBe('blue')
    expect(rows[1].querySelector('dt').textContent).toBe('GPU 1')
    expect(rows[1].querySelector('dd').getAttribute('data-mono')).toBe('true')
  })

  it('also accepts the object form defensively', () => {
    const { container } = renderProvider(
      { blocks: [{ type: 'text', text: 'x' }] },
      {
        children: <KvBlock block={{ type: 'kv', items: { a: 1, b: 'two' } }} />,
      },
    )
    expect([...container.querySelectorAll('.dbd-kv-row')].map((r) => r.textContent)).toEqual([
      'a1',
      'btwo',
    ])
  })
})

describe('list', () => {
  it('renders ordered/dense lists with icons, tones and inline rich text', () => {
    const { container } = renderBlock({
      type: 'list',
      id: 'l',
      ordered: true,
      dense: true,
      items: ['plain **bold**', { text: 'with icon', icon: 'check', tone: 'ok' }],
    })
    const list = container.querySelector('ol.dbd-list')
    expect(list.getAttribute('data-dense')).toBe('true')
    expect(list.getAttribute('role')).toBe('list')
    expect(list.querySelectorAll('li').length).toBe(2)
    expect(list.querySelector('strong').textContent).toBe('bold')
    const item = list.querySelectorAll('.dbd-item')[1]
    expect(item.getAttribute('data-tone')).toBe('green')
    expect(item.querySelector('[data-icon="check"]')).toBeTruthy()
    expect(item.getAttribute('data-has-icon')).toBe('true')
    expect(container.querySelector('ul')).toBeNull()
  })

  it('selectable items are buttons: click and Enter/Space select, others are plain', () => {
    const view = renderBlock({
      type: 'list',
      id: 'l',
      items: ['no detail', { id: 'pick', text: 'Pick me', detail: 'picked' }],
    })
    expect(screen.getAllByRole('button').length).toBe(1)
    const item = screen.getByRole('button', { name: 'Pick me' })
    expect(item.getAttribute('data-dbd-id')).toBe('pick')
    expect(item.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(item)
    expect(view.rt.selected).toBe('pick')
    expect(item.getAttribute('aria-pressed')).toBe('true')
    fireEvent.keyDown(item, { key: ' ' })
    expect(view.rt.selected).toBe('')
    fireEvent.keyDown(item, { key: 'Enter' })
    expect(item.getAttribute('data-selected')).toBe('true')
  })
})

describe('table', () => {
  const sortable = {
    type: 'table',
    id: 'tb',
    sortable: true,
    columns: ['Name', { label: 'Qty', align: 'end', mono: true, width: 80, tone: 'blue' }],
    rows: [
      ['b', '10'],
      ['a', '9'],
      ['c', '100'],
      ['d', '1,200'],
      ['e', 'n/a'],
    ],
  }
  const column = (container, index) =>
    [...container.querySelectorAll('tbody tr')].map((tr) => tr.cells[index].textContent)

  it('renders header, alignment, mono, width, tone and flags', () => {
    const { container } = renderBlock({ ...sortable, sortable: false, dense: true, striped: false })
    const table = container.querySelector('table')
    expect(table.getAttribute('data-dense')).toBe('true')
    expect(table.getAttribute('data-striped')).toBeNull()
    const heads = container.querySelectorAll('th')
    expect([...heads].map((th) => th.textContent)).toEqual(['Name', 'Qty'])
    expect(heads[1].getAttribute('data-align')).toBe('end')
    expect(heads[1].getAttribute('aria-sort')).toBeNull()
    const cell = container.querySelector('tbody tr td:nth-child(2)')
    expect(cell.getAttribute('data-mono')).toBe('true')
    expect(cell.getAttribute('data-tone')).toBe('blue')
    expect(container.querySelectorAll('col')[1].style.width).toBe('80px')
    expect(
      renderBlock({ ...sortable, id: 'tb2' })
        .container.querySelector('table')
        .getAttribute('data-striped'),
    ).toBe('true')
  })

  it('sorts numerically-aware with aria-sort cycling asc → desc → none', () => {
    const { container } = renderBlock(sortable)
    const th = () => container.querySelectorAll('th')[1]
    const button = () => within(th()).getByRole('button')
    expect(th().getAttribute('aria-sort')).toBe('none')
    expect(button().getAttribute('title')).toBe('Sort by Qty')
    fireEvent.click(button())
    expect(th().getAttribute('aria-sort')).toBe('ascending')
    expect(column(container, 1)).toEqual(['9', '10', '100', '1,200', 'n/a'])
    fireEvent.click(button())
    expect(th().getAttribute('aria-sort')).toBe('descending')
    expect(column(container, 1)).toEqual(['n/a', '1,200', '100', '10', '9'])
    fireEvent.click(button())
    expect(th().getAttribute('aria-sort')).toBe('none')
    expect(column(container, 1)).toEqual(['10', '9', '100', '1,200', 'n/a'])
    // sorting a text column uses natural order
    fireEvent.click(within(container.querySelectorAll('th')[0]).getByRole('button'))
    expect(column(container, 0)).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('evaluates {{ }} cells and sorts by the evaluated value', () => {
    const view = renderBlock(
      {
        type: 'table',
        id: 't',
        sortable: true,
        columns: ['K', 'V'],
        rows: [
          ['a', '{{ n * 3 }}'],
          ['b', '{{ n }}'],
        ],
      },
      { state: { n: 2 } },
    )
    expect(column(view.container, 1)).toEqual(['6', '2'])
    fireEvent.click(within(view.container.querySelectorAll('th')[1]).getByRole('button'))
    expect(column(view.container, 1)).toEqual(['2', '6'])
    act(() => view.rt.setVar('n', 10))
    expect(column(view.container, 1)).toEqual(['10', '30'])
  })

  it('selectable rows: tabIndex, aria-selected, click and Enter toggle; tone and caption', () => {
    const view = renderBlock({
      type: 'table',
      id: 'tb',
      columns: ['Name'],
      rows: [{ cells: ['server.py'], detail: 'about server', tone: 'amber' }, ['plain']],
    })
    const rows = view.container.querySelectorAll('tbody tr')
    expect(rows[0].tabIndex).toBe(0)
    expect(rows[0].getAttribute('aria-selected')).toBe('false')
    expect(rows[0].getAttribute('data-tone')).toBe('amber')
    expect(rows[1].tabIndex).toBe(-1)
    expect(rows[1].getAttribute('aria-selected')).toBeNull()
    fireEvent.click(rows[0])
    expect(rows[0].getAttribute('aria-selected')).toBe('true')
    expect(view.rt.selected).toBe(rows[0].getAttribute('data-dbd-id'))
    fireEvent.keyDown(rows[0], { key: 'Enter' })
    expect(rows[0].getAttribute('aria-selected')).toBe('false')
  })

  it('renders an optional caption and tolerates raw row shapes defensively', () => {
    const { container } = renderProvider(
      { blocks: [{ type: 'text', text: 'x' }] },
      {
        children: (
          <TableBlock
            block={{
              type: 'table',
              caption: 'Modules',
              columns: [{ label: 'A', key: 'a' }, 'B'],
              rows: [{ a: 'keyed', detail: undefined }, ['x', 'y'], 'junk', null],
            }}
          />
        ),
      },
    )
    expect(container.querySelector('caption').textContent).toBe('Modules')
    expect(container.querySelectorAll('tbody tr').length).toBe(4)
    expect(container.querySelector('tbody tr td').textContent).toBe('keyed')
  })

  it('drops the header row when every label is empty', () => {
    const { container } = renderBlock({
      type: 'table',
      id: 'tb',
      rows: [
        ['a', 'b'],
        ['c', 'd'],
      ],
    })
    expect(container.querySelector('thead')).toBeNull()
    expect(container.querySelectorAll('tbody tr').length).toBe(2)
  })
})

describe('code', () => {
  const code = {
    type: 'code',
    id: 'cb',
    title: 'server.py',
    lang: 'python',
    code: 'print("{{ not_interpolated }}")\n<script>x</script>',
  }

  it('shows the code literally with title and language', () => {
    const { container } = renderBlock({ ...code, wrap: true, maxHeight: 120 })
    const pre = container.querySelector('pre')
    expect(pre.textContent).toBe(code.code)
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('.dbd-code-title').textContent).toBe('server.py')
    expect(container.querySelector('.dbd-code-lang').textContent).toBe('python')
    expect(container.querySelector('.dbd-code').getAttribute('data-wrap')).toBe('true')
    expect(pre.style.maxHeight).toBe('120px')
    expect(pre.tabIndex).toBe(0)
  })

  it('hides the copy button with copy:false and shows the language as title when untitled', () => {
    const view = renderBlock({ type: 'code', id: 'c', code: 'x', lang: 'js', copy: false })
    expect(view.container.querySelector('.dbd-code-copy')).toBeNull()
    expect(view.container.querySelector('.dbd-code-title').textContent).toBe('js')
  })

  it('copies through the Clipboard API and shows a transient "Copied"', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    renderBlock(code)
    const button = screen.getByRole('button', { name: 'Copy code' })
    expect(button.textContent).toBe('Copy')
    await act(async () => {
      fireEvent.click(button)
    })
    expect(write).toHaveBeenCalledWith(code.code)
    expect(button.textContent).toBe('Copied')
    expect(button.getAttribute('data-state')).toBe('copied')
    act(() => {
      vi.advanceTimersByTime(1700)
    })
    expect(button.textContent).toBe('Copy')
  })

  it('falls back to a hidden textarea + execCommand, and reports failure', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
    document.execCommand = vi.fn(() => true)
    renderBlock(code)
    const button = screen.getByRole('button', { name: 'Copy code' })
    await act(async () => {
      fireEvent.click(button)
    })
    expect(document.execCommand).toHaveBeenCalledWith('copy')
    expect(button.textContent).toBe('Copied')
    expect(document.querySelector('textarea')).toBeNull()
    document.execCommand = vi.fn(() => false)
    await act(async () => {
      fireEvent.click(button)
    })
    expect(button.textContent).toBe('Copy failed')
  })
})

describe('chips', () => {
  it('renders strings and objects; plain chips are not interactive', () => {
    const { container } = renderBlock({
      type: 'chips',
      id: 'ch',
      items: ['stdio', { label: 'GPU', tone: 'orange', icon: 'cpu' }],
    })
    const chips = container.querySelectorAll('.dbd-chip')
    expect([...chips].map((c) => c.textContent)).toEqual(['stdio', 'GPU'])
    expect(chips[1].getAttribute('data-tone')).toBe('orange')
    expect(chips[1].querySelector('[data-icon="cpu"]')).toBeTruthy()
    expect(screen.queryAllByRole('button').length).toBe(0)
  })

  it('chips with a detail select; Enter/Space toggle', () => {
    const view = renderBlock({
      type: 'chips',
      id: 'ch',
      items: [{ id: 'async', label: 'async', detail: 'runs in the background' }],
    })
    const chip = screen.getByRole('button', { name: 'async' })
    expect(chip.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(chip)
    expect(view.rt.selected).toBe('async')
    expect(chip.getAttribute('aria-pressed')).toBe('true')
    fireEvent.keyDown(chip, { key: 'Enter' })
    expect(view.rt.selected).toBe('')
    fireEvent.keyDown(chip, { key: ' ' })
    expect(view.rt.selected).toBe('async')
  })

  it('chips with `set` write variables (also computed ones) and reflect the active state', () => {
    const view = renderBlock(
      {
        type: 'chips',
        id: 'ch',
        items: [
          { label: 'Prod', set: { env: 'prod', n: '{{ n + 1 }}' } },
          { label: 'Dev', set: { env: 'dev' } },
        ],
      },
      { state: { env: 'dev', n: 1 } },
    )
    const prod = screen.getByRole('button', { name: 'Prod' })
    const dev = screen.getByRole('button', { name: 'Dev' })
    expect(dev.getAttribute('aria-pressed')).toBe('true')
    expect(prod.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(prod)
    expect(view.rt.vars).toMatchObject({ env: 'prod', n: 2 })
    expect(prod.getAttribute('aria-pressed')).toBe('false') // n changed again → set no longer matches
    fireEvent.keyDown(dev, { key: 'Enter' })
    expect(view.rt.vars.env).toBe('dev')
    expect(dev.getAttribute('aria-pressed')).toBe('true')
  })
})

describe('callout', () => {
  it.each([
    ['info', 'blue', 'info', 'Info'],
    ['success', 'green', 'check', 'Success'],
    ['warn', 'amber', 'alert', 'Warning'],
    ['error', 'red', 'alert', 'Error'],
    ['tip', 'teal', 'bolt', 'Tip'],
    ['neutral', 'neutral', 'info', 'Note'],
  ])('%s → tone %s, icon %s, label %s', (kind, tone, icon, label) => {
    const { container } = renderBlock({ type: 'callout', id: 'co', tone: kind, text: 'Body **x**' })
    const note = screen.getByRole('note', { name: label })
    expect(note.getAttribute('data-tone')).toBe(tone)
    expect(note.getAttribute('data-kind')).toBe(kind)
    expect(container.querySelector(`[data-icon="${icon}"]`)).toBeTruthy()
    expect(note.querySelector('strong').textContent).toBe('x')
  })

  it('defaults to info and supports title and a custom icon', () => {
    const { container } = renderBlock({
      type: 'callout',
      id: 'co',
      title: 'Heads up',
      text: 'hi',
      icon: 'lock',
    })
    expect(screen.getByRole('note', { name: 'Info' })).toBeTruthy()
    expect(container.querySelector('.dbd-callout-title').textContent).toBe('Heads up')
    expect(container.querySelector('[data-icon="lock"]')).toBeTruthy()
  })
})
