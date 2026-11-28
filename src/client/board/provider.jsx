// <BoardProvider>: the board runtime behind useBoard() (docs/ARCHITECTURE.md §4.1).
// Owns the variable store, selection per tab, the active tab, expression helpers, send/draft,
// motion/scheme detection and (optional) state persistence through `host.persist`.
// The `board` prop is never mutated (it may be frozen and shared between several providers).
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { CONTROL_TYPES, LIMITS, RESERVED_VARIABLES, VARIABLE_PATTERN } from '../../shared/limits.js'
import { formatValue, interpolate, resolveBool, resolveNumber } from '../../shared/expr.js'
import { collectSelectables, walkBlocks } from '../../shared/walk.js'
import { BoardContext, resolveTone } from './context.js'
import { EN } from './strings-core.js'

/**
 * Everything `useBoard()` returns.
 * @typedef {object} BoardRuntime
 * @property {any} board                 normalized board (never mutated)
 * @property {any[]} tabs                tabs with guaranteed id/blocks/links
 * @property {any | null} tab            the active tab
 * @property {string} tabId              active tab id
 * @property {number} tabIndex           active tab index
 * @property {(id: string) => void} setTab
 * @property {Record<string, any>} vars  current variable values
 * @property {(id: string, value: any) => void} setVar   value may be `(prev) => next`
 * @property {(patch: Record<string, any>) => void} setVars
 * @property {Record<string, any>} scope vars + { selected, tab, tabIndex }
 * @property {(v: any) => string} text   interpolate + formatValue (undefined → '')
 * @property {(v: any) => any} evalValue typed interpolation (alias: `value`)
 * @property {(v: any) => any} value     typed interpolation
 * @property {(v: any, fallback?: boolean) => boolean} bool
 * @property {(v: any, fallback?: number) => number} num
 * @property {(tone: any) => string} tone  canonical tone (aliases, `@accent`, unknown → neutral)
 * @property {string} selected           selected item id in the active tab ('' if none)
 * @property {(id: string) => boolean} isSelected
 * @property {(id: string) => void} toggleSelect
 * @property {(id: string | null) => void} select
 * @property {Map<string, any>} selectables  every detail-capable item, keyed by id
 * @property {(text: string) => Promise<{ ok: boolean, error?: string }>} send
 * @property {{ status: 'idle' | 'sending' | 'sent' | 'error', error?: string }} sendState
 * @property {(text: string) => void} draft
 * @property {boolean} canSend
 * @property {boolean} canDraft
 * @property {() => void} reset
 * @property {boolean} dirty             variables or selection differ from the initial state
 * @property {number} epoch              bumps on reset / new board content (use as a `key`)
 * @property {(key: string, params?: object) => string} t
 * @property {boolean} motion
 * @property {'light' | 'dark'} scheme
 * @property {boolean} allowHtml
 * @property {'live' | 'pinned' | 'inline'} variant
 * @property {{ current: HTMLElement | null }} rootRef  attach to the board root element
 */

/** How long `sendState` shows `sent` / `error` before returning to `idle`. */
export const SEND_RESET_MS = 2500
export const ERROR_RESET_MS = 6000

const IDLE = Object.freeze({ status: 'idle' })
const EMPTY_BOARD = Object.freeze({
  v: 1,
  accent: 'brand',
  detail: 'bottom',
  animate: true,
  state: Object.freeze({}),
  tabs: Object.freeze([]),
})

const CONTROLS = new Set(CONTROL_TYPES)
const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key)
const isObject = (value) => value !== null && typeof value === 'object'
const defer =
  typeof queueMicrotask === 'function' ? queueMicrotask : (fn) => Promise.resolve().then(fn)

// ---------------------------------------------------------------------------------------------
// Variables
// ---------------------------------------------------------------------------------------------

/** Is `name` a legal, non-reserved variable name? */
function isVarName(name) {
  return (
    typeof name === 'string' &&
    name !== '__proto__' &&
    VARIABLE_PATTERN.test(name) &&
    !RESERVED_VARIABLES.includes(name)
  )
}

