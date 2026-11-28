// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CONFIG_ROUTE,
  loadHostConfig,
  resetHostConfigForTests,
  useAllowHtml,
} from '../../src/client/chat/config.js'

function Probe() {
  return <span data-testid="flag">{String(useAllowHtml())}</span>
}

const flag = () => screen.getByTestId('flag').textContent
const settle = () => new Promise((r) => setTimeout(r, 20))

afterEach(() => {
  resetHostConfigForTests()
  vi.unstubAllGlobals()
})

describe('host config', () => {
  it('starts with html disabled and honours the Host setting once loaded', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ v: 1, allowHtml: false }) })
    vi.stubGlobal('fetch', fetchMock)
    render(<Probe />)
    expect(flag()).toBe('false')
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await settle()
    expect(flag()).toBe('false')
    expect(fetchMock.mock.calls[0][0]).toBe(CONFIG_ROUTE)
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include' })
  })

  it('enables html only when the Host explicitly answers allowHtml: true', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ v: 1, allowHtml: true }) })
    vi.stubGlobal('fetch', fetchMock)
    render(<Probe />)
    expect(flag()).toBe('false')
    await waitFor(() => expect(flag()).toBe('true'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('stays disabled while the Host has not answered yet', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})))
    render(<Probe />)
    await settle()
    expect(flag()).toBe('false')
  })

  it('stays disabled when the route is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    render(<Probe />)
    await settle()
    expect(flag()).toBe('false')
  })

  it('stays disabled when the route answers an error status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }))
    render(<Probe />)
    await settle()
    expect(flag()).toBe('false')
  })

  it('stays disabled when the answer is not JSON', async () => {
    const json = vi.fn().mockRejectedValue(new SyntaxError('Unexpected token < in JSON'))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json }))
    render(<Probe />)
    await waitFor(() => expect(json).toHaveBeenCalled())
    await settle()
    expect(flag()).toBe('false')
  })

  it.each([
    ['a non-boolean allowHtml', { allowHtml: 'maybe' }],
    ['the string "true"', { allowHtml: 'true' }],
    ['the number 1', { allowHtml: 1 }],
    ['no allowHtml key', { v: 1 }],
    ['an array', [true]],
    ['null', null],
    ['a bare string', 'allowHtml'],
  ])('stays disabled when the answer is %s', async (_label, body) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => body }))
    render(<Probe />)
    await settle()
    expect(flag()).toBe('false')
  })

  it('uses a disabled server snapshot, so server rendering and hydration start closed', () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})))
    expect(renderToString(<Probe />)).toContain('>false<')
  })

  it('resets to disabled', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ allowHtml: true }) }),
    )
    const first = render(<Probe />)
    await waitFor(() => expect(flag()).toBe('true'))
    first.unmount()
    resetHostConfigForTests()
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})))
    render(<Probe />)
    expect(flag()).toBe('false')
  })

  it('loads only once', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false })
    vi.stubGlobal('fetch', fetchMock)
    loadHostConfig()
    loadHostConfig()
    render(<Probe />)
    await new Promise((r) => setTimeout(r, 10))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
