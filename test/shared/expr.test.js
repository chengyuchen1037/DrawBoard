import { describe, expect, it } from 'vitest'
import {
  FUNCTIONS,
  FUNCTION_NAMES,
  checkTemplate,
  compile,
  evaluate,
  formatValue,
  interpolate,
  isDynamic,
  resolveBool,
  resolveNumber,
} from '../../src/shared/expr.js'

const ev = (source, scope = {}) => evaluate(source, scope)

describe('operators and precedence', () => {
  it.each([
    ['1 + 2 * 3', 7],
    ['(1 + 2) * 3', 9],
    ['10 - 4 - 3', 3],
    ['2 ** 3 ** 2', 512],
    ['-2 ** 2', -4],
    ['2 ** -1', 0.5],
    ['7 % 4', 3],
    ['10 / 4', 2.5],
    ['1 + 2 < 4', true],
    ['1 < 2 == true', true],
    ['!0', true],
    ['!!"x"', true],
    ['-"3"', -3],
    ['+"4"', 4],
    ['1 > 2 || 3 > 2', true],
    ['1 > 2 && 3 > 2', false],
    ['null ?? 5', 5],
    ['0 ?? 5', 0],
    ['true ? 1 : 2', 1],
    ['false ? 1 : true ? 3 : 4', 3],
    ['PI > 3.14 && E > 2.7', true],
    ['.5 + 1.5e1', 15.5],
  ])('%s → %j', (source, expected) => {
    expect(ev(source)).toEqual(expected)
  })

  it('concatenates when either side is a string', () => {
    expect(ev("'a' + 1")).toBe('a1')
    expect(ev("1 + 'a'")).toBe('1a')
    expect(ev("'n=' + (1/4)")).toBe('n=0.25')
    expect(ev("'x' + missing")).toBe('x')
  })

  it('has numeric-aware loose equality and strict equality', () => {
    expect(ev("'3' == 3")).toBe(true)
    expect(ev("'a' == 'a'")).toBe(true)
    expect(ev("'a' != 'b'")).toBe(true)
    expect(ev('null == missing')).toBe(true)
    expect(ev('null == 0')).toBe(false)
    expect(ev("'3' === 3")).toBe(false)
    expect(ev("env == 'prod'", { env: 'prod' })).toBe(true)
  })

  it('compares numbers numerically and others as strings', () => {
    expect(ev("'10' > '9'")).toBe(true)
    expect(ev("'b' > 'a'")).toBe(true)
    expect(ev('missing > 1')).toBe(false)
  })
})

describe('variables', () => {
  it('reads own properties of the scope only', () => {
    const scope = { n: 4, flag: true, tags: ['a', 'b'] }
    expect(ev('n * 2', scope)).toBe(8)
    expect(ev('flag && n', scope)).toBe(4)
    expect(ev('len(tags)', scope)).toBe(2)
    expect(ev('includes(tags, "b")', scope)).toBe(true)
  })

  it('cannot reach prototype members', () => {
    for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) {
      expect(ev(name, {})).toBeUndefined()
      expect(ev(`${name} ?? 'safe'`, {})).toBe('safe')
    }
    expect(ev('x', Object.create({ x: 1 }))).toBeUndefined()
    expect(ev('x', Object.create(null))).toBeUndefined()
  })

  it('has no property access, assignment or call-by-variable', () => {
    // `this` is just an (undefined) variable name, not a special form
    expect(ev('this', { a: 1 })).toBeUndefined()
    for (const bad of ['a.b', 'a[0]', 'a = 1', 'a(1)', 'new X()', '`x`', 'a; b']) {
      expect(compile(bad).ok).toBe(false)
      expect(ev(bad, { a: 1 })).toBeUndefined()
    }
  })
})

