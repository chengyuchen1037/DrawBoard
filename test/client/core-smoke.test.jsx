// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { screen } from '@testing-library/react'
import { renderBoard } from './helpers/board.jsx'

describe('smoke', () => {
  it('renders a board end to end', () => {
    const { container } = renderBoard({
      title: 'Demo',
      subtitle: 'v1',
      blocks: [
        { type: 'card', id: 'a', title: 'Alpha', text: 'hello **world**', detail: 'more' },
        { type: 'text', text: 'plain' },
      ],
    })
    expect(screen.getByText('Demo')).toBeTruthy()
    expect(container.querySelector('[data-dbd-id="a"]')).toBeTruthy()
    expect(container.querySelector('strong')?.textContent).toBe('world')
  })
})
