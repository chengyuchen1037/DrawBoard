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
      allowHtml: true,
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
