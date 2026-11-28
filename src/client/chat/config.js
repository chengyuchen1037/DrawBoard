// Operator configuration as seen by the browser. The Host exposes the few settings the
// renderer must honour at *display* time (today: whether `html` blocks may execute) on a tiny
// read-only route; if it is unreachable the defaults apply (html allowed, as shipped).
import { useSyncExternalStore } from 'react'

export const CONFIG_ROUTE = '/drawboard/config.json'

let snapshot = Object.freeze({ allowHtml: true, loaded: false })
let started = false
const listeners = new Set()

function publish(next) {
  snapshot = Object.freeze({ ...snapshot, ...next })
  for (const listener of [...listeners]) {
    try {
      listener()
    } catch {
      /* a broken subscriber must not break the others */
    }
  }
}

/**
 * Fetch the Host settings once per page load.
 * @param {typeof fetch} [fetchImpl]
 */
export function loadHostConfig(fetchImpl = globalThis.fetch) {
  if (started || typeof fetchImpl !== 'function') return
  started = true
  Promise.resolve()
    .then(() => fetchImpl(CONFIG_ROUTE, { credentials: 'include', cache: 'no-store' }))
    .then((res) => (res && res.ok ? res.json() : null))
    .then((json) => {
      if (json && typeof json === 'object') {
        publish({
          loaded: true,
          ...(typeof json.allowHtml === 'boolean' ? { allowHtml: json.allowHtml } : {}),
        })
      }
    })
    .catch(() => {
      /* keep defaults */
    })
}

/** React hook: should `html` blocks run? Triggers the one-time load. */
export function useAllowHtml() {
  loadHostConfig()
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => snapshot.allowHtml,
    () => true,
  )
}

/** Test helper: reset module state. */
export function resetHostConfigForTests() {
  snapshot = Object.freeze({ allowHtml: true, loaded: false })
  started = false
  listeners.clear()
}
