// Entry of the preview bundle (see scripts/preview.mjs). It renders a board with the REAL renderer
// (<Board/> + the production stylesheet) into a static page, so screenshots show exactly what the
// Harness shows — only the host theme tokens (--dsw-alias-*) are approximated by the harness page.
import { createRoot } from 'react-dom/client'
import { Board } from '../src/client/board/board-root.jsx'
import { DICTIONARIES } from '../src/client/chat/dictionaries.js'
import { installStyles } from '../src/client/styles/index.js'
import { normalizeBoard } from '../src/shared/normalize.js'

const config = window.__PREVIEW__ ?? {}
const dictionary = DICTIONARIES[config.locale === 'zh' ? 'zh' : 'en']
const t = (key, params = {}) =>
  String(dictionary[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''))

installStyles()

const host = {
  t,
  canSend: true,
  allowHtml: true,
  sendPrompt: async () => ({ ok: true }),
  draftPrompt() {},
}

const mount = document.getElementById('root')
const { board, issues } = normalizeBoard(config.board, { allowHtml: host.allowHtml })

if (board) {
  createRoot(mount).render(<Board board={board} host={host} variant={config.variant ?? 'pinned'} />)
} else {
  mount.textContent = `Invalid board: ${issues.map((i) => `${i.path}: ${i.message}`).join('; ')}`
  mount.setAttribute('data-preview-error', 'true')
}