describe('functions', () => {
  it('exposes the whitelist', () => {
    expect(FUNCTION_NAMES).toEqual(expect.arrayContaining(['abs', 'fixed', 'if', 'sum', 'dur']))
    expect(Object.isFrozen(FUNCTIONS)).toBe(true)
  })

  it.each([
    ['abs(-3)', 3],
    ['ceil(1.2)', 2],
    ['floor(1.8)', 1],
    ['round(1.5)', 2],
    ['round(1.2345, 2)', 1.23],
    ['sqrt(16)', 4],
    ['pow(2, 10)', 1024],
    ['min(3, 1, 2)', 1],
    ['max(3, 1, 2)', 3],
    ['clamp(15, 0, 10)', 10],
    ['clamp(-5, 0, 10)', 0],
    ['sign(-9)', -1],
    ['hypot(3, 4)', 5],
    ['fixed(3.14159, 2)', '3.14'],
    ['fixed(2)', '2'],
    ['pct(0.256, 1)', '25.6%'],
    ['pct(1)', '100%'],
    ['si(1234)', '1.2k'],
    ['si(3400000)', '3.4M'],
    ['si(1000)', '1k'],
    ['si(0.5)', '0.5'],
    ['bytes(1536)', '1.5 KiB'],
    ['bytes(512)', '512 B'],
    ['bytes(5 * 1024 * 1024)', '5 MiB'],
    ['dur(65)', '1m 05s'],
    ['dur(3725)', '1h 02m 05s'],
    ['dur(4.2)', '4.2s'],
    ['dur(4)', '4s'],
    ['num("12")', 12],
    ['str(3.5)', '3.5'],
    ['upper("ab")', 'AB'],
    ['lower("AB")', 'ab'],
    ['trim("  x ")', 'x'],
    ['len("héllo")', 5],
    ['startsWith("deploy", "dep")', true],
    ['endsWith("deploy", "oy")', true],
    ['includes("deploy", "plo")', true],
    ['replace("a-b-c", "-", "+")', 'a+b+c'],
    ['sum(1, 2, 3)', 6],
    ['avg(2, 4)', 3],
    ['if(1 > 2, "a", "b")', 'b'],
  ])('%s → %j', (source, expected) => {
    expect(ev(source)).toEqual(expected)
  })

  it('works on arrays from the scope', () => {
    const scope = { xs: ['1', '2', '3'] }
    expect(ev('sum(xs)', scope)).toBe(6)
    expect(ev('avg(xs)', scope)).toBe(2)
    expect(ev('count(xs)', scope)).toBe(3)
    expect(ev('join(xs, "-")', scope)).toBe('1-2-3')
    expect(ev('join(xs)', scope)).toBe('1, 2, 3')
    expect(ev('max(xs)', scope)).toBe(3)
  })

  it('reports unknown functions and bad arity at compile time', () => {
    expect(compile('nope(1)')).toMatchObject({
      ok: false,
      error: expect.stringContaining('unknown function'),
    })
    expect(compile('abs()')).toMatchObject({ ok: false, error: expect.stringContaining('abs()') })
    expect(compile('abs(1, 2)').ok).toBe(false)
    expect(ev('constructor(1)')).toBeUndefined()
    expect(compile('toString(1)').ok).toBe(false)
  })

  it('yields non-finite results as formatted dashes', () => {
    expect(ev('1 / 0')).toBe(Infinity)
    expect(formatValue(ev('1 / 0'))).toBe('—')
    expect(ev('sqrt(-1)')).toBeNaN()
    expect(ev('fixed("abc")')).toBe('—')
  })
})

describe('formatValue', () => {
  it.each([
    [0.1 + 0.2, '0.3'],
    [1 / 3, '0.333333'],
    [-0, '0'],
    [42, '42'],
    [1234567.891, '1234567.891'],
    [1e21, '1e+21'],
    [Number.NaN, '—'],
    [Infinity, '—'],
    [null, '—'],
    [undefined, '—'],
    [true, 'true'],
    [false, 'false'],
    [['a', 1, null], 'a, 1, —'],
    ['text', 'text'],
  ])('%j → %s', (value, expected) => {
    expect(formatValue(value)).toBe(expected)
  })
})

