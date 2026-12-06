import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply, inject, name } from '../../index.js'
import { CONFIG_ROUTE } from '../../src/host/routes.js'
import { loadSkill, parseSkillFile, SKILL_DESCRIPTION } from '../../src/host/skill.js'

/** A fake plugin context that records what the plugin registers, honouring ctx.inject() callbacks. */
function fakeContext({ skills = true, webServer = true } = {}) {
  const registered = { tools: [], skills: [], routes: [], effects: [] }
  const make = () => {
    const ctx = {
      logger: () => ({ info: vi.fn(), warn: vi.fn() }),
      tools: { register: (def) => (registered.tools.push(def), () => {}) },
      effect(fn, label) {
        registered.effects.push(label)
        return fn()
      },
      inject(deps, callback) {
        const scope = make()
        if (deps.includes('skills')) {
          if (!skills) return () => {}
          scope.skills = { register: (skill) => (registered.skills.push(skill), () => {}) }
        }
        if (deps.includes('webServer')) {
          if (!webServer) return () => {}
          scope.webServer = { register: (route) => (registered.routes.push(route), () => {}) }
        }
        callback(scope)
        return () => {}
      },
    }
    return ctx
  }
  return { ctx: make(), registered }
}

const tmpDirs = []
afterEach(() => {
  for (const dir of tmpDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('plugin identity', () => {
  it('exports the loader contract', () => {
    expect(name).toBe('drawboard')
    expect(inject).toEqual(['tools'])
    expect(typeof apply).toBe('function')
  })
})

describe('apply', () => {
  it('registers the draw_board tool and the config route', () => {
    const { ctx, registered } = fakeContext()
    apply(ctx, {})
    expect(registered.tools.map((t) => t.name)).toEqual(['draw_board'])
    expect(registered.routes.map((r) => r.path)).toEqual([CONFIG_ROUTE])
  })

  it('serves the operator settings read-only', () => {
    const { ctx, registered } = fakeContext()
    apply(ctx, { allowHtml: false })
    const [route] = registered.routes
    const res = { writeHead: vi.fn(), end: vi.fn() }
    route.handler({ method: 'GET' }, res)
    expect(res.writeHead.mock.calls[0][0]).toBe(200)
    expect(JSON.parse(res.end.mock.calls[0][0])).toEqual({ v: 1, allowHtml: false })

    const denied = { writeHead: vi.fn(), end: vi.fn() }
    route.handler({ method: 'POST' }, denied)
    expect(denied.writeHead.mock.calls[0][0]).toBe(405)
  })

  it('ships with html blocks off: no config block means the tool rejects them and the route says so', async () => {
    const htmlBoard = { blocks: [{ type: 'html', html: '<i>x</i>' }] }
    for (const rawConfig of [undefined, null, {}, { allowHtml: 'off' }]) {
      const { ctx, registered } = fakeContext()
      apply(ctx, rawConfig)
      await expect(registered.tools[0].execute(htmlBoard, {})).rejects.toThrow(
        /html blocks are disabled/,
      )
      const res = { writeHead: vi.fn(), end: vi.fn() }
      registered.routes[0].handler({ method: 'GET' }, res)
      expect(JSON.parse(res.end.mock.calls[0][0])).toEqual({ v: 1, allowHtml: false })
    }
  })

  it('turns html blocks on only when the operator sets allowHtml: true', async () => {
    const { ctx, registered } = fakeContext()
    apply(ctx, { allowHtml: true })
    await expect(
      registered.tools[0].execute({ blocks: [{ type: 'html', html: '<i>x</i>' }] }, {}),
    ).resolves.toMatchObject({ ok: true })
    const res = { writeHead: vi.fn(), end: vi.fn() }
    registered.routes[0].handler({ method: 'GET' }, res)
    expect(JSON.parse(res.end.mock.calls[0][0])).toEqual({ v: 1, allowHtml: true })
  })

  it('tolerates a missing web server and a missing skill registry', () => {
    const { ctx, registered } = fakeContext({ skills: false, webServer: false })
    expect(() => apply(ctx, {})).not.toThrow()
    expect(registered.tools).toHaveLength(1)
    expect(registered.routes).toHaveLength(0)
    expect(registered.skills).toHaveLength(0)
  })

  it('does not register the skill when configured off', () => {
    const { ctx, registered } = fakeContext()
    apply(ctx, { skill: false })
    expect(registered.skills).toHaveLength(0)
  })

  it('passes config through to the tool', async () => {
    const { ctx, registered } = fakeContext()
    apply(ctx, { allowHtml: false })
    await expect(
      registered.tools[0].execute({ blocks: [{ type: 'html', html: '<i>x</i>' }] }, {}),
    ).rejects.toThrow(/html/i)
  })

  it('survives a logger that throws', () => {
    const { ctx } = fakeContext()
    ctx.logger = () => {
      throw new Error('no logger')
    }
    expect(() => apply(ctx, {})).not.toThrow()
  })
})

describe('skill loading', () => {
  it('parses frontmatter in single-line, quoted and folded forms', () => {
    expect(
      parseSkillFile('---\nname: drawboard\ndescription: Short one.\n---\n\nBody').description,
    ).toBe('Short one.')
    expect(parseSkillFile('---\ndescription: "Quoted: yes"\n---\nBody').description).toBe(
      'Quoted: yes',
    )
    const folded = parseSkillFile(
      '---\ndescription: >-\n  First line\n  second line\nname: x\n---\nBody',
    )
    expect(folded.description).toBe('First line second line')
    expect(folded.content).toBe('Body')
  })

  it('falls back to the built-in description without frontmatter', () => {
    const parsed = parseSkillFile('Just a body')
    expect(parsed.description).toBe(SKILL_DESCRIPTION)
    expect(parsed.content).toBe('Just a body')
    expect(SKILL_DESCRIPTION.length).toBeLessThanOrEqual(500)
  })

  it('returns null for a missing or empty file and registers when present', () => {
    expect(loadSkill(pathToFileURL(join(tmpdir(), 'definitely-missing-skill.md')))).toBeNull()
    const dir = mkdtempSync(join(tmpdir(), 'drawboard-skill-'))
    tmpDirs.push(dir)
    const file = join(dir, 'SKILL.md')
    writeFileSync(file, '---\nname: drawboard\ndescription: Test skill.\n---\n# Body\n')
    expect(loadSkill(pathToFileURL(file))).toEqual({
      name: 'drawboard',
      description: 'Test skill.',
      content: '# Body',
    })
    writeFileSync(file, '---\nname: drawboard\ndescription: x\n---\n')
    expect(loadSkill(pathToFileURL(file))).toBeNull()
  })
})
