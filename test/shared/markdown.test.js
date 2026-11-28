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

describe('heading detection on long lines', () => {
  // `# a` + N spaces + `x` used to take cubic time in the heading pattern (about 17 s for 8000
  // spaces), and a board can carry such a line in any `text`. Lines over 200 characters are
  // never headings, so they are read as plain paragraph text (the pattern costs about 1 ms on the
  // worst 200-character line, about 6.5 ms on a 400-character one; Node 24).
  const longLine = (spaces) => `# a${' '.repeat(spaces)}x`

  /** Fastest of up to three runs (stops early on a run that is hopelessly slow). */
  function fastest(fn, budget = 50) {
    let best = Infinity
    for (let run = 0; run < 3 && best >= budget; run += 1) {
      const started = performance.now()
      fn()
      best = Math.min(best, performance.now() - started)
      if (best > budget * 20) break
    }
    return best
  }

  it.each([800, 1600, 2400, 8000])(
    'reads `# a` + %i spaces + `x` as a paragraph, within 50 ms',
    (spaces) => {
      let blocks
      const elapsed = fastest(() => {
        blocks = parseBlocks(longLine(spaces))
      })
      expect(blocks).toHaveLength(1)
      expect(blocks[0].type).toBe('p')
      expect(elapsed).toBeLessThan(50)
    },
  )

  it('does not run the heading pattern on a later line of a paragraph either', () => {
    let blocks
    let plain
    const elapsed = fastest(() => {
      blocks = parseBlocks(`intro\n${longLine(2400)}`)
      plain = plainText(longLine(2400))
    })
    expect(blocks.map((b) => b.type)).toEqual(['p'])
    expect(plain.startsWith('# a')).toBe(true)
    expect(elapsed).toBeLessThan(50)
  })

  it('does not run the heading pattern on a list continuation line either', () => {
    let blocks
    const elapsed = fastest(() => {
      blocks = parseBlocks(`- item\n  ${longLine(2400)}`)
    })
    expect(blocks.map((b) => b.type)).toEqual(['ul'])
    expect(blocks[0].items).toHaveLength(1)
    expect(elapsed).toBeLessThan(50)
  })

  it('keeps ordinary headings, including generous whitespace within 200 characters', () => {
    const [h1] = parseBlocks(`#${' '.repeat(80)}Title${' '.repeat(80)}##`)
    expect(h1).toMatchObject({ type: 'h', level: 1, children: [text('Title')] })
    const [h2] = parseBlocks(`   ## ${'word '.repeat(30)}`)
    expect(h2.type).toBe('h')
    expect(h2.level).toBe(2)
    expect(parseBlocks('intro\n# Title').map((b) => b.type)).toEqual(['p', 'h'])
  })

  it('treats a line of exactly 200 characters as a heading and 201 as a paragraph', () => {
    const at = `# ${'x'.repeat(198)}`
    const over = `# ${'x'.repeat(199)}`
    expect(at).toHaveLength(200)
    expect(over).toHaveLength(201)
    expect(parseBlocks(at)).toEqual([{ type: 'h', level: 1, children: [text('x'.repeat(198))] }])
    expect(parseBlocks(over)).toEqual([{ type: 'p', children: [text(over)] }])
  })

  it('reads a heading-like line of 300 characters as a paragraph (it was a heading before the cap)', () => {
    const between = `# ${'x'.repeat(298)}`
    expect(between).toHaveLength(300)
    expect(parseBlocks(between)).toEqual([{ type: 'p', children: [text(between)] }])
  })

  it('reads an over-long heading-like line as ordinary text and keeps the blocks around it', () => {
    const long = `## ${'word '.repeat(100)}`
    const blocks = parseBlocks(`# Top\n\n${long}\n\n### End`)
    expect(blocks.map((b) => b.type)).toEqual(['h', 'p', 'h'])
    expect(plainText(long).startsWith('## word')).toBe(true)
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
