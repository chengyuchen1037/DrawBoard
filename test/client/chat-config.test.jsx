// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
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

afterEach(() => {
  resetHostConfigForTests()
  vi.unstubAllGlobals()
})

describe('host config', () => {
  it('defaults to html allowed and honours the Host setting once loaded', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ v: 1, allowHtml: false }) })
    vi.stubGlobal('fetch', fetchMock)
    render(<Probe />)
    expect(screen.getByTestId('flag').textContent).toBe('true')
    await waitFor(() => expect(screen.getByTestId('flag').textContent).toBe('false'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(CONFIG_ROUTE)
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include' })
  })

  it('keeps the defaults when the route fails or answers garbage', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    render(<Probe />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByTestId('flag').textContent).toBe('true')
    resetHostConfigForTests()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ allowHtml: 'maybe' }) }),
    )
    loadHostConfig()
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByTestId('flag').textContent).toBe('true')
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
