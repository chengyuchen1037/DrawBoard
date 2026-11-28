// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BoardProvider } from '../../src/client/board/provider.jsx'
import { RenderBlocks } from '../../src/client/board/registry.js'
import { HtmlBlock } from '../../src/client/board/blocks/html.jsx'
import { EN } from '../../src/client/board/strings-html.js'
import { normalizeBoard } from '../../src/shared/normalize.js'
import { clearParsedBoards, parseBoardArgs } from '../../src/client/chat/boards.js'

const t = (key, params) => {
  const template = EN[key] ?? key
  return template.replace(/\{(\w+)\}/g, (_, name) => String(params?.[name] ?? ''))
}

function setup({ html = '<p>hi</p>', block = {}, host = {} } = {}) {
  const spec = { blocks: [{ type: 'html', id: 'w', html, ...block }] }
  const { board, issues } = normalizeBoard(spec, { allowHtml: true })
  expect(board, JSON.stringify(issues)).not.toBeNull()
  const fakeHost = {
    t,
    allowHtml: true,
    sendPrompt: vi.fn(async () => ({ ok: true })),
    draftPrompt: vi.fn(),
    ...host,
  }
  const view = render(
    <BoardProvider board={board} host={fakeHost} variant="live">
      <RenderBlocks blocks={board.tabs[0].blocks} />
    </BoardProvider>,
  )
  const iframe = () => view.container.querySelector('iframe')
  const post = (data, source) =>
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', { data, source: source ?? iframe().contentWindow }),
      )
    })
  return { ...view, host: fakeHost, iframe, post }
}

const send = (text) => ({ drawboard: 1, type: 'send', text })

