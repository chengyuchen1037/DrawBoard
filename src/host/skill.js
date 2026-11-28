// The `drawboard` skill: the full board reference, loaded on demand through the `skill`
// tool (and by the user as `/drawboard`). Keeping it out of the tool description keeps
// every model request small; the model pulls the details only when it needs them.
import { readFileSync } from 'node:fs'
import { forEachSubagent } from './agents.js'

export const SKILL_NAME = 'drawboard'

/** Catalog line shown to the model (the `skill` catalog keeps ≤ 500 characters). */
export const SKILL_DESCRIPTION =
  'Build interactive boards with the draw_board tool: tabbed layouts, clickable architecture cards with detail panels, animated diagrams, dashboards, calculators with live formulas, forms and action buttons that message the agent. Load it before building anything beyond a simple board for the full block reference, recipes and common mistakes.'

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/

/**
 * Split a SKILL.md into its (best-effort) description and body. Only the `description`
 * key is read, and only in its single-line or folded/literal block forms; anything the
 * mini-parser doesn't understand falls back to {@link SKILL_DESCRIPTION}.
 * @param {string} raw
 * @returns {{ description: string, content: string }}
 */
export function parseSkillFile(raw) {
  const match = FRONTMATTER.exec(raw)
  if (!match) return { description: SKILL_DESCRIPTION, content: raw.trim() }
  const lines = match[1].split(/\r?\n/)
  let description = ''
  for (let i = 0; i < lines.length; i += 1) {
    const found = /^description:\s*(.*)$/.exec(lines[i])
    if (!found) continue
    const first = found[1].trim()
    if (/^[>|][+-]?$/.test(first)) {
      const folded = []
      for (let j = i + 1; j < lines.length && /^\s+\S|^\s*$/.test(lines[j]); j += 1) {
        folded.push(lines[j].trim())
      }
      description = folded.join(' ').replace(/\s+/g, ' ').trim()
    } else {
      description = first.replace(/^(['"])([\s\S]*)\1$/, '$2').trim()
    }
    break
  }
  return {
    description: description || SKILL_DESCRIPTION,
    content: raw.slice(match[0].length).trim(),
  }
}

/**
 * Load the packaged skill. Returns null when the file is missing so a broken checkout
 * never prevents the tool itself from registering.
 * @param {URL} [url]
 * @returns {{ name: string, description: string, content: string } | null}
 */
export function loadSkill(url = new URL('../../skill/SKILL.md', import.meta.url)) {
  let raw
  try {
    raw = readFileSync(url, 'utf8')
  } catch {
    return null
  }
  const { description, content } = parseSkillFile(raw)
  if (!content) return null
  return { name: SKILL_NAME, description: description.slice(0, 500), content }
}

/**
 * Register the skill with the registry once it is available (the registry may mount later than
 * this plugin). The registration is owned by the injected scope, so unloading the plugin removes it.
 * @param {any} ctx   plugin context
 * @param {(level: 'warn'|'info', message: string) => void} log
 * @returns {boolean} whether the skill is going to be registered (false when SKILL.md is missing)
 */
export function registerSkill(ctx, log) {
  const skill = loadSkill()
  if (!skill) {
    log('warn', 'skill/SKILL.md is missing or empty; the `drawboard` skill is not registered')
    return false
  }
  ctx.inject(['skills'], (scope) => {
    scope.skills.register({
      name: skill.name,
      description: skill.description,
      content: skill.content,
      source: 'plugin',
      invocation: { modelInvocable: true, userInvocable: true },
    })
  })
  return true
}

/** What a subagent's catalog holds in place of the skill: hidden, with a body the registry accepts. */
const HIDDEN_SKILL = Object.freeze({
  name: SKILL_NAME,
  description: 'Not available to subagents (the drawboard option `subagents` is false).',
  content: 'The drawboard skill is not available to subagents.',
  source: 'plugin',
  invocation: Object.freeze({ modelInvocable: false, userInvocable: false }),
})

/**
 * Hide the `drawboard` skill from subagents. The skill registry is layered: a registration made on
 * an agent's own context lands in that agent's layer, and a read gives the nearest layer's entry
 * outright to a duplicate name. So every subagent, present and future, gets a same-name entry in
 * its own layer that no model or user may invoke; the global registration, and with it what the
 * main agent sees, stays as it is. The entries are released when the agent is disposed and when
 * this plugin scope unloads (see `forEachSubagent`).
 *
 * The registry is read with `agent.ctx.get('skills')`, not `agent.ctx.skills`: an agent's context is
 * made under AgentLoop, which injects no `skills`, and a property read only finds services that
 * the context or one of its ancestors injected, so it throws "cannot get property \"skills\" without
 * inject" (the default host mounts the skill registry in a row of its own, a sibling). `get()`
 * needs no injection and returns the registry traced by the context it was called on, so the
 * registration is filed under that agent's scope. The plugin scope's own `scope.skills` must not
 * be used here: it would write the global layer, which hides nothing.
 * @param {any} ctx   plugin context
 * @param {(level: 'warn'|'info', message: string) => void} log
 */
export function hideSkillFromSubagents(ctx, log) {
  ctx.inject(['agents', 'skills'], (scope) => {
    forEachSubagent(
      scope,
      (agent) => {
        const skills = agent.ctx.get('skills')
        if (typeof skills?.register !== 'function') {
          throw new Error('the skill registry is not available to this agent')
        }
        return agent.ctx.effect(
          () => skills.register({ ...HIDDEN_SKILL }),
          'drawboard: hide the skill from this subagent',
        )
      },
      log,
      'could not hide the drawboard skill from a subagent',
    )
  })
}
