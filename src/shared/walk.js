// Tree walkers over a NORMALIZED board (see types.js).
//
// Pure, dependency-free and tolerant: they never mutate the board (it may be deep-frozen),
// never throw on malformed input (anything that is not the expected shape is skipped) and
// guard against cyclic structures. `normalize.js` uses `walkBlocks` to assign `_path`, so
// `info.path` always equals `block._path` for a normalized board.

/** Hard stop for pathological (cyclic / absurdly deep) structures. */
const MAX_WALK_DEPTH = 64

/**
 * @typedef {import('./types.js').Board} Board
 * @typedef {import('./types.js').Tab} Tab
 * @typedef {import('./types.js').Block} Block
 * @typedef {import('./types.js').Detail} Detail
 * @typedef {import('./types.js').Tone} Tone
 */

/**
 * @typedef {object} WalkInfo
 * @property {Tab} tab        the tab that owns the block
 * @property {Block|null} parent  the owning block (container, or the block whose item/detail holds it)
 * @property {string} path    location, e.g. `tabs[0].blocks[2].children[1]` (equals `block._path`)
 * @property {number} depth   0 for a tab's top-level blocks, +1 per nesting level
 */

/**
 * @typedef {object} Selectable
 * @property {string} id
 * @property {string} tabId
 * @property {'card'|'list'|'table'|'chips'|'steps'|'node'} kind
 * @property {string} title   the item's title / label / text (first cell for table rows)
 * @property {Detail} detail
 * @property {Tone} [tone]
 * @property {boolean} [mono]
 */

/**
 * @typedef {object} BlockItem
 * @property {'list'|'table'|'chips'|'steps'|'node'} kind
 * @property {any} item      the list item / table row / chip / step / diagram node
 * @property {number} index
 * @property {string} path   location of the item, e.g. `tabs[0].blocks[1].items[3]`
 */

const isObject = (v) => v !== null && typeof v === 'object'

/** Where each item-carrying block keeps its items, and the kind it reports. */
const ITEM_FIELDS = {
  list: ['items', 'list'],
  table: ['rows', 'table'],
  chips: ['items', 'chips'],
  steps: ['items', 'steps'],
  diagram: ['nodes', 'node'],
}

/**
 * Items, rows or nodes of a block that can carry an `id` and/or a `detail`
 * (list items, table rows, chips items, steps items, diagram nodes). Other blocks give `[]`.
 * @param {Block} block
 * @param {string} [path]  location of the block (used to build item paths)
 * @returns {BlockItem[]}
 */
export function blockItems(block, path = '') {
  if (!isObject(block)) return []
  const spec = typeof block.type === 'string' ? ITEM_FIELDS[block.type] : undefined
  if (!spec) return []
  const list = block[spec[0]]
  if (!Array.isArray(list)) return []
  const out = []
  for (let i = 0; i < list.length; i++) {
    if (!isObject(list[i])) continue
    out.push({ kind: spec[1], item: list[i], index: i, path: `${path}.${spec[0]}[${i}]` })
  }
  return out
}

/**
 * Depth-first (pre-order) walk over every block of every tab, including blocks nested in
 * `card.children`, `stack`/`row`/`grid` children, `columns` and every `detail.blocks`
 * (of cards, list items, table rows, chips items, steps items and diagram nodes).
 * Returning `false` from `visit` skips that block's descendants.
 *
 * @param {Board} board  a normalized board (never mutated)
 * @param {(block: Block, info: WalkInfo) => void | false} visit
 * @returns {void}
 */
