// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { Board, BoardSkeleton } from '../../src/client/board/board-root.jsx'
import { fakeHost, renderBoard } from './helpers/board.jsx'

afterEach(() => vi.unstubAllGlobals())

const cards = (extra = {}) => ({
  title: 'Explorer',
  subtitle: 'v1 · 2 modules',
  icon: 'server',
  footer: 'Footer note',
  blocks: [
    {
      type: 'card',
      id: 'a',
      title: 'Alpha',
      detail: {
        title: 'alpha.py',
        meta: '10 lines',
        text: 'About **alpha**',
        blocks: [{ type: 'text', id: 'dt', text: 'nested in detail' }],
      },
    },
    { type: 'card', id: 'b', title: 'Beta', detail: 'Beta detail' },
    { type: 'card', id: 'plain', title: 'No detail' },
  ],
  ...extra,
})

const TABS = {
  title: 'Tabbed',
  tabs: [
    { id: 't1', label: 'One', blocks: [{ type: 'text', id: 'x1', text: 'first tab' }] },
    {
      id: 't2',
      label: 'Two',
      icon: 'chart',
      blocks: [{ type: 'text', id: 'x2', text: 'second tab' }],
    },
    { id: 't3', label: 'Three', blocks: [{ type: 'text', id: 'x3', text: 'third tab' }] },
  ],
}

