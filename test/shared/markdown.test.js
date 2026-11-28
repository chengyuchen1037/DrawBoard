import { describe, expect, it } from 'vitest'
import { parseBlocks, parseInline, plainText, safeUrl } from '../../src/shared/markdown.js'

const text = (v) => ({ t: 'text', v })

describe('safeUrl', () => {
  it('allows only absolute http(s) and mailto URLs', () => {
    expect(safeUrl('https://example.com/a?b=1#c')).toBe('https://example.com/a?b=1#c')
    expect(safeUrl('HTTP://EXAMPLE.COM')).toBe('HTTP://EXAMPLE.COM')
    expect(safeUrl('mailto:a@b.co')).toBe('mailto:a@b.co')
    for (const bad of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      ' javascript:alert(1)',
      'data:text/html,<b>',
      'vbscript:x',
      'file:///etc/passwd',
      '//evil.com',
      '/relative',
      'https://a b',
      'https://a"b',
      '',
      '   ',
      undefined,
      null,
      42,
    ]) {
      expect(safeUrl(bad)).toBeNull()
    }
    expect(safeUrl(`https://x.com/${'a'.repeat(3000)}`)).toBeNull()
  })
})

describe('parseInline', () => {
  it('parses emphasis, strike and code', () => {
    expect(parseInline('a **b** c')).toEqual([text('a '), { t: 'b', c: [text('b')] }, text(' c')])
    expect(parseInline('*i* and _j_')).toEqual([
      { t: 'i', c: [text('i')] },
      text(' and '),
      { t: 'i', c: [text('j')] },
    ])
    expect(parseInline('~~gone~~')).toEqual([{ t: 's', c: [text('gone')] }])
    expect(parseInline('use `npm test` now')).toEqual([
      text('use '),
      { t: 'code', v: 'npm test' },
      text(' now'),
    ])
    expect(parseInline('``a `b` c``')).toEqual([{ t: 'code', v: 'a `b` c' }])
  })

  it('nests emphasis', () => {
    expect(parseInline('**bold *and italic* text**')).toEqual([
      { t: 'b', c: [text('bold '), { t: 'i', c: [text('and italic')] }, text(' text')] },
    ])
  })

  it('leaves unmatched or spaced markers literal', () => {
    expect(plainText('2 * 3 * 4')).toBe('2 * 3 * 4')
    expect(plainText('a **b')).toBe('a **b')
    expect(plainText('snake_case_name stays')).toBe('snake_case_name stays')
    expect(plainText('single ~ tilde')).toBe('single ~ tilde')
    expect(plainText('trailing *')).toBe('trailing *')
  })

  it('handles escapes', () => {
    expect(parseInline('\\*not italic\\*')).toEqual([text('*not italic*')])
    expect(parseInline('a \\\\ b')).toEqual([text('a \\ b')])
    expect(parseInline('\\q')).toEqual([text('\\q')])
  })

  it('turns newlines into line breaks', () => {
    expect(parseInline('a\nb')).toEqual([text('a'), { t: 'br' }, text('b')])
  })

  it('creates links only for safe URLs', () => {
    expect(parseInline('[docs](https://x.dev/a)')).toEqual([
      { t: 'a', href: 'https://x.dev/a', c: [text('docs')] },
    ])
    expect(parseInline('[**b**](https://x.dev)')).toEqual([
      { t: 'a', href: 'https://x.dev', c: [{ t: 'b', c: [text('b')] }] },
    ])
    expect(parseInline('[x](javascript:alert(1))')).toEqual([text('x')])
    expect(parseInline('[x](data:text/html;base64,AAAA)')).toEqual([text('x')])
    expect(parseInline('[x](/relative)')).toEqual([text('x')])
    expect(parseInline('[unclosed](https://x.dev')).toEqual([text('[unclosed](https://x.dev')])
    expect(parseInline('[a](https://x.dev/p_(1))')).toEqual([
      { t: 'a', href: 'https://x.dev/p_(1)', c: [text('a')] },
    ])
  })

  it('treats HTML as text', () => {
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([
      text('<img src=x onerror=alert(1)>'),
    ])
    expect(parseInline('<b>x</b>')).toEqual([text('<b>x</b>')])
  })

  it('handles CJK, emoji and empty input', () => {
    expect(parseInline('**服务** ✅ 就绪')).toEqual([
      { t: 'b', c: [text('服务')] },
      text(' ✅ 就绪'),
    ])
    expect(parseInline('')).toEqual([])
    expect(parseInline(undefined)).toEqual([])
    expect(parseInline(12)).toEqual([])
  })
})

