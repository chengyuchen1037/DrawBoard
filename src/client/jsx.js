// Classic JSX factory for the PRODUCTION bundle. scripts/build.mjs injects this file into every
// module (`inject` + `jsxFactory: 'h'`), so the shipped Client only ever needs `require('react')`
// from the host's module table. Vitest uses the automatic runtime instead (see vitest.config.js);
// components therefore just write JSX and import `Fragment`/hooks explicitly when used by name.
export { createElement as h, Fragment } from 'react'