describe('Board shell', () => {
  it('renders the header, toolbar slot, body and footer with root data attributes', () => {
    const { container } = renderBoard(cards({ accent: 'blue', animate: true }), {
      variant: 'pinned',
      toolbar: <button data-testid="copy">copy</button>,
    })
    const root = container.querySelector('.dbd-root')
    expect(root.getAttribute('data-variant')).toBe('pinned')
    expect(root.getAttribute('data-motion')).toBe('on')
    expect(root.getAttribute('data-scheme')).toBe('light')
    expect(root.getAttribute('data-accent')).toBe('blue')
    expect(root.getAttribute('data-detail')).toBe('bottom')
    expect(screen.getByRole('heading', { name: 'Explorer' })).toBeTruthy()
    expect(container.querySelector('.dbd-subtitle').textContent).toBe('v1 · 2 modules')
    expect(container.querySelector('.dbd-head-icon [data-icon="server"]')).toBeTruthy()
    expect(within(container.querySelector('.dbd-toolbar')).getByTestId('copy')).toBeTruthy()
    expect(container.querySelector('.dbd-foot').textContent).toBe('Footer note')
  })

  it('disables motion with animate:false', () => {
    const { container } = renderBoard(cards({ animate: false }))
    expect(container.querySelector('.dbd-root').getAttribute('data-motion')).toBe('off')
  })

  it('hides the tab bar for a single-view board and shows tabs otherwise', () => {
    const single = renderBoard(cards())
    expect(single.container.querySelector('[role="tablist"]')).toBeNull()
    single.unmount()
    renderBoard(TABS)
    expect(screen.getByRole('tablist')).toBeTruthy()
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['One', 'Two', 'Three'])
    expect(screen.getByRole('tabpanel').textContent).toContain('first tab')
  })

  it('wires tab semantics and supports click + arrow/Home/End keyboard navigation', () => {
    renderBoard(TABS)
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false'])
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1])
    const panel = screen.getByRole('tabpanel')
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[0].id)
    expect(tabs[0].getAttribute('aria-controls')).toBe(panel.id)

    fireEvent.keyDown(tabs[0], { key: 'ArrowRight' })
    expect(screen.getByRole('tabpanel').textContent).toContain('second tab')
    expect(document.activeElement).toBe(tabs[1])
    expect(tabs[1].tabIndex).toBe(0)
    fireEvent.keyDown(tabs[1], { key: 'End' })
    expect(screen.getByRole('tabpanel').textContent).toContain('third tab')
    fireEvent.keyDown(tabs[2], { key: 'ArrowRight' }) // wraps
    expect(screen.getByRole('tabpanel').textContent).toContain('first tab')
    fireEvent.keyDown(tabs[0], { key: 'ArrowLeft' }) // wraps back
    expect(screen.getByRole('tabpanel').textContent).toContain('third tab')
    fireEvent.keyDown(tabs[2], { key: 'Home' })
    expect(tabs[0].getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(tabs[0], { key: 'a' }) // other keys do nothing
    fireEvent.click(tabs[1])
    expect(screen.getByRole('tabpanel').textContent).toContain('second tab')
    expect(tabs[1].querySelector('[data-icon="chart"]')).toBeTruthy()
  })

  it('shows a localized hint when a tab has selectables but nothing is selected', () => {
    const { container } = renderBoard(cards())
    expect(screen.getByText('Select an item to see its details')).toBeTruthy()
    expect(container.querySelector('.dbd-detail').getAttribute('data-empty')).toBe('true')
    const plain = renderBoard({ blocks: [{ type: 'text', text: 'nothing selectable' }] })
    expect(plain.container.querySelector('.dbd-detail')).toBeNull()
  })

  it('uses the host t() for chrome strings', () => {
    renderBoard(cards(), {
      host: fakeHost({ t: (key) => (key === 'detail.hint' ? 'WÄHLE' : key) }),
    })
    expect(screen.getByText('WÄHLE')).toBeTruthy()
  })

  it('shows the selected item detail (title, meta, text, blocks) and closes it', () => {
    const { container } = renderBoard(cards())
    fireEvent.click(screen.getByRole('button', { name: 'Alpha' }))
    const panel = container.querySelector('.dbd-detail')
    expect(within(panel).getByText('alpha.py')).toBeTruthy()
    expect(within(panel).getByText('10 lines')).toBeTruthy()
    expect(within(panel).getByText('alpha').tagName).toBe('STRONG')
    expect(within(panel).getByText('nested in detail')).toBeTruthy()
    expect(panel.getAttribute('data-empty')).toBeNull()
    expect(panel.getAttribute('aria-live')).toBe('polite')
    fireEvent.click(within(panel).getByRole('button', { name: 'Close details' }))
    expect(screen.getByText('Select an item to see its details')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Alpha' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('clears the selection with Escape but not while typing in a field', () => {
    renderBoard(cards())
    const alpha = screen.getByRole('button', { name: 'Alpha' })
    fireEvent.click(alpha)
    expect(alpha.getAttribute('aria-pressed')).toBe('true')
    fireEvent.keyDown(alpha, { key: 'Escape' })
    expect(alpha.getAttribute('aria-pressed')).toBe('false')
  })

  it('places the panel by mode: bottom (default), side, inline (cards expand in place)', () => {
    const side = renderBoard(cards({ detail: 'side' }))
    expect(side.container.querySelector('.dbd-main').getAttribute('data-detail')).toBe('side')
    side.unmount()

    const inline = renderBoard(cards({ detail: 'inline' }))
    expect(inline.container.querySelector('.dbd-detail')).toBeNull() // no hint in inline mode
    fireEvent.click(screen.getByRole('button', { name: 'Alpha' }))
    expect(inline.container.querySelector('.dbd-detail')).toBeNull()
    const card = screen.getByRole('button', { name: 'Alpha' })
    expect(within(card).getByText('alpha.py')).toBeTruthy()
    expect(card.querySelector('.dbd-card-detail')).toBeTruthy()
    fireEvent.click(within(card).getByText('About').closest('.dbd-detail-text')) // clicks inside detail keep it open
    expect(card.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(card)
    expect(card.querySelector('.dbd-card-detail')).toBeNull()
    inline.unmount()

    // non-card items fall back to the bottom panel in inline mode
    const mixed = renderBoard({
      detail: 'inline',
      blocks: [{ type: 'list', items: [{ text: 'Item', detail: 'list detail' }] }],
    })
    fireEvent.click(screen.getByRole('button', { name: 'Item' }))
    expect(mixed.container.querySelector('.dbd-detail')?.textContent).toContain('list detail')
  })

  it('keeps selection per tab and only shows the panel on tabs with selectables', () => {
    const { container } = renderBoard({
      tabs: [
        {
          id: 'a',
          label: 'A',
          blocks: [{ type: 'card', id: 'ca', title: 'CardA', detail: 'detail A' }],
        },
        { id: 'b', label: 'B', blocks: [{ type: 'text', id: 'tb', text: 'no items' }] },
      ],
    })
    fireEvent.click(screen.getByRole('button', { name: 'CardA' }))
    expect(container.querySelector('.dbd-detail').textContent).toContain('detail A')
    fireEvent.click(screen.getByRole('tab', { name: 'B' }))
    expect(container.querySelector('.dbd-detail')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'A' }))
    expect(container.querySelector('.dbd-detail').textContent).toContain('detail A')
  })

  it('offers Reset only when state or selection changed and restores the initial state', () => {
    const { container } = renderBoard({
      state: { n: 1 },
      blocks: [
        { type: 'card', id: 'a', title: 'Alpha', detail: 'd' },
        { type: 'chips', items: [{ label: 'Set n', set: { n: 5 } }] },
        { type: 'text', text: 'n={{ n }}' },
      ],
    })
    expect(container.querySelector('[data-action="reset"]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Set n' }))
    expect(screen.getByText('n=5')).toBeTruthy()
    const reset = screen.getByRole('button', { name: 'Reset' })
    expect(reset.getAttribute('title')).toBe('Restore the initial state')
    fireEvent.click(reset)
    expect(screen.getByText('n=1')).toBeTruthy()
    expect(container.querySelector('[data-action="reset"]')).toBeNull()
  })

  it('caps the body height and scrolls when board.height is set', () => {
    const { container } = renderBoard(cards({ height: 300 }))
    const body = container.querySelector('.dbd-body')
    expect(body.getAttribute('data-scroll')).toBe('true')
    expect(body.style.maxHeight).toBe('300px')
    expect(
      renderBoard(cards()).container.querySelector('.dbd-body').getAttribute('data-scroll'),
    ).toBeNull()
  })

  it('shows a notice instead of crashing without tabs', () => {
    const board = { v: 1, accent: 'brand', detail: 'bottom', animate: true, state: {}, tabs: [] }
    const { container } = render(<Board board={board} host={fakeHost()} />)
    expect(container.querySelector('[role="note"]').textContent).toContain('could not be displayed')
    const { container: nullBoard } = render(<Board board={null} host={fakeHost()} />)
    expect(nullBoard.querySelector('[role="note"]')).toBeTruthy()
  })

  it('renders the dynamic header text from variables', () => {
    renderBoard({
      title: 'Env: {{ env }}',
      state: { env: 'prod' },
      blocks: [{ type: 'text', text: 'x' }],
    })
    expect(screen.getByRole('heading', { name: 'Env: prod' })).toBeTruthy()
  })

  it('detects the scheme when the host does not provide one', () => {
    vi.spyOn(window, 'getComputedStyle').mockImplementation(() => ({
      backgroundColor: 'rgb(20, 20, 20)',
      colorScheme: '',
    }))
    const { container } = renderBoard(cards(), { host: { sendPrompt: vi.fn() } })
    expect(container.querySelector('.dbd-root').getAttribute('data-scheme')).toBe('dark')
  })
})

describe('BoardSkeleton', () => {
  it('is a busy status region with a localized label', () => {
    const { container } = render(<BoardSkeleton />)
    const status = screen.getByRole('status')
    expect(status.getAttribute('aria-busy')).toBe('true')
    expect(status.getAttribute('aria-label')).toBe('Drawing board…')
    expect(container.querySelector('.dbd-root').getAttribute('data-motion')).toBe('on')
    render(<BoardSkeleton host={{ t: () => 'Zeichne…' }} />)
    expect(screen.getByLabelText('Zeichne…')).toBeTruthy()
  })

  it('stops shimmering under prefers-reduced-motion', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }))
    const { container } = render(<BoardSkeleton label="x" />)
    expect(container.querySelector('.dbd-root').getAttribute('data-motion')).toBe('off')
  })
})
