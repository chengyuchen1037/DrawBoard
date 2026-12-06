// Prints a CommonJS bundle of one client entry to stdout, compiled with the SAME esbuild options
// as scripts/build.mjs (classic JSX factory `h` + `Fragment` injected from src/client/jsx.js,
// React external). Run in a child process because esbuild cannot run inside vitest's jsdom realm.
//   node test/client/helpers/build-bundle.mjs src/client/board/board-root.jsx
import { build } from 'esbuild'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const entry = resolve(root, process.argv[2] ?? 'src/client/board/board-root.jsx')
const result = await build({
  entryPoints: [entry],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  target: ['chrome120'],
  external: ['react', 'react-dom'],
  jsx: 'transform',
  jsxFactory: 'h',
  jsxFragment: 'Fragment',
  inject: [resolve(root, 'src/client/jsx.js')],
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'none',
  logLevel: 'error',
  charset: 'utf8',
})
process.stdout.write(result.outputFiles[0].text)
