// Host entry of the `dsh-drawboard` bundle (see package.json → exports["."]).
// The Client half is the prebuilt module at dist/client.js (exports["./client"]).
export { name, inject, apply } from './src/host/plugin.js'