describe('parseBlocks', () => {
  it('parses paragraphs, headings and rules', () => {
    const blocks = parseBlocks('# Title\n\nfirst line\nsecond line\n\n---\n\n### Small')
    expect(blocks.map((b) => b.type)).toEqual(['h', 'p', 'hr', 'h'])
    expect(blocks[0]).toMatchObject({ level: 1, children: [text('Title')] })
    expect(blocks[1].children).toEqual([text('first line'), { t: 'br' }, text('second line')])
    expect(blocks[3].level).toBe(3)
  })

  it('parses bullet and ordered lists with continuation lines', () => {
    const [ul, ol] = parseBlocks('- one\n* two\n  more\n+ three\n\n1. a\n2) b')
    expect(ul.type).toBe('ul')
    expect(ul.items).toHaveLength(3)
    expect(ul.items[1]).toEqual([text('two'), { t: 'br' }, text('more')])
    expect(ol.type).toBe('ol')
    expect(ol.items).toEqual([[text('a')], [text('b')]])
  })

  it('parses fenced code, including unterminated fences', () => {
    expect(parseBlocks('```js\nconst a = 1\n\nlet b\n```')).toEqual([
      { type: 'code', lang: 'js', text: 'const a = 1\n\nlet b' },
    ])
    expect(parseBlocks('```\nnever closed\nstill code')).toEqual([
      { type: 'code', lang: '', text: 'never closed\nstill code' },
    ])
    expect(parseBlocks('```\n**not bold**\n```')[0].text).toBe('**not bold**')
  })

  it('parses quotes (depth-limited) and stops paragraphs at block starters', () => {
    const [quote] = parseBlocks('> hello\n> > nested\n> > > deeper')
    expect(quote.type).toBe('quote')
    const mixed = parseBlocks('para\n- item')
    expect(mixed.map((b) => b.type)).toEqual(['p', 'ul'])
  })

  it('normalizes CRLF and ignores blank input', () => {
    expect(parseBlocks('a\r\n\r\nb').map((b) => b.type)).toEqual(['p', 'p'])
    expect(parseBlocks('')).toEqual([])
    expect(parseBlocks('\n\n  \n')).toEqual([])
    expect(parseBlocks(null)).toEqual([])
  })
})

describe('plainText', () => {
  it('strips markup and keeps readable structure', () => {
    expect(plainText('# T\n\n**a** and [l](https://x.dev)\n\n- x\n- y\n\n1. p')).toBe(
      'T\na and l\n• x\n• y\n1. p',
    )
    expect(plainText('`code` and ~~s~~')).toBe('code and s')
  })
})

describe('limits and hostile input', () => {
  it('clips giant input and bounds node counts', () => {
    const huge = '**x** '.repeat(50_000)
    const nodes = parseInline(huge)
    expect(nodes.length).toBeLessThanOrEqual(2100)
    expect(parseBlocks('- a\n'.repeat(5000)).length).toBeLessThanOrEqual(1)
  })

  it('survives deep nesting and pathological patterns quickly', () => {
    const started = Date.now()
    parseInline('*'.repeat(5000))
    parseInline('['.repeat(3000) + ']'.repeat(3000))
    parseInline('`'.repeat(5000))
    parseInline('**a *b _c ~~d `e` ~~ _ *b **'.repeat(200))
    parseBlocks('> '.repeat(500) + 'x')
    expect(Date.now() - started).toBeLessThan(1500)
  })

  it('never throws (seeded fuzz)', () => {
    let seed = 99
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    const atoms = [
      '*',
      '**',
      '_',
      '~~',
      '`',
      '```',
      '[',
      ']',
      '(',
      ')',
      '\\',
      '\n',
      '\n\n',
      '# ',
      '- ',
      '1. ',
      '> ',
      '---',
      'a',
      ' ',
      'https://x.dev',
      '<b>',
      '😀',
    ]
    for (let i = 0; i < 1500; i += 1) {
      let source = ''
      for (let j = 0; j < 1 + Math.floor(rand() * 30); j += 1)
        source += atoms[Math.floor(rand() * atoms.length)]
      expect(() => {
        parseBlocks(source)
        parseInline(source)
        plainText(source)
      }).not.toThrow()
    }
  })
})