describe('interpolate', () => {
  const scope = { replicas: 3, price: 12.5, env: 'prod', on: true, tags: ['a', 'b'] }

  it('returns non-strings and plain strings unchanged', () => {
    const object = {}
    expect(interpolate(object, scope)).toBe(object)
    expect(interpolate(5, scope)).toBe(5)
    expect(interpolate('plain', scope)).toBe('plain')
    expect(isDynamic('a {{ b }}')).toBe(true)
    expect(isDynamic('a')).toBe(false)
    expect(isDynamic(3)).toBe(false)
  })

  it('keeps the type of a lone expression', () => {
    expect(interpolate('{{ replicas * price }}', scope)).toBe(37.5)
    expect(interpolate('  {{ on }}  ', scope)).toBe(true)
    expect(interpolate('{{ tags }}', scope)).toEqual(['a', 'b'])
    expect(interpolate('{{ missing }}', scope)).toBeUndefined()
  })

  it('builds text when mixed with literals', () => {
    expect(interpolate('{{ replicas * price }} USD', scope)).toBe('37.5 USD')
    expect(interpolate('{{ replicas }}×{{ price }}', scope)).toBe('3×12.5')
    expect(interpolate("{{ env == 'prod' ? 'careful' : 'ok' }}", scope)).toBe('careful')
    expect(interpolate('{{ missing }} / {{ 1 / 0 }}', scope)).toBe('— / —')
    expect(interpolate('tags: {{ tags }}', scope)).toBe('tags: a, b')
  })

  it('is quote-aware and supports escapes', () => {
    expect(interpolate("{{ '}}' + 'x' }}", scope)).toBe('}}x')
    expect(interpolate('\\{{ not }} {{ 1 + 1 }}', scope)).toBe('{{ not }} 2')
    expect(interpolate('open {{ never closes', scope)).toBe('open {{ never closes')
  })

  it('degrades broken expressions to a dash instead of throwing', () => {
    expect(interpolate('a {{ ( }} b', scope)).toBe('a — b')
    expect(interpolate('{{ ( }}', scope)).toBeUndefined()
  })

  it('clips huge results', () => {
    const big = 'x'.repeat(50_000)
    expect(String(interpolate('{{ big }}!', { big })).length).toBeLessThanOrEqual(10_000)
    expect(String(interpolate('{{ big }}', { big })).length).toBeLessThanOrEqual(10_000)
  })
})

describe('resolveBool / resolveNumber', () => {
  const scope = { n: 3, empty: '', off: false, tags: [] }

  it('resolves booleans, expressions and text', () => {
    expect(resolveBool(true, scope)).toBe(true)
    expect(resolveBool(false, scope, true)).toBe(false)
    expect(resolveBool(undefined, scope, true)).toBe(true)
    expect(resolveBool('{{ n > 2 }}', scope)).toBe(true)
    expect(resolveBool('{{ n > 5 }}', scope)).toBe(false)
    expect(resolveBool('{{ tags }}', scope)).toBe(false)
    expect(resolveBool('{{ missing }}', scope, true)).toBe(false)
    expect(resolveBool('false', scope)).toBe(false)
    expect(resolveBool('0', scope)).toBe(false)
    expect(resolveBool('yes', scope)).toBe(true)
    expect(resolveBool(1, scope)).toBe(true)
    expect(resolveBool(0, scope)).toBe(false)
  })

  it('resolves numbers with a fallback', () => {
    expect(resolveNumber(5, scope)).toBe(5)
    expect(resolveNumber('{{ n * 2 }}', scope)).toBe(6)
    expect(resolveNumber('7.5', scope)).toBe(7.5)
    expect(resolveNumber('abc', scope, 9)).toBe(9)
    expect(resolveNumber('{{ 1 / 0 }}', scope, 1)).toBe(1)
    expect(resolveNumber(undefined, scope, 4)).toBe(4)
    expect(resolveNumber('{{ empty }}', scope, 2)).toBe(2)
  })
})

