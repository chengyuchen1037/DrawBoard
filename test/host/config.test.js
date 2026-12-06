import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, resolveConfig } from '../../src/host/config.js'

describe('resolveConfig', () => {
  it('returns the documented defaults for missing or garbage input', () => {
    for (const input of [undefined, null, 0, 'x', [], {}]) {
      expect(resolveConfig(input)).toEqual(DEFAULT_CONFIG)
    }
  })

  it('accepts booleans and the strings "true"/"false"', () => {
    expect(resolveConfig({ skill: false, allowHtml: 'false' })).toMatchObject({
      skill: false,
      allowHtml: false,
    })
    expect(resolveConfig({ skill: 'true', allowHtml: true })).toMatchObject({
      skill: true,
      allowHtml: true,
    })
  })

  it('ignores invalid booleans instead of flipping the default', () => {
    expect(resolveConfig({ skill: 'nope', allowHtml: 3 })).toMatchObject({
      skill: true,
      allowHtml: false,
    })
  })

  describe('allowHtml fails closed', () => {
    it('is off in the documented defaults', () => {
      expect(DEFAULT_CONFIG.allowHtml).toBe(false)
      expect(resolveConfig(undefined).allowHtml).toBe(false)
      expect(resolveConfig(null).allowHtml).toBe(false)
      expect(resolveConfig({}).allowHtml).toBe(false)
      expect(resolveConfig({ skill: false }).allowHtml).toBe(false)
    })

    it('turns on only for the boolean true or the string "true"', () => {
      expect(resolveConfig({ allowHtml: true }).allowHtml).toBe(true)
      expect(resolveConfig({ allowHtml: 'true' }).allowHtml).toBe(true)
    })

    it('stays off for an explicit false, "false" or an undefined value', () => {
      expect(resolveConfig({ allowHtml: false }).allowHtml).toBe(false)
      expect(resolveConfig({ allowHtml: 'false' }).allowHtml).toBe(false)
      expect(resolveConfig({ allowHtml: undefined }).allowHtml).toBe(false)
    })

    // each value is wrapped in its own row: a bare `[]` would be spread as "no arguments"
    it.each(
      ['off', 'no', '0', 'on', 'yes', '1', 'True', 'TRUE', ' true ', '', 0, 1, null, [], {}].map(
        (value) => [value],
      ),
    )(
      'falls back to off for the unrecognised value %j (a YAML typo cannot enable html)',
      (value) => {
        expect(resolveConfig({ allowHtml: value }).allowHtml).toBe(false)
      },
    )

    it('keeps the other settings independent of allowHtml', () => {
      expect(resolveConfig({ allowHtml: 'off', skill: false, maxBlocks: 50 })).toEqual({
        ...DEFAULT_CONFIG,
        skill: false,
        allowHtml: false,
        maxBlocks: 50,
      })
    })

    it('is off when reading the value throws', () => {
      const hostile = {
        get allowHtml() {
          throw new Error('boom')
        },
      }
      expect(resolveConfig(hostile).allowHtml).toBe(false)
    })
  })

  describe('subagents', () => {
    it('is on in the documented defaults, so upstream behaviour is unchanged', () => {
      expect(DEFAULT_CONFIG.subagents).toBe(true)
      for (const input of [undefined, null, {}, { skill: false }, { allowHtml: true }]) {
        expect(resolveConfig(input).subagents).toBe(true)
      }
    })

    it.each([
      [true, true],
      [false, false],
      ['true', true],
      ['false', false],
    ])('reads %j as %j', (value, expected) => {
      expect(resolveConfig({ subagents: value }).subagents).toBe(expected)
    })

    // each value gets its own row: a bare `[]` would be spread as "no arguments"
    it.each(
      ['off', 'no', '0', 'False', 'TRUE', ' false ', '', 0, 1, 2, null, undefined, [], {}].map(
        (value) => [value],
      ),
    )('falls back to the default (on) for the unrecognised value %j', (value) => {
      expect(resolveConfig({ subagents: value }).subagents).toBe(true)
    })

    it('is independent of the other settings', () => {
      expect(
        resolveConfig({ subagents: false, skill: false, allowHtml: true, maxBlocks: 50 }),
      ).toEqual({
        ...DEFAULT_CONFIG,
        subagents: false,
        skill: false,
        allowHtml: true,
        maxBlocks: 50,
      })
      expect(resolveConfig({ subagents: 'off', skill: 'nope' })).toMatchObject({
        subagents: true,
        skill: true,
      })
    })

    it('is on when reading the value throws', () => {
      const hostile = {
        get subagents() {
          throw new Error('boom')
        },
      }
      expect(resolveConfig(hostile).subagents).toBe(true)
    })
  })

  it('clamps numeric limits and tolerates numeric strings', () => {
    expect(resolveConfig({ maxSpecBytes: 1, maxBlocks: 999_999 })).toMatchObject({
      maxSpecBytes: 4_096,
      maxBlocks: 2_000,
    })
    expect(resolveConfig({ maxSpecBytes: '65536', maxBlocks: 120.9 })).toMatchObject({
      maxSpecBytes: 65_536,
      maxBlocks: 120,
    })
    expect(resolveConfig({ maxSpecBytes: Number.NaN, maxBlocks: 'abc' })).toMatchObject({
      maxSpecBytes: DEFAULT_CONFIG.maxSpecBytes,
      maxBlocks: DEFAULT_CONFIG.maxBlocks,
    })
  })

  it('never throws for hostile objects', () => {
    const hostile = {
      get skill() {
        throw new Error('boom')
      },
    }
    expect(resolveConfig(hostile)).toEqual(DEFAULT_CONFIG)
    expect(resolveConfig(Object.create(null))).toEqual(DEFAULT_CONFIG)
  })
})
