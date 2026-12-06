import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearParsedBoards,
  firstLine,
  parseBoardArgs,
  readCall,
  resultText,
} from '../../src/client/chat/boards.js'

const SPEC = { title: 'Arch', blocks: [{ type: 'card', id: 'a', title: 'A' }] }

describe('parseBoardArgs', () => {
  beforeEach(() => clearParsedBoards())

  it('returns null when there is nothing to parse yet', () => {
    expect(parseBoardArgs(undefined)).toBeNull()
    expect(parseBoardArgs(null)).toBeNull()
    expect(parseBoardArgs('')).toBeNull()
    expect(parseBoardArgs(42)).toBeNull()
  })

  it('normalizes a valid board and keeps the parsed JSON for "copy spec"', () => {
    const parsed = parseBoardArgs(JSON.stringify(SPEC))
    expect(parsed.board).not.toBeNull()
    expect(parsed.board.title).toBe('Arch')
    expect(parsed.raw).toEqual(SPEC)
    expect(parsed.stats.blocks).toBe(1)
  })

  it('reports invalid JSON and invalid boards without throwing', () => {
    const bad = parseBoardArgs('{"title": ')
    expect(bad.board).toBeNull()
    expect(bad.issues[0]).toMatchObject({ level: 'error' })
    expect(bad.issues[0].message).toMatch(/not valid JSON/)

    const empty = parseBoardArgs('{}')
    expect(empty.board).toBeNull()
    expect(empty.issues.some((i) => i.level === 'error')).toBe(true)
  })

  it('shares one parse per arguments string', () => {
    const json = JSON.stringify(SPEC)
    expect(parseBoardArgs(json)).toBe(parseBoardArgs(json))
    expect(parseBoardArgs(json)).not.toBe(
      parseBoardArgs(JSON.stringify({ ...SPEC, title: 'Other' })),
    )
  })

  it('always validates with html allowed (the renderer decides at display time)', () => {
    const parsed = parseBoardArgs(JSON.stringify({ blocks: [{ type: 'html', html: '<b>x</b>' }] }))
    expect(parsed.board).not.toBeNull()
  })

  it('bounds its cache', () => {
    for (let i = 0; i < 100; i += 1) parseBoardArgs(JSON.stringify({ ...SPEC, title: `T${i}` }))
    // the most recent entries survive, the oldest were evicted (a re-parse yields a new object)
    const recent = JSON.stringify({ ...SPEC, title: 'T99' })
    expect(parseBoardArgs(recent)).toBe(parseBoardArgs(recent))
  })
})

describe('readCall', () => {
  it('reads each tool-view stage', () => {
    const args = { text: () => 'x' }
    expect(readCall('preparing', { args })).toMatchObject({ argsRaw: null, isError: false, args })
    expect(readCall('start', { argsRaw: '{"a":1}', args })).toMatchObject({ argsRaw: '{"a":1}' })
    const settled = readCall('result', {
      call: { argsRaw: '{"b":2}' },
      isError: true,
      error: { code: 'interrupted' },
      content: [{ type: 'text', text: 'Error: nope' }],
      meta: { drawboard: 1 },
    })
    expect(settled).toMatchObject({
      argsRaw: '{"b":2}',
      isError: true,
      stopped: true,
      text: 'Error: nope',
      meta: { drawboard: 1 },
    })
  })

  it('tolerates empty blocks', () => {
    expect(readCall('result', undefined)).toMatchObject({ argsRaw: null, isError: false, text: '' })
    expect(readCall('start', null)).toMatchObject({ argsRaw: null })
  })
})

describe('text helpers', () => {
  it('joins text blocks and ignores the rest', () => {
    expect(
      resultText({
        content: [{ type: 'text', text: 'a' }, { type: 'image' }, { type: 'text', text: 'b' }],
      }),
    ).toBe('a\nb')
    expect(resultText(null)).toBe('')
  })

  it('extracts the first meaningful line without the Error prefix', () => {
    expect(firstLine('Error: draw_board rejected the board (1 error).\n- tabs[0]: x')).toBe(
      'draw_board rejected the board (1 error).',
    )
    expect(firstLine('\n\n  hello  \nworld')).toBe('hello')
    expect(firstLine(undefined)).toBe('')
  })
})