describe('checkTemplate', () => {
  it('lists referenced variables and ignores functions and constants', () => {
    const out = checkTemplate('{{ fixed(load / cap * 100, 1) }}% of {{ PI * radius }} {{ load }}')
    expect(out.errors).toEqual([])
    expect(out.identifiers.sort()).toEqual(['cap', 'load', 'radius'])
  })

  it('reports syntax problems', () => {
    expect(checkTemplate('{{ 1 + }}').errors[0]).toMatch(/1 \+/)
    expect(checkTemplate('{{ nope(1) }}').errors[0]).toMatch(/unknown function/)
    expect(checkTemplate('{{ a b }}').errors).toHaveLength(1)
    expect(checkTemplate('x {{ open').errors[0]).toMatch(/unterminated/)
    expect(checkTemplate('{{ "unterminated }}').errors).toHaveLength(1)
    expect(checkTemplate('plain').errors).toEqual([])
    expect(checkTemplate(42).identifiers).toEqual([])
  })
})

describe('limits and hostile input', () => {
  it('rejects long, deep and complex expressions without throwing', () => {
    expect(compile('1+'.repeat(300) + '1').ok).toBe(false)
    expect(compile('('.repeat(40) + '1' + ')'.repeat(40)).ok).toBe(false)
    const wide = Array.from({ length: 150 }, () => '1').join('+')
    expect(wide.length).toBeLessThan(400)
    expect(compile(wide).ok).toBe(false) // > 200 AST nodes
    expect(ev('1+'.repeat(300) + '1')).toBeUndefined()
    expect(compile(undefined).ok).toBe(false)
    expect(compile('   ').ok).toBe(false)
  })

  it('survives garbage (seeded fuzz)', () => {
    let seed = 12345
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    const atoms = [
      '1',
      '2.5',
      'x',
      'y',
      '"s"',
      "'t'",
      '+',
      '-',
      '*',
      '/',
      '%',
      '**',
      '(',
      ')',
      ',',
      '?',
      ':',
      '&&',
      '||',
      '??',
      '!',
      '==',
      '<',
      'abs',
      'min',
      'if',
      '{{',
      '}}',
      '\\',
      '$',
      '.',
      ' ',
    ]
    for (let i = 0; i < 2000; i += 1) {
      const length = 1 + Math.floor(rand() * 14)
      let source = ''
      for (let j = 0; j < length; j += 1) source += atoms[Math.floor(rand() * atoms.length)]
      expect(() => {
        evaluate(source, { x: 1, y: 'a' })
        interpolate(`{{ ${source} }} tail`, { x: 1 })
        checkTemplate(`{{ ${source} }}`)
      }).not.toThrow()
    }
  })

  it('caches compiled expressions', () => {
    expect(compile('1 + 1')).toBe(compile('1 + 1'))
  })
})