/** Accept scalars and string arrays only; everything else (or non-finite numbers) → undefined. */
function cleanValue(value) {
  if (typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (Array.isArray(value)) {
    const out = []
    for (const item of value) {
      if (out.length >= LIMITS.stateArray) break
      if (typeof item === 'string') out.push(item)
      else if (typeof item === 'number' || typeof item === 'boolean') out.push(String(item))
    }
    return out
  }
  return undefined
}

function sameValue(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i])
    )
  }
  return a === b
}

function sameVars(a, b) {
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every((key) => hasOwn(b, key) && sameValue(a[key], b[key]))
}

function toNumber(value, fallback) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value)
    return Number.isFinite(n) ? n : fallback
  }
  return fallback
}

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value))
}

/** Initial value of one control: block value → board state → type default (SPEC §6). */
function controlInitial(block, state) {
  const id = block.id
  const authored = block.value !== undefined && block.value !== null ? block.value : undefined
  const pick = authored !== undefined ? authored : hasOwn(state, id) ? state[id] : undefined
  switch (block.type) {
    case 'slider': {
      const min = toNumber(block.min, 0)
      const max = toNumber(block.max, Math.max(min, 100))
      const value = toNumber(pick, min)
      return max >= min ? clamp(value, min, max) : value
    }
    case 'toggle': {
      if (typeof pick === 'boolean') return pick
      if (typeof pick === 'string') return /^(true|1|yes|on)$/i.test(pick.trim())
      if (typeof pick === 'number') return pick !== 0
      return false
    }
    case 'choice': {
      const options = Array.isArray(block.options) ? block.options : []
      const values = options
        .map((option) => (isObject(option) ? option.value : option))
        .filter((value) => value !== undefined && value !== null)
        .map(String)
      if (block.multiple) {
        const list = Array.isArray(pick)
          ? pick
          : typeof pick === 'string' && pick !== ''
            ? [pick]
            : []
        const picked = [...new Set(list.map(String))].filter(
          (value) => values.length === 0 || values.includes(value),
        )
        const max = toNumber(block.max, Infinity)
        return Number.isFinite(max) && max >= 0 ? picked.slice(0, max) : picked
      }
      if (pick !== undefined && pick !== null && !Array.isArray(pick)) return String(pick)
      return values.length > 0 ? values[0] : ''
    }
    case 'input': {
      if (block.kind === 'number') {
        const n = toNumber(pick, NaN)
        return Number.isFinite(n) ? n : ''
      }
      const text =
        pick === undefined || pick === null
          ? ''
          : String(Array.isArray(pick) ? pick.join(', ') : pick)
      const limit = toNumber(block.maxLength, LIMITS.inputMaxLength)
      return text.slice(0, limit > 0 ? limit : LIMITS.inputMaxLength)
    }
    case 'player': {
      const min = Math.trunc(toNumber(block.min, 0))
      const max = Math.trunc(toNumber(block.max, min))
      const value = Math.round(toNumber(pick, min))
      return max >= min ? clamp(value, min, max) : value
    }
    default:
      return undefined
  }
}

/**
 * The initial variable values of a board: `board.state`, overlaid with every control block's
 * own value / default (slider → value ?? min, toggle → value ?? false, choice → first option,
 * input → '', player → value ?? min). Precedence per SPEC §6: block value → state → default.
 * Pure: never mutates `board`.
 * @param {any} board  a normalized board
 * @returns {Record<string, any>}
 */
export function initialVars(board) {
  const state = isObject(board?.state) ? board.state : {}
  const vars = {}
  for (const key of Object.keys(state)) {
    if (!isVarName(key)) continue
    const value = cleanValue(state[key])
    if (value !== undefined) vars[key] = value
  }
  try {
    walkBlocks(board, (block) => {
      if (!isObject(block) || !CONTROLS.has(block.type) || !isVarName(block.id)) return
      const value = controlInitial(block, state)
      if (value !== undefined) vars[block.id] = value
    })
  } catch {
    // A partially wrong board keeps the variables found so far.
  }
  return vars
}

// ---------------------------------------------------------------------------------------------
// Tabs, selection and persisted state
// ---------------------------------------------------------------------------------------------

