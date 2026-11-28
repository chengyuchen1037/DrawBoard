// Host half of DrawBoard. Plain ESM with no imports from @deepseek-ai/* — the loader resolves
// nothing for us, so everything the plugin needs is either in this package or on `ctx`.
import { resolveConfig } from './config.js'
import { createDrawBoardTool, TOOL_NAME } from './tool.js'
import { registerSkill } from './skill.js'
import { registerConfigRoute } from './routes.js'

/** Loader identity. */
export const name = 'drawboard'

/** Hard requirement: the tool registry. (The skill registry is optional and handled with ctx.inject.) */
export const inject = ['tools']

function makeLogger(ctx) {
  const resolve = () => {
    try {
      return typeof ctx.logger === 'function' ? ctx.logger('drawboard') : ctx.logger
    } catch {
      return undefined
    }
  }
  return (level, message) => {
    try {
      const logger = resolve()
      if (typeof logger?.[level] === 'function') logger[level](`drawboard: ${message}`)
    } catch {
      /* logging must never break activation */
    }
  }
}

/**
 * Register the `draw_board` tool (and, unless disabled, the `drawboard` skill).
 * @param {any} ctx
 * @param {unknown} rawConfig  the `config:` block of the patch row
 */
export function apply(ctx, rawConfig) {
  const config = resolveConfig(rawConfig)
  const log = makeLogger(ctx)

  ctx.tools.register(createDrawBoardTool(config))
  log('info', `registered ${TOOL_NAME} (allowHtml=${config.allowHtml})`)

  if (config.skill) registerSkill(ctx, log)
  registerConfigRoute(ctx, config, log)
}
