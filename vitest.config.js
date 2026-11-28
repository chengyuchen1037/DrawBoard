import { defineConfig } from 'vitest/config'

// Client tests opt into jsdom per file with `// @vitest-environment jsdom`;
// shared/host tests run in plain Node. JSX uses the classic `h` factory so the
// bundle needs nothing but the host's `react` module (see scripts/build.mjs).
export default defineConfig({
  esbuild: {
    jsx: 'transform',
    jsxFactory: 'h',
    jsxFragment: 'Fragment',
    jsxInject: "import { createElement as h, Fragment } from 'react'",
  },
  test: {
    include: ['test/**/*.test.{js,jsx}'],
    environment: 'node',
    globals: false,
    restoreMocks: true,
    testTimeout: 10_000,
  },
})