/** Tabs with guaranteed id / blocks / links (new objects: the board itself is untouched). */
function safeTabs(board) {
  const tabs = Array.isArray(board?.tabs) ? board.tabs : []
  const seen = new Set()
  const out = []
  tabs.forEach((tab, index) => {
    if (!isObject(tab)) return
    let id = typeof tab.id === 'string' && tab.id !== '' ? tab.id : `tab${index + 1}`
    if (seen.has(id)) id = `${id}~${index}`
    seen.add(id)
    out.push({
      ...tab,
      id,
      label: typeof tab.label === 'string' ? tab.label : '',
      hidden: tab.hidden === true,
      blocks: Array.isArray(tab.blocks) ? tab.blocks : [],
      links: Array.isArray(tab.links) ? tab.links : [],
    })
  })
  return out
}

function safeSelectables(board) {
  try {
    const map = collectSelectables(board)
    return map instanceof Map ? map : new Map()
  } catch {
    return new Map()
  }
}

let signatureSeq = 0
/** Content signature of a board: re-normalizing the same source must not reset the state. */
function signatureOf(board) {
  try {
    return JSON.stringify(board)
  } catch {
    signatureSeq += 1
    return `#${signatureSeq}`
  }
}

function selectionValid(selectables, id, tabId) {
  const item = selectables.get(id)
  return Boolean(item) && (item.tabId === undefined || item.tabId === tabId)
}

/** The state a board starts in (and returns to on reset). */
function buildPristine(board, tabs, selectables) {
  const selection = {}
  for (const tab of tabs) {
    const id = typeof tab.selected === 'string' ? tab.selected : ''
    selection[tab.id] = id !== '' && selectionValid(selectables, id, tab.id) ? id : ''
  }
  return { tabId: tabs[0]?.id ?? '', vars: initialVars(board), selection }
}

function compatible(initial, loaded) {
  if (Array.isArray(initial)) return Array.isArray(loaded)
  if (typeof initial === 'boolean') return typeof loaded === 'boolean'
  return (
    (typeof initial === 'number' || typeof initial === 'string') &&
    (typeof loaded === 'number' || typeof loaded === 'string')
  )
}

function loadPersisted(host) {
  try {
    const persist = host?.persist
    if (persist && typeof persist.load === 'function') {
      const saved = persist.load()
      return isObject(saved) ? saved : undefined
    }
  } catch {
    // persistence is an enhancement; a broken store never blocks rendering
  }
  return undefined
}

/** Merge a persisted snapshot over the pristine state, ignoring anything that no longer fits. */
function restore(pristine, saved, tabs, selectables) {
  if (!isObject(saved)) return pristine
  let { tabId, vars, selection } = pristine
  if (typeof saved.tabId === 'string' && tabs.some((tab) => tab.id === saved.tabId)) {
    tabId = saved.tabId
  }
  if (isObject(saved.vars)) {
    let next = null
    for (const key of Object.keys(saved.vars)) {
      if (!hasOwn(pristine.vars, key)) continue
      const value = cleanValue(saved.vars[key])
      if (value === undefined || !compatible(pristine.vars[key], value)) continue
      if (next === null) next = { ...vars }
      next[key] = value
    }
    if (next !== null) vars = next
  }
  if (isObject(saved.selected)) {
    let next = null
    for (const tab of tabs) {
      if (!hasOwn(saved.selected, tab.id)) continue
      const id = saved.selected[tab.id]
      if (typeof id !== 'string') continue
      if (id !== '' && !selectionValid(selectables, id, tab.id)) continue
      if (next === null) next = { ...selection }
      next[tab.id] = id
    }
    if (next !== null) selection = next
  }
  return tabId === pristine.tabId && vars === pristine.vars && selection === pristine.selection
    ? pristine
    : { tabId, vars, selection }
}

/** `{ tabId, vars, selected }`: only non-empty selections (plus explicitly cleared initial ones). */
function toSnapshot(state, pristine, tabs) {
  const selected = {}
  for (const tab of tabs) {
    const current = state.selection[tab.id] || ''
    const initial = pristine.selection[tab.id] || ''
    if (current !== '' || initial !== '') selected[tab.id] = current
  }
  return { tabId: state.tabId, vars: { ...state.vars }, selected }
}

