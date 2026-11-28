// A single read-only JSON route that tells the browser which operator settings it must honour
// at display time. No secrets, no mutation. Registered only when a web server is composed.

export const CONFIG_ROUTE = '/drawboard/config.json'

/**
 * @param {any} ctx
 * @param {import('./config.js').DrawBoardConfig} config
 * @param {(level: 'warn'|'info', message: string) => void} log
 */
export function registerConfigRoute(ctx, config, log) {
  ctx.inject(['webServer'], (scope) => {
    scope.effect(
      () =>
        scope.webServer.register({
          kind: 'exact',
          path: CONFIG_ROUTE,
          handler(req, res) {
            if (req.method !== 'GET' && req.method !== 'HEAD') {
              res.writeHead(405, { allow: 'GET, HEAD', 'cache-control': 'no-store' })
              res.end()
              return
            }
            const body = JSON.stringify({ v: 1, allowHtml: config.allowHtml })
            res.writeHead(200, {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': 'no-store',
              'content-length': Buffer.byteLength(body),
              'x-content-type-options': 'nosniff',
            })
            res.end(req.method === 'HEAD' ? undefined : body)
          },
        }),
      'drawboard: config route',
    )
    log('info', `serving ${CONFIG_ROUTE}`)
  })
}
