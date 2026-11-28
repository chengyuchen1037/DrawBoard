// Board interaction state (active tab, variables, selection) that must survive remounts
// and be shared between the live tool row and the pinned turn-tail copy of the same board.
// Kept in memory only: it is UI state, never written to the session log.

const MAX_ENTRIES = 200
/** @type {Map<string, object>} insertion-ordered; oldest evicted first */
const store = new Map()

/**
 * A `host.persist` object for one board instance.
 * @param {string} key  stable per board occurrence, e.g. `${sessionId}:${callId}`
 */
export function persistFor(key) {
  return {
    load() {
      return store.get(key)
    },
    save(snapshot) {
      if (snapshot === null || typeof snapshot !== 'object') return
      store.delete(key)
      store.set(key, snapshot)
      while (store.size > MAX_ENTRIES) {
        const oldest = store.keys().next().value
        if (oldest === undefined) break
        store.delete(oldest)
      }
    },
  }
}

/** Test/diagnostic helper. */
export function clearPersistedBoards() {
  store.clear()
}
