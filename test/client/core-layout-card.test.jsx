// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { renderBlock, renderBoard } from './helpers/board.jsx'

const text = (id, label) => ({ type: 'text', id, text: label })

describe('layout blocks', () => {
  it('stack: gap/align data attributes and children in order', () => {
    const { container } = renderBlock({
      type: 'stack',
      id: 's',
      gap: 'lg',
      align: 'center',
      children: [text('a', 'one'), text('b', 'two')],
    })
    const stack = container.querySelector('.dbd-stack')
    expect(stack.getAttribute('data-gap')).toBe('lg')
    expect(stack.getAttribute('data-align')).toBe('center')
    expect([...stack.querySelectorAll('.dbd-text')].map((n) => n.textContent)).toEqual([
      'one',
      'two',
    ])
  })

  it('row: wrap / justify / align and per-child grow variables', () => {
    const { container } = renderBlock({
      type: 'row',
      id: 'r',
      wrap: false,
      justify: 'between',
      align: 'start',
      children: [{ ...text('a', 'one'), grow: 3 }, text('b', 'two')],
    })
    const row = container.querySelector('.dbd-hstack')
    expect(row.getAttribute('data-wrap')).toBe('false')
    expect(row.getAttribute('data-justify')).toBe('between')
    expect(row.getAttribute('data-align')).toBe('start')
    expect(container.querySelector('[data-dbd-id="a"]').style.getPropertyValue('--dbd-grow')).toBe(
      '3',
    )
  })

  it('grid: numeric and auto columns, min width clamp, span', () => {
    const fixed = renderBlock({
      type: 'grid',
      id: 'g',
      cols: 3,
      children: [text('a', 'x'), { ...text('b', 'y'), span: 2 }],
    })
    const grid = fixed.container.querySelector('.dbd-grid')
    expect(grid.getAttribute('data-cols')).toBe('3')
    expect(
      fixed.container.querySelector('[data-dbd-id="b"]').style.getPropertyValue('--dbd-span'),
    ).toBe('2')
    fixed.unmount()
    const auto = renderBlock({ type: 'grid', id: 'g2', min: 9999, children: [text('a', 'x')] })
    const autoGrid = auto.container.querySelector('.dbd-grid')
    expect(autoGrid.getAttribute('data-cols')).toBe('auto')
    expect(autoGrid.style.getPropertyValue('--dbd-min')).toBe('600px')
  })

  it('columns: normalized fr weights that always fill the width', () => {
    const { container } = renderBlock({
      type: 'columns',
      id: 'cols',
      weights: [1, 3],
      columns: [[text('a', 'left')], [text('b', 'right'), text('d', 'right 2')]],
    })
    const columns = container.querySelector('.dbd-columns')
    expect(columns.querySelectorAll('.dbd-column').length).toBe(2)
    expect(columns.style.getPropertyValue('--dbd-cols')).toBe(
      'minmax(0, 0.2500fr) minmax(0, 0.7500fr)',
    )
    expect(columns.querySelectorAll('.dbd-column')[1].querySelectorAll('.dbd-text').length).toBe(2)
    const small = renderBlock({
      type: 'columns',
      id: 'c2',
      weights: [0.2, 0.3],
      columns: [[text('x', 'a')], [text('y', 'b')]],
    })
    expect(small.container.querySelector('.dbd-columns').style.getPropertyValue('--dbd-cols')).toBe(
      'minmax(0, 0.4000fr) minmax(0, 0.6000fr)',
    )
  })

  it('does not leave an empty slot for children hidden by `when`', () => {
    const { container } = renderBlock(
      {
        type: 'row',
        id: 'r',
        children: [{ ...text('a', 'visible') }, { ...text('b', 'hidden'), when: '{{ show }}' }],
      },
      { state: { show: false } },
    )
    expect(container.querySelectorAll('.dbd-hstack > .dbd-block').length).toBe(1)
  })
})

