// Global test setup. Runs for every test file; only touches browser globals when a DOM exists
// (client tests opt in with `// @vitest-environment jsdom`).
import { afterEach } from 'vitest'

if (typeof window !== 'undefined') {
  const w = window

  // Layout-free jsdom lacks these; the renderer treats them as optional enhancements.
  if (!w.ResizeObserver) {
    w.ResizeObserver = class ResizeObserver {
      constructor(callback) {
        this.callback = callback
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = w.ResizeObserver
  }

  if (!w.IntersectionObserver) {
    w.IntersectionObserver = class IntersectionObserver {
      constructor(callback) {
        this.callback = callback
      }
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return []
      }
    }
    globalThis.IntersectionObserver = w.IntersectionObserver
  }

  if (!w.matchMedia) {
    w.matchMedia = (query) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent() {
        return false
      },
    })
    globalThis.matchMedia = w.matchMedia
  }

  if (!w.HTMLElement.prototype.scrollIntoView) {
    w.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {}
  }

  if (!w.navigator.clipboard) {
    Object.defineProperty(w.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => {} },
    })
  }

  // React Testing Library: unmount between tests.
  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react')
    cleanup()
  })
}
