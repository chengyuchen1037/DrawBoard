// Client module entry for `dsh-drawboard`. Built by scripts/build.mjs into dist/client.js in the
// module-loader format (`window.__ModuleLoader__.load({ id, factory(require) {…} })`).
//
// Everything registered here is owned by `ctx`: styles, dictionaries, the tool row, the turn-tail
// entry and the conversation event definition all go away when the plugin is unloaded.
import { installStyles } from './styles/index.js'
import { NS } from './chat/locale.js'
import { DICTIONARIES } from './chat/dictionaries.js'
import { registerChat } from './chat/register.js'

/** Required Client services (activation waits for all of them). */
export const inject = ['slots', 'locale', 'uiConversation']

/** @param {any} ctx */
export function apply(ctx) {
  ctx.effect(() => installStyles(), 'drawboard: styles')
  ctx.effect(() => ctx.locale.register(NS, DICTIONARIES), 'drawboard: dictionaries')
  registerChat(ctx)
}