describe('card', () => {
  const card = (extra = {}) => ({
    type: 'card',
    id: 'c',
    title: 'server.py',
    subtitle: 'protocol & JobStore',
    text: 'Slim schema · **150 s** cap',
    icon: 'api',
    badge: 'stdio',
    tone: 'blue',
    status: 'ok',
    ...extra,
  })

  it('renders title, subtitle, rich text, icon, badge and status', () => {
    const { container } = renderBlock(card({ mono: true, compact: true, badgeTone: 'pink' }))
    const el = container.querySelector('.dbd-card')
    expect(el.getAttribute('data-tone')).toBe('blue')
    expect(el.getAttribute('data-status')).toBe('ok')
    expect(el.getAttribute('data-compact')).toBe('true')
    expect(el.querySelector('.dbd-card-title').textContent).toBe('server.py')
    expect(el.querySelector('.dbd-card-title').getAttribute('data-mono')).toBe('true')
    expect(el.querySelector('.dbd-card-sub').textContent).toBe('protocol & JobStore')
    expect(el.querySelector('.dbd-card-text strong').textContent).toBe('150 s')
    expect(el.querySelector('.dbd-card-icon [data-icon="api"]')).toBeTruthy()
    const badge = el.querySelector('.dbd-badge')
    expect(badge.textContent).toBe('stdio')
    expect(badge.getAttribute('data-tone')).toBe('pink')
    const dot = within(el).getByRole('img', { name: 'OK' })
    expect(dot.getAttribute('data-status')).toBe('ok')
    // not selectable without a detail
    expect(el.getAttribute('role')).toBeNull()
    expect(el.tabIndex).toBe(-1)
  })

  it('badge falls back to the card tone; @accent resolves to the board accent', () => {
    const { container } = renderBlock(card({ tone: '@accent' }), {
      boardExtras: { accent: 'teal' },
    })
    expect(container.querySelector('.dbd-card').getAttribute('data-tone')).toBe('teal')
    expect(container.querySelector('.dbd-badge').getAttribute('data-tone')).toBe('teal')
  })

  it('evaluates dynamic fields: status, highlight, pulse, text', () => {
    const view = renderBlock(
      card({
        title: 'Step {{ n }}',
        status: "{{ n > 1 ? 'error' : 'running' }}",
        highlight: '{{ n > 1 }}',
        pulse: '{{ n == 1 }}',
      }),
      { state: { n: 1 } },
    )
    const el = () => view.container.querySelector('.dbd-card')
    expect(el().getAttribute('data-status')).toBe('running')
    expect(el().getAttribute('data-highlight')).toBeNull()
    expect(el().getAttribute('data-pulse')).toBe('true')
    act(() => view.rt.setVar('n', 2))
    expect(el().querySelector('.dbd-card-title').textContent).toBe('Step 2')
    expect(el().getAttribute('data-status')).toBe('error')
    expect(el().getAttribute('data-highlight')).toBe('true')
    expect(el().getAttribute('data-pulse')).toBeNull()
  })

  it('is selectable with a detail: role=button, aria-pressed, click and Enter/Space toggle', () => {
    const view = renderBlock(card({ detail: { title: 'Detail', text: 'more' } }))
    const el = screen.getByRole('button', { name: 'server.py' })
    expect(el.tabIndex).toBe(0)
    expect(el.getAttribute('aria-pressed')).toBe('false')
    expect(el.getAttribute('data-selectable')).toBe('true')
    fireEvent.click(el)
    expect(el.getAttribute('aria-pressed')).toBe('true')
    expect(el.getAttribute('data-selected')).toBe('true')
    expect(view.rt.selected).toBe('c')
    fireEvent.click(el)
    expect(el.getAttribute('aria-pressed')).toBe('false')
    fireEvent.keyDown(el, { key: 'Enter' })
    expect(el.getAttribute('aria-pressed')).toBe('true')
    fireEvent.keyDown(el, { key: ' ' })
    expect(el.getAttribute('aria-pressed')).toBe('false')
    fireEvent.keyDown(el, { key: 'a' })
    fireEvent.keyDown(el, { key: 'Enter', ctrlKey: true })
    expect(el.getAttribute('aria-pressed')).toBe('false')
  })

  it('describes a selectable card by its subtitle and text', () => {
    renderBlock(card({ detail: 'd' }))
    const el = screen.getByRole('button', { name: 'server.py' })
    const described = el
      .getAttribute('aria-describedby')
      .split(' ')
      .map((id) => document.getElementById(id).textContent)
    expect(described.join(' ')).toContain('protocol & JobStore')
    expect(described.join(' ')).toContain('150 s')
  })

  it('starts selected when its tab says so', () => {
    renderBoard({ tabs: [{ id: 't', label: 'T', selected: 'c', blocks: [card({ detail: 'd' })] }] })
    expect(screen.getByRole('button', { name: 'server.py' }).getAttribute('aria-pressed')).toBe(
      'true',
    )
  })

  it('nested selectable cards: clicking the inner one never selects the parent', () => {
    const view = renderBlock({
      type: 'card',
      id: 'outer',
      title: 'Outer',
      detail: 'outer detail',
      children: [{ type: 'card', id: 'inner', title: 'Inner', detail: 'inner detail' }],
    })
    const inner = screen.getByRole('button', { name: 'Inner' })
    const outer = screen.getByRole('button', { name: 'Outer' })
    fireEvent.click(inner)
    expect(view.rt.selected).toBe('inner')
    expect(inner.getAttribute('aria-pressed')).toBe('true')
    expect(outer.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(inner)
    expect(view.rt.selected).toBe('')
    // keyboard on the inner card does not reach the parent either
    fireEvent.keyDown(inner, { key: 'Enter' })
    expect(view.rt.selected).toBe('inner')
    // clicking the outer card's own area selects the outer card
    fireEvent.click(within(outer).getByText('Outer'))
    expect(view.rt.selected).toBe('outer')
  })

  it('ignores clicks on interactive descendants (buttons inside a selectable card)', () => {
    const view = renderBlock({
      type: 'card',
      id: 'outer',
      title: 'Outer',
      detail: 'd',
      children: [{ type: 'actions', id: 'acts', items: [{ label: 'Go', set: { x: 1 } }] }],
    })
    // the actions block may be a placeholder here: use a plain button injected into the card
    const outer = screen.getByRole('button', { name: 'Outer' })
    const stray = document.createElement('button')
    stray.textContent = 'stray'
    outer.appendChild(stray)
    fireEvent.click(stray)
    expect(view.rt.selected).toBe('')
  })

  it('collapsible: the header toggles the children and exposes aria-expanded', () => {
    renderBlock({
      type: 'card',
      id: 'c',
      title: 'Group',
      collapsible: true,
      open: false,
      children: [text('t', 'hidden body')],
    })
    const toggle = screen.getByRole('button', { name: /Group/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('hidden body')).toBeNull()
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('hidden body')).toBeTruthy()
    expect(toggle.getAttribute('aria-controls')).toBe(
      document.querySelector('.dbd-card-children').id,
    )
    fireEvent.click(toggle)
    expect(screen.queryByText('hidden body')).toBeNull()
  })

  it('collapsing does not select a selectable collapsible card', () => {
    const view = renderBlock({
      type: 'card',
      id: 'c',
      title: 'Group',
      collapsible: true,
      detail: 'd',
      children: [text('t', 'body')],
    })
    const head = view.container.querySelector('.dbd-card-head')
    fireEvent.click(head)
    expect(view.rt.selected).toBe('')
    expect(head.getAttribute('aria-expanded')).toBe('false')
    // the rest of the card still selects it
    fireEvent.click(view.container.querySelector('.dbd-card-children, .dbd-card'))
    expect(view.rt.selected).toBe('c')
  })

  it('children render stacked inside the card; empty cards do not crash', () => {
    const { container } = renderBlock({
      type: 'card',
      id: 'c',
      children: [text('a', 'one'), text('b', 'two')],
    })
    expect(container.querySelectorAll('.dbd-card-children > .dbd-block').length).toBe(2)
    expect(container.querySelector('.dbd-card-head')).toBeNull()
    const empty = renderBlock({ type: 'card', id: 'e' })
    expect(empty.container.querySelector('.dbd-card')).toBeTruthy()
  })

  it('highlight and pulse set data attributes (CSS gates the animation)', () => {
    const { container } = renderBlock(card({ highlight: true, pulse: true }))
    const el = container.querySelector('.dbd-card')
    expect(el.getAttribute('data-highlight')).toBe('true')
    expect(el.getAttribute('data-pulse')).toBe('true')
  })
})
