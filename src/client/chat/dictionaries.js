// The complete dictionaries registered under the `drawboard` locale namespace: the chat chrome
// (./locale.js) plus the strings of the board renderer (strings-core, strings-extras, strings-html).
// Later spreads win, so owners can override shared keys deliberately.
import { EN as CHAT_EN, ZH as CHAT_ZH } from './locale.js'
import { EN as CORE_EN, ZH as CORE_ZH } from '../board/strings-core.js'
import { EN as EXTRAS_EN, ZH as EXTRAS_ZH } from '../board/strings-extras.js'
import { EN as HTML_EN, ZH as HTML_ZH } from '../board/strings-html.js'

export const DICTIONARIES = {
  en: { ...CORE_EN, ...EXTRAS_EN, ...HTML_EN, ...CHAT_EN },
  zh: { ...CORE_ZH, ...EXTRAS_ZH, ...HTML_ZH, ...CHAT_ZH },
}