// ---------------------------------------------------------------------------------------------
// Chrome strings
// ---------------------------------------------------------------------------------------------

function fill(template, params) {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, key) =>
    hasOwn(params, key) && params[key] !== undefined ? String(params[key]) : match,
  )
}

/**
 * Localize a chrome string through `hostT`; never throws. A missing host, a throwing host or a
 * host that echoes the key falls back to `params.defaultValue`, then the built-in English
 * string of strings-core.js, then the key itself.
 * @param {((key: string, params?: object) => string) | undefined} hostT
 * @param {string} key
 * @param {Record<string, any>} [params]
 * @returns {string}
 */
export function translate(hostT, key, params) {
  let out
  if (typeof hostT === 'function') {
    try {
      out = hostT(key, params)
    } catch {
      out = undefined
    }
  }
  if (typeof out === 'string' && out !== '' && out !== key) return out
  const fallback = typeof params?.defaultValue === 'string' ? params.defaultValue : EN[key]
  if (typeof fallback === 'string') return fill(fallback, params)
  return typeof out === 'string' && out !== '' ? out : String(key)
}

// ---------------------------------------------------------------------------------------------
// Reduced motion & colour scheme
// ---------------------------------------------------------------------------------------------

const motionQuery = () => {
  try {
    return typeof globalThis.matchMedia === 'function'
      ? globalThis.matchMedia('(prefers-reduced-motion: reduce)')
      : null
  } catch {
    return null
  }
}

function subscribeMotion(onChange) {
  const query = motionQuery()
  if (!query) return () => {}
  if (typeof query.addEventListener === 'function') {
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }
  if (typeof query.addListener === 'function') {
    query.addListener(onChange)
    return () => query.removeListener?.(onChange)
  }
  return () => {}
}

const reducedMotion = () => motionQuery()?.matches === true

/** Reactive `prefers-reduced-motion: reduce` (usable outside a provider, e.g. by the skeleton). */
export function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribeMotion, reducedMotion, () => false)
}

/** Parse `rgb()/rgba()/color(srgb …)` into `{ r, g, b, a }` (0–1 channels) or null. */
function parseColor(value) {
  if (typeof value !== 'string') return null
  const body = /^(?:rgba?|color)\(\s*(?:srgb\s+)?([^)]*)\)/i.exec(value.trim())
  if (!body) return null
  const isColorFn = /^color\(/i.test(value.trim())
  const parts = body[1].split(/[\s,/]+/).filter(Boolean)
  if (parts.length < 3) return null
  const channels = parts.slice(0, 3).map((part) => {
    const n = parseFloat(part)
    if (!Number.isFinite(n)) return NaN
    if (part.endsWith('%')) return n / 100
    return isColorFn ? n : n / 255
  })
  if (channels.some((c) => Number.isNaN(c))) return null
  const alpha = parts.length > 3 ? parseFloat(parts[3]) / (parts[3].endsWith('%') ? 100 : 1) : 1
  return { r: channels[0], g: channels[1], b: channels[2], a: Number.isFinite(alpha) ? alpha : 1 }
}

/**
 * Detect whether the board sits on a dark or light surface: the first non-transparent
 * background found from `el` upwards, then `color-scheme`, then `prefers-color-scheme`.
 * @param {Element | null} [el]
 * @returns {'light' | 'dark'}
 */
