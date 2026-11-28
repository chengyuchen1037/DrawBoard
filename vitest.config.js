import { defineConfig } from 'vitest/config'

// Client tests opt into jsdom per file with `// @vitest-environment jsdom`; shared/host tests
// run in plain Node.
//
// JSX: Vitest 5 transforms with oxc and its default *automatic* runtime (`react/jsx-runtime`),
// so components need no React import for JSX itself — import `Fragment`/hooks from 'react'
// explicitly when you use them by name. The production bundle (scripts/build.mjs) uses esbuild's
// classic factory instead, so the shipped module only ever needs `require('react')` from the
// host; both produce identical elements.
export default defineConfig({
  test: {
    include: ['test/**/*.test.{js,jsx}'],
    setupFiles: ['test/setup.js'],
    environment: 'node',
    globals: false,
    restoreMocks: true,
    testTimeout: 10_000,
  },
})