describe('string results are clipped', () => {
  // Every string a function or `+` produces is cut to the existing 10,000-character limit, so a
  // chain of calls cannot grow an intermediate result without bound (an amplifying `replace`
  // used to build a 0.4 GB string out of a 2,000 character variable). Over-long results are
  // truncated, like every other over-long result, not dropped.
  const LIMIT = 10_000
  const MB = 1024 * 1024

  it('keeps an amplifying replace chain fast, within the limit and without a memory spike', () => {
    const x = 'a'.repeat(2000)
    const template = `{{ replace(replace(x,'a',x),'a','${'b'.repeat(100)}') }}`
    expect(template.length).toBeLessThan(400)
    expect(checkTemplate(template).errors).toEqual([])
    const before = process.memoryUsage().heapUsed
    const started = performance.now()
    const out = interpolate(template, { x })
    const elapsed = performance.now() - started
    const grown = process.memoryUsage().heapUsed - before
    expect(typeof out).toBe('string')
    expect(out.length).toBeLessThanOrEqual(LIMIT)
    expect(out).toBe('b'.repeat(LIMIT))
    expect(elapsed).toBeLessThan(100)
    expect(grown).toBeLessThan(50 * MB)
  })

  it('clips the intermediate result of replace, not just the final one', () => {
    const x = 'a'.repeat(2000)
    expect(ev("len(replace(x, 'a', x))", { x })).toBe(LIMIT)
    expect(ev("len(replace(replace(x, 'a', x), 'a', 'bb'))", { x })).toBe(LIMIT)
  })

  it('truncates an over-long replace result to the limit instead of dropping it', () => {
    const s = 'a-'.repeat(3000)
    const full = s.split('-').join('+++++')
    expect(full.length).toBeGreaterThan(LIMIT)
    expect(FUNCTIONS.replace(s, '-', '+++++')).toBe(full.slice(0, LIMIT))
    expect(ev("replace(s, '-', '+++++')", { s })).toBe(full.slice(0, LIMIT))
    expect(ev("replace(s, '-', '+++++')", { s })).not.toBeUndefined()
  })

  it('keeps replace identical to split/join below the limit', () => {
    expect(FUNCTIONS.replace('a-b-c', '-', '+')).toBe('a+b+c')
    expect(FUNCTIONS.replace('aaa', 'aa', 'X')).toBe('Xa')
    expect(FUNCTIONS.replace('abc', 'c', '')).toBe('ab')
    expect(FUNCTIONS.replace('abc', 'x', 'y')).toBe('abc')
    expect(FUNCTIONS.replace('abc', '', 'y')).toBe('abc')
    expect(FUNCTIONS.replace('Abc', 'a', 'y')).toBe('Abc')
    expect(FUNCTIONS.replace(12345, 3, 'x')).toBe('12x45')
    expect(FUNCTIONS.replace(null, 'a', 'b')).toBe('')
    expect(FUNCTIONS.replace('abc', null, 'x')).toBe('abc')
    let seed = 7
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    const pick = (alphabet, max) =>
      Array.from(
        { length: Math.floor(rand() * max) },
        () => alphabet[Math.floor(rand() * alphabet.length)],
      ).join('')
    for (let i = 0; i < 2000; i += 1) {
      const s = pick('ab- ', 30)
      const from = pick('ab-', 3)
      const to = pick('ab-xyz ', 6)
      const expected = from === '' ? s : s.split(from).join(to)
      expect(FUNCTIONS.replace(s, from, to), JSON.stringify({ s, from, to })).toBe(expected)
    }
  })

  it.each(['upper', 'lower', 'trim', 'str'])('%s() clips an over-long result', (name) => {
    const big = 'x'.repeat(50_000)
    expect(ev(`len(${name}(big))`, { big })).toBe(LIMIT)
  })

  it('clips a join and a case change that grow the text', () => {
    expect(ev('len(join(xs, sep))', { xs: ['a', 'b', 'c'], sep: 'x'.repeat(6000) })).toBe(LIMIT)
    expect(ev('len(upper(s))', { s: 'ß'.repeat(6000) })).toBe(LIMIT) // 'ß' upper-cases to 'SS'
  })

  it('clips each `+` concatenation', () => {
    const scope = { a: 'x'.repeat(8000), b: 'y'.repeat(8000) }
    expect(ev('len(a + b)', scope)).toBe(LIMIT)
    expect(ev('len(((a + a) + (a + a)) + ((a + a) + (a + a)))', scope)).toBe(LIMIT)
    expect(ev('a + b', scope)).toBe(`${scope.a}${scope.b}`.slice(0, LIMIT))
  })

  it('leaves short results, numbers and non-string `+` alone', () => {
    expect(ev("'ab' + 'cd'")).toBe('abcd')
    expect(ev("'n=' + 3")).toBe('n=3')
    expect(ev('1 + 2')).toBe(3)
    expect(ev("upper('abc') + lower('DEF')")).toBe('ABCdef')
    expect(ev("join(xs, '-')", { xs: ['1', '2'] })).toBe('1-2')
    expect(ev('len(a)', { a: 'x'.repeat(LIMIT) })).toBe(LIMIT)
  })
})
