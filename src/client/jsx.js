// Classic JSX factory shared by every client component. The bundler injects this
// file into each module (see scripts/build.mjs); vitest does the same through
// `esbuild.jsxInject`. Components therefore write plain JSX and the output only
// ever needs `require('react')` from the host module table.
export { createElement as h, Fragment } from 'react'
