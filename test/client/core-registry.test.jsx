// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import { BLOCKS, RenderBlock, RenderBlocks } from '../../src/client/board/registry.js'
import { BLOCK_TYPES } from '../../src/shared/limits.js'
import { renderBlock, renderProvider } from './helpers/board.jsx'

describe('registry', () => {
  it('maps every block type to a component', () => {
    for (const type of BLOCK_TYPES) expect(typeof BLOCKS[type], type).toBe('function')
  })

  it('wraps each block with its id and type (anchor for links and tests)', () => {
    const { container } = renderBlock({ type: 'text', id: 'hello', text: 'Hi' })
    const wrapper = container.querySelector('.dbd-block')
    expect(wrapper.getAttribute('data-dbd-id')).toBe('hello')
    expect(wrapper.getAttribute('data-dbd-type')).toBe('text')
    expect(screen.getByText('Hi')).toBeTruthy()
  })

  it('hides a block while `when` is falsy and reacts to variables', () => {
    const view = renderBlock(
      { type: 'text', id: 't', text: 'Shown', when: '{{ show }}' },
      { state: { show: false } },
    )
    expect(view.container.querySelector('.dbd-block')).toBeNull()
    act(() => view.rt.setVar('show', true))
    expect(screen.getByText('Shown')).toBeTruthy()
    act(() => view.rt.setVar('show', false))
    expect(screen.queryByText('Shown')).toBeNull()
  })

  it('puts grow / span / stagger hints on the wrapper as CSS variables', () => {
    const view = renderProvider(
      { blocks: [{ type: 'text', text: 'x' }] },
      {
        children: (
          <>
            <RenderBlock block={{ type: 'text', id: 'g3', text: 'a', grow: 3, span: 2 }} />
            <RenderBlock block={{ type: 'text', id: 'g0', text: 'b', grow: 0 }} />
            <RenderBlocks
              blocks={[
                { type: 'text', id: 'i1', text: 'c' },
                { type: 'text', id: 'i2', text: 'd' },
              ]}
            />
          </>
        ),
      },
    )
    const style = (id) => view.container.querySelector(`[data-dbd-id="${id}"]`).style
    expect(style('g3').getPropertyValue('--dbd-grow')).toBe('3')
    expect(style('g3').getPropertyValue('--dbd-span')).toBe('2')
    expect(style('g0').getPropertyValue('--dbd-grow')).toBe('0')
    expect(style('g0').getPropertyValue('--dbd-basis')).toBe('auto')
    expect(style('i1').getPropertyValue('--dbd-i')).toBe('0')
    expect(style('i2').getPropertyValue('--dbd-i')).toBe('1')
  })

  it('isolates a crashing block with an inline notice and keeps its siblings', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    // React re-dispatches render errors as window `error` events in dev; swallow them (jsdom logs them).
    const swallow = (event) => event.preventDefault()
    window.addEventListener('error', swallow)
    BLOCKS.boom = () => {
      throw new Error('boom')
    }
    try {
      const view = renderProvider(
        { blocks: [{ type: 'text', text: 'x' }] },
        {
          children: (
            <>
              <RenderBlock block={{ type: 'boom', id: 'x1' }} />
              <RenderBlock block={{ type: 'text', id: 'x2', text: 'still here' }} />
            </>
          ),
        },
      )
      const notice = view.container.querySelector('[data-dbd-error="crash"]')
      expect(notice).toBeTruthy()
      expect(notice.getAttribute('role')).toBe('note')
      expect(notice.textContent).toContain('could not be displayed')
      expect(screen.getByText('still here')).toBeTruthy()
    } finally {
      delete BLOCKS.boom
      window.removeEventListener('error', swallow)
    }
  })

  it('shows a notice for an unknown block type and ignores non-objects', () => {
    const view = renderProvider(
      { blocks: [{ type: 'text', text: 'x' }] },
      {
        children: (
          <>
            <RenderBlock block={{ type: 'nope', id: 'u1' }} />
            <RenderBlock block={null} />
            <RenderBlock block={{ type: 'constructor', id: 'u2' }} />
          </>
        ),
      },
    )
    const notices = view.container.querySelectorAll('[data-dbd-error="unknown"]')
    expect(notices.length).toBe(2)
    expect(notices[0].textContent).toContain('nope')
  })

  it('renders lists of blocks and tolerates a non-array', () => {
    const view = renderProvider(
      { blocks: [{ type: 'text', text: 'x' }] },
      { children: <RenderBlocks blocks={undefined} /> },
    )
    expect(view.container.querySelectorAll('.dbd-block').length).toBe(0)
  })
})