export function detectScheme(el) {
  try {
    const win = el?.ownerDocument?.defaultView ?? globalThis.window
    const doc = win?.document
    let node = el ?? doc?.body ?? doc?.documentElement
    while (node && node.nodeType === 1) {
      const color = parseColor(win.getComputedStyle(node).backgroundColor)
      if (color && color.a > 0.05) {
        const luminance = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b
        return luminance < 0.5 ? 'dark' : 'light'
      }
      node = node.parentElement
    }
    const declared = String(win.getComputedStyle(doc.documentElement).colorScheme ?? '').trim()
    if (declared === 'dark' || declared === 'light') return declared
    return win.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

// One shared set of observers for every provider on the page (theme changes are rare, boards many).
const schemeListeners = new Set()
let stopSchemeWatch = null

function startSchemeWatch() {
  const doc = globalThis.document
  if (!doc) return () => {}
  let timer = 0
  const fire = () => schemeListeners.forEach((listener) => listener())
  // A theme switch may animate colours: probe again once the transition has settled.
  const kick = () => {
    fire()
    clearTimeout(timer)
    timer = setTimeout(fire, 350)
  }
  let observer = null
  try {
    observer = new MutationObserver(kick)
    observer.observe(doc.documentElement, { attributes: true })
    if (doc.body) observer.observe(doc.body, { attributes: true })
  } catch {
    observer = null
  }
  let query = null
  try {
    query = globalThis.matchMedia?.('(prefers-color-scheme: dark)') ?? null
    query?.addEventListener?.('change', kick)
  } catch {
    query = null
  }
  return () => {
    clearTimeout(timer)
    observer?.disconnect()
    try {
      query?.removeEventListener?.('change', kick)
    } catch {
      // ignore
    }
  }
}

function subscribeScheme(listener) {
  if (schemeListeners.size === 0) stopSchemeWatch = startSchemeWatch()
  schemeListeners.add(listener)
  return () => {
    schemeListeners.delete(listener)
    if (schemeListeners.size === 0 && stopSchemeWatch) {
      stopSchemeWatch()
      stopSchemeWatch = null
    }
  }
}

// ---------------------------------------------------------------------------------------------
// The provider
// ---------------------------------------------------------------------------------------------

/**
 * @param {object} props
 * @param {any} props.board    normalized board
 * @param {any} [props.host]   `{ sendPrompt, draftPrompt, t, scheme, canSend, allowHtml, persist }`
 * @param {'live' | 'pinned' | 'inline'} [props.variant]
 * @param {import('react').ReactNode} [props.children]
 */
export function BoardProvider({ board, host, variant = 'live', children }) {
  const safeBoard = isObject(board) ? board : EMPTY_BOARD
  const tabs = useMemo(() => safeTabs(safeBoard), [safeBoard])
  const boardKey = useMemo(() => signatureOf(safeBoard), [safeBoard])
  const selectables = useMemo(() => safeSelectables(safeBoard), [safeBoard])
  const pristine = useMemo(
    () => buildPristine(safeBoard, tabs, selectables),
    [safeBoard, tabs, selectables],
  )

  const [state, setState] = useState(() =>
    restore(pristine, loadPersisted(host), tabs, selectables),
  )
  const [stateKey, setStateKey] = useState(boardKey)
  const [epoch, setEpoch] = useState(0)
  if (stateKey !== boardKey) {
    // New board content (not just a new object): start over from its initial state.
    setStateKey(boardKey)
    setState(restore(pristine, loadPersisted(host), tabs, selectables))
    setEpoch((value) => value + 1)
  }

  // Latest host without re-creating the callbacks below.
  const hostRef = useRef(host)
  useLayoutEffect(() => {
    hostRef.current = host
  })

  const activeTab = tabs.find((tab) => tab.id === state.tabId) ?? tabs[0] ?? null
  const tabId = activeTab ? activeTab.id : ''
  const tabIndex = activeTab ? tabs.indexOf(activeTab) : 0
  const selected = state.selection[tabId] || ''

  // --- variables -------------------------------------------------------------------------------
  const setVars = useCallback((patch) => {
    if (!isObject(patch)) return
    setState((prev) => {
      let next = null
      for (const key of Object.keys(patch)) {
        if (!isVarName(key)) continue
        const raw = typeof patch[key] === 'function' ? patch[key](prev.vars[key]) : patch[key]
        const value = cleanValue(raw)
        if (value === undefined) continue
        if (hasOwn(prev.vars, key) && sameValue(prev.vars[key], value)) continue
        if (next === null) next = { ...prev.vars }
        next[key] = value
      }
      return next === null ? prev : { ...prev, vars: next }
    })
  }, [])
  const setVar = useCallback((id, value) => setVars({ [id]: value }), [setVars])

  const scope = useMemo(
    () => ({ ...state.vars, selected, tab: tabId, tabIndex }),
    [state.vars, selected, tabId, tabIndex],
  )
  const evalValue = useCallback(
    (v) => {
      try {
        return interpolate(v, scope)
      } catch {
        return undefined
      }
    },
    [scope],
  )
  const text = useCallback(
    (v) => {
      if (v === undefined || v === null) return ''
      try {
        const out = interpolate(v, scope)
        return typeof out === 'string' ? out : formatValue(out)
      } catch {
        return ''
      }
    },
    [scope],
  )
  const bool = useCallback(
    (v, fallback = false) => {
      try {
        return resolveBool(v, scope, fallback)
      } catch {
        return fallback
      }
    },
    [scope],
  )
  const num = useCallback(
    (v, fallback = 0) => {
      try {
        return resolveNumber(v, scope, fallback)
      } catch {
        return fallback
      }
    },
    [scope],
  )
  const accent = typeof safeBoard.accent === 'string' ? safeBoard.accent : 'brand'
  const tone = useCallback((value) => resolveTone(value, accent), [accent])

  // --- tabs & selection -----------------------------------------------------------------------
  const setTab = useCallback(
    (id) => {
      if (!tabs.some((tab) => tab.id === id)) return
      setState((prev) => (prev.tabId === id ? prev : { ...prev, tabId: id }))
    },
    [tabs],
  )
  const isSelected = useCallback(
    (id) => typeof id === 'string' && id !== '' && id === selected,
    [selected],
  )
  const toggleSelect = useCallback(
    (id) => {
      if (typeof id !== 'string' || id === '') return
      setState((prev) => {
        // The selection belongs to the item's own tab (normally the active one).
        const item = selectables.get(id)
        const key = item && tabs.some((tab) => tab.id === item.tabId) ? item.tabId : prev.tabId
        const current = prev.selection[key] || ''
        return { ...prev, selection: { ...prev.selection, [key]: current === id ? '' : id } }
      })
    },
    [selectables, tabs],
  )
  const select = useCallback(
    (id) => {
      setState((prev) => {
        if (id === null || id === undefined || id === '') {
          if (!(prev.selection[prev.tabId] || '')) return prev
          return { ...prev, selection: { ...prev.selection, [prev.tabId]: '' } }
        }
        const item = selectables.get(id)
        if (!item) return prev
        // An id living in another tab brings that tab to the front, so the choice is visible.
        const target = tabs.some((tab) => tab.id === item.tabId) ? item.tabId : prev.tabId
        if (prev.tabId === target && prev.selection[target] === id) return prev
        return { ...prev, tabId: target, selection: { ...prev.selection, [target]: id } }
      })
    },
    [selectables, tabs],
  )

  // --- persistence (optional host.persist) -----------------------------------------------------
  const snapshot = useMemo(() => toSnapshot(state, pristine, tabs), [state, pristine, tabs])
  const snapshotRef = useRef(snapshot)
  const savedSig = useRef(null)
  if (savedSig.current === null) savedSig.current = JSON.stringify(snapshot)
  const pendingSave = useRef(false)
  useLayoutEffect(() => {
    snapshotRef.current = snapshot
  })

  const flushSave = useCallback(() => {
    pendingSave.current = false
    const persist = hostRef.current?.persist
    if (!persist || typeof persist.save !== 'function') return
    const next = snapshotRef.current
    const sig = JSON.stringify(next)
    if (sig === savedSig.current) return
    savedSig.current = sig
    try {
      persist.save(next)
    } catch {
      // never let a broken store break the board
    }
  }, [])

  useEffect(() => {
    if (pendingSave.current) return
    if (JSON.stringify(snapshot) === savedSig.current) return
    pendingSave.current = true
    defer(() => {
      if (pendingSave.current) flushSave()
    })
  }, [snapshot, flushSave])
  useEffect(
    () => () => {
      if (pendingSave.current) flushSave()
    },
    [flushSave],
  )

  const reset = useCallback(() => {
    setState(pristine)
    setEpoch((value) => value + 1)
    // The pristine snapshot goes to the store right away (not only after the next render).
    snapshotRef.current = toSnapshot(pristine, pristine, tabs)
    flushSave()
  }, [pristine, tabs, flushSave])

  const dirty = useMemo(() => {
    if (!sameVars(state.vars, pristine.vars)) return true
    return tabs.some(
      (tab) => (state.selection[tab.id] || '') !== (pristine.selection[tab.id] || ''),
    )
  }, [state, pristine, tabs])

  // --- send / draft ---------------------------------------------------------------------------
  const [sendState, setSendState] = useState(IDLE)
  const sending = useRef(false)
  const mounted = useRef(true)
  const resetTimer = useRef(0)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      clearTimeout(resetTimer.current)
    }
  }, [])

  const send = useCallback(async (input) => {
    const body = String(input ?? '')
      .slice(0, LIMITS.send)
      .trim()
    if (body === '') return { ok: false, error: 'empty' }
    const current = hostRef.current
    if (!current || typeof current.sendPrompt !== 'function' || current.canSend === false) {
      return { ok: false, error: 'unavailable' }
    }
    if (sending.current) return { ok: false, error: 'busy' }
    sending.current = true
    clearTimeout(resetTimer.current)
    setSendState({ status: 'sending' })
    let result
    try {
      const outcome = await current.sendPrompt(body)
      result =
        isObject(outcome) && outcome.ok === false
          ? { ok: false, error: String(outcome.error ?? 'failed') }
          : { ok: true }
    } catch (error) {
      result = { ok: false, error: String(error?.message ?? error ?? 'failed') }
    }
    sending.current = false
    if (mounted.current) {
      setSendState(result.ok ? { status: 'sent' } : { status: 'error', error: result.error })
      clearTimeout(resetTimer.current)
      resetTimer.current = setTimeout(
        () => setSendState(IDLE),
        result.ok ? SEND_RESET_MS : ERROR_RESET_MS,
      )
    }
    return result
  }, [])

  const draft = useCallback((input) => {
    const body = String(input ?? '').slice(0, LIMITS.send)
    if (body.trim() === '') return
    try {
      hostRef.current?.draftPrompt?.(body)
    } catch {
      // drafting is best effort
    }
  }, [])

  const canSend = host?.canSend !== false && typeof host?.sendPrompt === 'function'
  const canDraft = typeof host?.draftPrompt === 'function'

  // --- chrome: strings, motion, scheme --------------------------------------------------------
  const hostT = host?.t
  const t = useCallback((key, params) => translate(hostT, key, params), [hostT])
  const prefersReduced = usePrefersReducedMotion()
  const motion = safeBoard.animate !== false && !prefersReduced

  const rootRef = useRef(null)
  const hostScheme = host?.scheme === 'dark' || host?.scheme === 'light' ? host.scheme : null
  const [probed, setProbed] = useState(null)
  useLayoutEffect(() => {
    if (hostScheme) return undefined
    const probe = () => setProbed(detectScheme(rootRef.current))
    probe()
    return subscribeScheme(probe)
  }, [hostScheme])
  const scheme = hostScheme ?? probed ?? 'light'

  const value = useMemo(
    () => ({
      board: safeBoard,
      tabs,
      tab: activeTab,
      tabId,
      tabIndex,
      setTab,
      vars: state.vars,
      setVar,
      setVars,
      scope,
      text,
      evalValue,
      value: evalValue,
      bool,
      num,
      tone,
      selected,
      isSelected,
      toggleSelect,
      select,
      selectables,
      send,
      sendState,
      draft,
      canSend,
      canDraft,
      reset,
      dirty,
      epoch,
      t,
      motion,
      scheme,
      allowHtml: host?.allowHtml !== false,
      variant: variant === 'pinned' || variant === 'inline' ? variant : 'live',
      rootRef,
    }),
    [
      safeBoard,
      tabs,
      activeTab,
      tabId,
      tabIndex,
      setTab,
      state.vars,
      setVar,
      setVars,
      scope,
      text,
      evalValue,
      bool,
      num,
      tone,
      selected,
      isSelected,
      toggleSelect,
      select,
      selectables,
      send,
      sendState,
      draft,
      canSend,
      canDraft,
      reset,
      dirty,
      epoch,
      t,
      motion,
      scheme,
      host?.allowHtml,
      variant,
    ],
  )

  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>
}

export default BoardProvider