export function walkBlocks(board, visit) {
  if (!isObject(board) || typeof visit !== 'function') return
  const tabs = Array.isArray(board.tabs) ? board.tabs : []
  const ancestors = new Set()

  /** @param {Tab} tab */
  const walkList = (tab, list, path, parent, depth) => {
    if (!Array.isArray(list)) return
    for (let i = 0; i < list.length; i++) walkBlock(tab, list[i], `${path}[${i}]`, parent, depth)
  }

  const walkDetail = (tab, detail, path, owner, depth) => {
    if (isObject(detail)) walkList(tab, detail.blocks, `${path}.detail.blocks`, owner, depth)
  }

  const walkBlock = (tab, block, path, parent, depth) => {
    if (!isObject(block) || depth > MAX_WALK_DEPTH || ancestors.has(block)) return
    if (visit(block, { tab, parent, path, depth }) === false) return
    ancestors.add(block)
    try {
      walkList(tab, block.children, `${path}.children`, block, depth + 1)
      if (block.type === 'columns' && Array.isArray(block.columns)) {
        for (let c = 0; c < block.columns.length; c++) {
          walkList(tab, block.columns[c], `${path}.columns[${c}]`, block, depth + 1)
        }
      }
      walkDetail(tab, block.detail, path, block, depth + 1)
      for (const entry of blockItems(block, path)) {
        walkDetail(tab, entry.item.detail, entry.path, block, depth + 1)
      }
    } finally {
      ancestors.delete(block)
    }
  }

  for (let t = 0; t < tabs.length; t++) {
    const tab = tabs[t]
    if (isObject(tab)) walkList(tab, tab.blocks, `tabs[${t}].blocks`, null, 0)
  }
}

/** True when `detail` is a non-empty normalized detail object. */
function hasDetail(detail) {
  return (
    isObject(detail) &&
    ((typeof detail.title === 'string' && detail.title !== '') ||
      (typeof detail.meta === 'string' && detail.meta !== '') ||
      (typeof detail.text === 'string' && detail.text !== '') ||
      (Array.isArray(detail.blocks) && detail.blocks.length > 0))
  )
}

const asText = (v) => {
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  return ''
}

/**
 * Every item that carries a `detail` — card, list item, table row, chips item, steps item,
 * diagram node — keyed by its id (items without an id cannot be selected and are skipped;
 * the first occurrence of an id wins). Walks into detail blocks as well.
 *
 * @param {Board} board  a normalized board (never mutated)
 * @returns {Map<string, Selectable>}
 */
export function collectSelectables(board) {
  /** @type {Map<string, Selectable>} */
  const found = new Map()

  const add = (id, tabId, kind, title, detail, tone, mono) => {
    if (typeof id !== 'string' || id === '' || found.has(id) || !hasDetail(detail)) return
    /** @type {Selectable} */
    const entry = { id, tabId, kind, title, detail }
    if (typeof tone === 'string') entry.tone = /** @type {Tone} */ (tone)
    if (typeof mono === 'boolean') entry.mono = mono
    found.set(id, entry)
  }

  walkBlocks(board, (block, info) => {
    const tabId = typeof info.tab.id === 'string' ? info.tab.id : ''
    if (block.type === 'card') {
      add(block.id, tabId, 'card', asText(block.title), block.detail, block.tone, block.mono)
    }
    for (const { kind, item } of blockItems(block)) {
      switch (kind) {
        case 'list':
          add(item.id, tabId, kind, asText(item.text), item.detail, item.tone)
          break
        case 'table': {
          const first = Array.isArray(item.cells) ? item.cells[0] : undefined
          const col = Array.isArray(block.columns) ? block.columns[0] : undefined
          add(
            item.id,
            tabId,
            kind,
            asText(first),
            item.detail,
            item.tone,
            isObject(col) && col.mono === true ? true : undefined,
          )
          break
        }
        case 'chips':
          add(item.id, tabId, kind, asText(item.label), item.detail, item.tone)
          break
        case 'steps':
          add(item.id, tabId, kind, asText(item.title), item.detail)
          break
        case 'node':
          add(item.id, tabId, kind, asText(item.label), item.detail, item.tone)
          break
        default:
          break
      }
    }
  })
  return found
}