beforeEach(() => {
  vi.useRealTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('HtmlBlock rendering', () => {
  it('renders a sandboxed, CSP-protected frame and nothing more permissive', () => {
    const { iframe } = setup({ html: '<h1>Hello</h1>' })
    const frame = iframe()
    expect(frame).not.toBeNull()
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts')
    expect(frame.getAttribute('referrerpolicy')).toBe('no-referrer')
    const doc = frame.getAttribute('srcdoc')
    expect(doc).toContain('Content-Security-Policy')
    expect(doc).toContain('<h1>Hello</h1>')
    expect(doc.indexOf('Content-Security-Policy')).toBeLessThan(doc.indexOf('<h1>Hello</h1>'))
    expect(frame.getAttribute('title')).toBe('Custom widget')
    expect(frame.hasAttribute('src')).toBe(false)
  })

  it('uses the block title and initial height (clamped)', () => {
    const { iframe, container } = setup({ block: { title: 'Sim', height: 333 } })
    expect(iframe().getAttribute('title')).toBe('Sim')
    expect(iframe().style.height).toBe('333px')
    expect(container.querySelector('.dbd-html-title').textContent).toBe('Sim')
  })

  it('shows a notice instead of a frame when html is disabled by the operator', () => {
    const { container } = setup({ host: { allowHtml: false } })
    expect(container.querySelector('iframe')).toBeNull()
    expect(screen.getByRole('note').textContent).toMatch(/turned off/)
  })
})

describe('html stays off unless the host says so', () => {
  const htmlSpec = { blocks: [{ type: 'html', id: 'w', html: '<p>hi</p>' }] }
  const renderWith = (board, host) =>
    render(
      <BoardProvider board={board} host={host} variant="live">
        <RenderBlocks blocks={board.tabs[0].blocks} />
      </BoardProvider>,
    )

  it('mounts no frame when the host gives no allowHtml, or anything but the boolean true', () => {
    for (const host of [
      { allowHtml: undefined },
      { allowHtml: null },
      { allowHtml: 'true' },
      { allowHtml: 1 },
    ]) {
      const { container, unmount } = setup({ host })
      expect(container.querySelector('iframe'), JSON.stringify(host)).toBeNull()
      expect(container.querySelector('.dbd-html-note').getAttribute('data-state')).toBe('disabled')
      unmount()
    }
  })

  it('mounts no frame when there is no host at all', () => {
    const { board } = normalizeBoard(htmlSpec, { allowHtml: true })
    const { container } = render(
      <BoardProvider board={board} variant="live">
        <RenderBlocks blocks={board.tabs[0].blocks} />
      </BoardProvider>,
    )
    expect(container.querySelector('iframe')).toBeNull()
    expect(container.querySelector('.dbd-html-note').getAttribute('data-state')).toBe('disabled')
  })

  it('a logged board parses with its html block, but mounts a frame only when the host allows it', () => {
    clearParsedBoards()
    const parsed = parseBoardArgs(JSON.stringify(htmlSpec))
    // parsing lets the html block through (the display gate is the renderer's allowHtml)...
    expect(parsed.board).not.toBeNull()
    expect(parsed.board.tabs[0].blocks[0]).toMatchObject({ type: 'html', html: '<p>hi</p>' })
    // ...and with the host's default (no allowHtml) nothing is mounted
    const closed = renderWith(parsed.board, { t })
    expect(closed.container.querySelector('iframe')).toBeNull()
    expect(closed.container.querySelector('.dbd-html-note').getAttribute('data-state')).toBe(
      'disabled',
    )
    closed.unmount()
    // only an explicit true mounts the sandboxed frame
    const open = renderWith(parsed.board, { t, allowHtml: true })
    expect(open.container.querySelector('iframe')).not.toBeNull()
  })
})

describe('messages from the frame', () => {
  it('ignores messages from any other window and malformed payloads', () => {
    const { post, container } = setup()
    post(send('Deploy'), window) // wrong source
    post({ drawboard: 1, type: 'send' })
    post({ drawboard: 1, type: 'nope' })
    post('send')
    expect(container.querySelector('.dbd-html-confirm')).toBeNull()
  })

  it('never auto-sends: a send request needs an explicit click on Send', async () => {
    const { post, host, container } = setup()
    post(send('Deploy to production'))
    const bar = container.querySelector('.dbd-html-confirm')
    expect(bar).not.toBeNull()
    expect(bar.textContent).toContain('Deploy to production')
    expect(host.sendPrompt).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    })
    expect(host.sendPrompt).toHaveBeenCalledWith('Deploy to production')
    expect(container.querySelector('.dbd-html-confirm')).toBeNull()
  })

  it('lets the user edit first (draft) or dismiss', () => {
    const { post, host, container } = setup()
    post(send('first'))
    fireEvent.click(screen.getByRole('button', { name: 'Edit first' }))
    expect(host.draftPrompt).toHaveBeenCalledWith('first')
    expect(container.querySelector('.dbd-html-confirm')).toBeNull()
    expect(host.sendPrompt).not.toHaveBeenCalled()

    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 5_000)
    post(send('second'))
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(container.querySelector('.dbd-html-confirm')).toBeNull()
    expect(host.sendPrompt).not.toHaveBeenCalled()
  })

  it('dismisses with Escape', () => {
    const { post, container } = setup()
    post(send('x'))
    fireEvent.keyDown(container.querySelector('.dbd-html-confirm'), { key: 'Escape' })
    expect(container.querySelector('.dbd-html-confirm')).toBeNull()
  })

  it('shows send failures inside the confirmation and keeps it open', async () => {
    const { post, container } = setup({
      host: { sendPrompt: vi.fn(async () => ({ ok: false, error: 'archived' })) },
    })
    post(send('x'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    })
    expect(container.querySelector('.dbd-html-confirm-error').textContent).toBe('archived')
    expect(screen.getByRole('button', { name: 'Send' }).disabled).toBe(false)
  })

  it('puts drafts into the composer directly (no confirmation needed)', () => {
    const { post, host, container } = setup()
    post({ drawboard: 1, type: 'draft', text: 'Deploy ' })
    expect(host.draftPrompt).toHaveBeenCalledWith('Deploy ')
    expect(container.querySelector('.dbd-html-confirm')).toBeNull()
    expect(screen.getByRole('status').textContent).toMatch(/draft/)
  })

  it('asks before opening links and opens them without opener access', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const { post, container } = setup()
    post({ drawboard: 1, type: 'open', url: 'https://example.com/docs' })
    expect(container.querySelector('.dbd-html-confirm').textContent).toContain(
      'https://example.com/docs',
    )
    expect(open).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Open link' }))
    expect(open).toHaveBeenCalledWith('https://example.com/docs', '_blank', 'noopener,noreferrer')
  })

  it('rate-limits requests (one per 800 ms, at most 20 per frame)', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(1_000_000)
    const { post, container } = setup()
    post(send('a'))
    post(send('b')) // same instant → ignored
    expect(container.querySelector('.dbd-html-confirm-text').textContent).toBe('a')
    for (let i = 0; i < 40; i += 1) {
      vi.setSystemTime(1_000_000 + (i + 1) * 1_000)
      post({ drawboard: 1, type: 'draft', text: `d${i}` })
    }
    expect(screen.getByText(/too many requests/)).toBeTruthy()
  })
})

