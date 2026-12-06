// Registrations into the DSH web client. Everything is owned by `ctx`, so unloading the plugin
// (or HMR) removes every slot entry, definition and dictionary again.
import { createDefinition, TOOL_NAME } from './events.js'
import { NS } from './locale.js'
import { createToolView } from './row.jsx'
import { createTurnTail } from './tail.jsx'
import { loadHostConfig } from './config.js'

/**
 * @param {any} ctx  Client plugin context with `slots`, `uiConversation` injected
 */
export function registerChat(ctx) {
  // 1) The tool row: streaming skeleton → live board → folded row.
  ctx.slots.inject('tool.call.toolview', () =>
    ctx.slots.register(
      { name: 'tool.call.toolview', key: TOOL_NAME, locale: NS },
      createToolView(ctx),
    ),
  )

  // 2) The pinned copy under the answer, fed by a turn-scoped definition that only reads
  //    existing session events.
  ctx.uiConversation.events.register(createDefinition())
  ctx.slots.inject('conversation.chat.turnTail', () =>
    ctx.slots.register(
      { name: 'conversation.chat.turnTail', id: 'drawboard', order: -10, locale: NS },
      createTurnTail(ctx),
    ),
  )

  // 3) Operator settings the renderer honours at display time.
  loadHostConfig()
}