describe('sizing, theme and navigation', () => {
  it('follows automatic resize requests up to the cap and honours explicit ones when auto is off', () => {
    const auto = setup({ block: { height: 100 } })
    auto.post({ drawboard: 1, type: 'resize', height: 410 })
    expect(auto.iframe().style.height).toBe('410px')
    auto.post({ drawboard: 1, type: 'resize', height: 5000 })
    expect(auto.iframe().style.height).toBe('800px')
    auto.post({ drawboard: 1, type: 'resize', height: 10 })
    expect(auto.iframe().style.height).toBe('60px')
    auto.unmount()

    const fixed = setup({ block: { height: 200, autoHeight: false } })
    fixed.post({ drawboard: 1, type: 'resize', height: 500 })
    expect(fixed.iframe().style.height).toBe('200px')
    fixed.post({ drawboard: 1, type: 'resize', height: 500, explicit: true })
    expect(fixed.iframe().style.height).toBe('500px')
  })

  it('answers "ready" with the host theme and never reloads the frame for it', () => {
    const { post, iframe } = setup()
    const win = iframe().contentWindow
    const spy = vi.spyOn(win, 'postMessage')
    const before = iframe().getAttribute('srcdoc')
    post({ drawboard: 1, type: 'ready' })
    const sent = spy.mock.calls.map(([message]) => message).find((m) => m.type === 'init')
    expect(sent).toMatchObject({ drawboard: 1, type: 'init' })
    expect(typeof sent.vars.bg).toBe('string')
    expect(iframe().getAttribute('srcdoc')).toBe(before)
  })

  it('replaces the frame with a notice when it navigates away (second load)', () => {
    const { iframe, container } = setup()
    fireEvent.load(iframe()) // our own srcdoc
    expect(container.querySelector('iframe')).not.toBeNull()
    fireEvent.load(iframe()) // a navigation or reload by the widget
    expect(container.querySelector('iframe')).toBeNull()
    expect(screen.getByRole('note').textContent).toMatch(/navigate away/)
  })

  it('reloads only when the html itself changes', () => {
    const spec = (html) =>
      normalizeBoard({ blocks: [{ type: 'html', id: 'w', html }] }, { allowHtml: true }).board
    const host = { t, allowHtml: true, sendPrompt: vi.fn(), draftPrompt: vi.fn() }
    const view = render(
      <BoardProvider board={spec('<p>one</p>')} host={host} variant="live">
        <HtmlBlock block={spec('<p>one</p>').tabs[0].blocks[0]} />
      </BoardProvider>,
    )
    const first = view.container.querySelector('iframe').getAttribute('srcdoc')
    view.rerender(
      <BoardProvider board={spec('<p>one</p>')} host={host} variant="live">
        <HtmlBlock block={spec('<p>one</p>').tabs[0].blocks[0]} />
      </BoardProvider>,
    )
    expect(view.container.querySelector('iframe').getAttribute('srcdoc')).toBe(first)
    view.rerender(
      <BoardProvider board={spec('<p>two</p>')} host={host} variant="live">
        <HtmlBlock block={spec('<p>two</p>').tabs[0].blocks[0]} />
      </BoardProvider>,
    )
    expect(view.container.querySelector('iframe').getAttribute('srcdoc')).toContain('<p>two</p>')
  })
})
