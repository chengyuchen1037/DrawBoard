#!/usr/bin/env node
// Render boards to PNG with the real renderer, for documentation and visual QA.
//
//   node scripts/preview.mjs examples/architecture-explorer.json
//   node scripts/preview.mjs examples/ --theme both --out docs/assets/screens
//   node scripts/preview.mjs board.json --width 640 --click "[role=tab]:nth-of-type(2)"
//
// Options
//   --theme light|dark|both   host theme tokens to emulate (default: light)
//   --width <px>              board column width (default 900)
//   --scale <n>               device scale factor (default 2)
//   --locale en|zh            chrome strings (default en)
//   --variant live|pinned|inline   (default pinned)
//   --click <selector>        click this element before the screenshot (repeatable, in order)
//   --wait <ms>               extra settle time after load/clicks (default 900)
//   --out <file|dir>          output (default: tmp/preview)
//
// Needs Node >= 22 (global WebSocket) and a Chromium-based browser (CHROME_PATH overrides detection).
// No dependencies: the browser is driven over the DevTools protocol directly. Output goes to tmp/ by
// default (git-ignored). The host theme (--dsw-alias-* tokens) is approximated, so treat the
// result as an illustration of the renderer, not as a screenshot of a specific Harness theme.

import { spawn } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, delimiter, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// ---------------------------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------------------------

function parseArgs(argv) {
  const options = {
    theme: 'light',
    width: 900,
    scale: 2,
    locale: 'en',
    variant: 'pinned',
    clicks: [],
    wait: 900,
    out: join(root, 'tmp', 'preview'),
    inputs: [],
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const value = () => {
      i += 1
      if (i >= argv.length) throw new Error(`missing value for ${arg}`)
      return argv[i]
    }
    if (arg === '--theme') options.theme = value()
    else if (arg === '--width') options.width = Number(value())
    else if (arg === '--scale') options.scale = Number(value())
    else if (arg === '--locale') options.locale = value()
    else if (arg === '--variant') options.variant = value()
    else if (arg === '--click') options.clicks.push(value())
    else if (arg === '--wait') options.wait = Number(value())
    else if (arg === '--out') options.out = resolve(value())
    else if (arg === '--help' || arg === '-h') options.help = true
    else if (arg.startsWith('--')) throw new Error(`unknown option ${arg}`)
    else options.inputs.push(resolve(arg))
  }
  if (!['light', 'dark', 'both'].includes(options.theme))
    throw new Error('--theme must be light, dark or both')
  if (!Number.isFinite(options.width) || options.width < 280)
    throw new Error('--width must be a number ≥ 280')
  return options
}

function collectBoards(inputs) {
  const files = []
  for (const input of inputs) {
    if (!existsSync(input)) throw new Error(`not found: ${input}`)
    if (statSync(input).isDirectory()) {
      for (const name of readdirSync(input).sort())
        if (extname(name) === '.json') files.push(join(input, name))
    } else files.push(input)
  }
  return files
}

// ---------------------------------------------------------------------------------------------
// Theme tokens (approximation of a warm Harness theme)
// ---------------------------------------------------------------------------------------------

const THEMES = {
  light: {
    scheme: 'light',
    tokens: {
      'bg-base': '#faf9f5',
      'bg-layer-1': '#ffffff',
      'bg-layer-2': '#f3f1ea',
      'bg-overlay': '#ffffff',
      'border-l1': '#e8e5dc',
      'border-l2': '#d6d2c6',
      'brand-primary': '#d97757',
      'label-primary': '#1f1e1d',
      'label-secondary': '#6d6a61',
      'state-error-primary': '#cf4a4a',
      'state-idle-primary': '#9a978d',
      'state-success-primary': '#2f9e62',
      'state-warn-primary': '#c98a1c',
    },
  },
  dark: {
    scheme: 'dark',
    tokens: {
      'bg-base': '#1f1e1d',
      'bg-layer-1': '#2a2927',
      'bg-layer-2': '#343330',
      'bg-overlay': '#2a2927',
      'border-l1': '#3d3b37',
      'border-l2': '#4f4c46',
      'brand-primary': '#e08a6c',
      'label-primary': '#f3f1ea',
      'label-secondary': '#a8a59a',
      'state-error-primary': '#ea6b6b',
      'state-idle-primary': '#7d7a72',
      'state-success-primary': '#4bbf86',
      'state-warn-primary': '#e0a93e',
    },
  },
}

function pageHtml({ board, theme, options }) {
  const palette = THEMES[theme]
  const vars = Object.entries(palette.tokens)
    .map(([name, value]) => `--dsw-alias-${name}:${value}`)
    .join(';')
  const config = JSON.stringify({
    board,
    locale: options.locale,
    variant: options.variant,
  }).replace(/</g, '\\u003c')
  return `<!doctype html>
<html lang="${options.locale}" style="color-scheme:${palette.scheme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root{${vars};--dsh-chat-content-width:${options.width}px}
html,body{margin:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
body{font:14px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans","PingFang SC","Microsoft YaHei",sans-serif;-webkit-font-smoothing:antialiased}
#shot{box-sizing:border-box;width:${options.width + 40}px;padding:20px}
</style>
</head>
<body>
<div id="shot"><div id="root"></div></div>
<script>window.__PREVIEW__=${config}</script>
<script src="./bundle.js"></script>
</body>
</html>
`
}

// ---------------------------------------------------------------------------------------------
// Browser (DevTools protocol over a WebSocket; no dependencies)
// ---------------------------------------------------------------------------------------------

function findBrowser() {
  const fromEnv = process.env.CHROME_PATH
  if (fromEnv && existsSync(fromEnv)) return fromEnv
  const candidates = []
  if (process.platform === 'win32') {
    for (const base of [
      process.env['PROGRAMFILES'],
      process.env['PROGRAMFILES(X86)'],
      process.env['LOCALAPPDATA'],
    ]) {
      if (!base) continue
      candidates.push(
        join(base, 'Google/Chrome/Application/chrome.exe'),
        join(base, 'Microsoft/Edge/Application/msedge.exe'),
        join(base, 'Chromium/Application/chrome.exe'),
      )
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    )
  } else {
    for (const name of [
      'google-chrome',
      'google-chrome-stable',
      'chromium',
      'chromium-browser',
      'microsoft-edge',
    ]) {
      for (const dir of (process.env.PATH ?? '').split(delimiter))
        if (dir) candidates.push(join(dir, name))
    }
  }
  const found = candidates.find((path) => existsSync(path))
  if (!found)
    throw new Error('No Chromium-based browser found. Install Chrome/Edge or set CHROME_PATH.')
  return found
}

async function launchBrowser() {
  const userData = mkdtempSync(join(tmpdir(), 'drawboard-preview-'))
  const child = spawn(
    findBrowser(),
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--mute-audio',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--force-color-profile=srgb',
      `--user-data-dir=${userData}`,
      '--remote-debugging-port=0',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  )
  const endpoint = await new Promise((resolveEndpoint, reject) => {
    let buffer = ''
    const timer = setTimeout(() => reject(new Error('the browser did not start in time')), 20_000)
    child.stderr.on('data', (chunk) => {
      buffer += chunk
      const match = /DevTools listening on (ws:\/\/\S+)/.exec(buffer)
      if (match) {
        clearTimeout(timer)
        resolveEndpoint(match[1])
      }
    })
    child.once('error', reject)
    child.once('exit', (code) => reject(new Error(`the browser exited early (code ${code})`)))
  })
  return {
    endpoint,
    async close() {
      child.removeAllListeners('exit')
      child.kill()
      await new Promise((r) => setTimeout(r, 300))
      try {
        rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
      } catch {
        /* a locked profile directory in tmp is harmless */
      }
    },
  }
}

class Cdp {
  constructor(socket) {
    this.socket = socket
    this.nextId = 0
    this.pending = new Map()
    this.waiters = []
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data))
      if (message.id !== undefined) {
        const entry = this.pending.get(message.id)
        if (!entry) return
        this.pending.delete(message.id)
        if (message.error) entry.reject(new Error(`${entry.method}: ${message.error.message}`))
        else entry.resolve(message.result)
      } else {
        for (const waiter of [...this.waiters]) waiter(message)
      }
    })
  }

  static async connect(url) {
    if (typeof WebSocket !== 'function')
      throw new Error('Node >= 22 is required (global WebSocket).')
    const socket = new WebSocket(url)
    await new Promise((resolveOpen, reject) => {
      socket.addEventListener('open', resolveOpen, { once: true })
      socket.addEventListener(
        'error',
        () => reject(new Error('could not connect to the browser')),
        { once: true },
      )
    })
    return new Cdp(socket)
  }

  send(method, params = {}, sessionId) {
    const id = (this.nextId += 1)
    this.socket.send(JSON.stringify({ id, method, params, sessionId }))
    return new Promise((resolveSend, reject) =>
      this.pending.set(id, { resolve: resolveSend, reject, method }),
    )
  }

  once(method, sessionId) {
    return new Promise((resolveEvent) => {
      const waiter = (message) => {
        if (
          message.method === method &&
          (sessionId === undefined || message.sessionId === sessionId)
        ) {
          this.waiters.splice(this.waiters.indexOf(waiter), 1)
          resolveEvent(message.params)
        }
      }
      this.waiters.push(waiter)
    })
  }

  close() {
    this.socket.close()
  }
}

async function evaluate(cdp, sessionId, expression) {
  const { result, exceptionDetails } = await cdp.send(
    'Runtime.evaluate',
    { expression, awaitPromise: true, returnByValue: true },
    sessionId,
  )
  if (exceptionDetails)
    throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
  return result.value
}

async function screenshot(cdp, { url, width, scale, clicks, wait, file }) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true })
  try {
    await cdp.send('Page.enable', {}, sessionId)
    await cdp.send(
      'Emulation.setDeviceMetricsOverride',
      { width: width + 40, height: 900, deviceScaleFactor: scale, mobile: false },
      sessionId,
    )
    const loaded = cdp.once('Page.loadEventFired', sessionId)
    await cdp.send('Page.navigate', { url }, sessionId)
    await loaded
    const ready = await evaluate(
      cdp,
      sessionId,
      `new Promise((done) => { const start = Date.now(); (function poll() {
        if (document.querySelector('.dbd-root') || document.querySelector('[data-preview-error]')) done(true)
        else if (Date.now() - start > 8000) done(false)
        else setTimeout(poll, 40)
      })() })`,
    )
    if (!ready) throw new Error('the board did not render within 8 s')
    const failed = await evaluate(
      cdp,
      sessionId,
      `document.querySelector('[data-preview-error]')?.textContent ?? ''`,
    )
    if (failed) throw new Error(failed)
    for (const selector of clicks) {
      const clicked = await evaluate(
        cdp,
        sessionId,
        `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true })()`,
      )
      if (!clicked) throw new Error(`--click: nothing matches ${selector}`)
      await new Promise((r) => setTimeout(r, 250))
    }
    await evaluate(
      cdp,
      sessionId,
      `document.fonts.ready.then(() => new Promise((r) => setTimeout(r, ${Math.max(0, wait)})))`,
    )
    const rect = await evaluate(
      cdp,
      sessionId,
      `(() => { const r = document.getElementById('shot').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } })()`,
    )
    const { data } = await cdp.send(
      'Page.captureScreenshot',
      {
        format: 'png',
        captureBeyondViewport: true,
        clip: { x: rect.x, y: rect.y, width: rect.width, height: Math.ceil(rect.height), scale: 1 },
      },
      sessionId,
    )
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, Buffer.from(data, 'base64'))
  } finally {
    await cdp.send('Target.closeTarget', { targetId }).catch(() => {})
  }
}

// ---------------------------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------------------------

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help || options.inputs.length === 0) {
    console.log(
      readFileSync(fileURLToPath(import.meta.url), 'utf8')
        .split('\n')
        .slice(1, 22)
        .map((l) => l.replace(/^\/\/ ?/, ''))
        .join('\n'),
    )
    return
  }
  const files = collectBoards(options.inputs)
  const work = join(root, 'tmp', 'preview-build')
  mkdirSync(work, { recursive: true })
  await build({
    entryPoints: [join(root, 'scripts/preview-entry.jsx')],
    outfile: join(work, 'bundle.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome120'],
    jsx: 'automatic',
    loader: { '.md': 'text' },
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'warning',
  })

  const themes = options.theme === 'both' ? ['light', 'dark'] : [options.theme]
  const outIsFile = extname(options.out) === '.png'
  const browser = await launchBrowser()
  const cdp = await Cdp.connect(browser.endpoint)
  let failures = 0
  try {
    for (const path of files) {
      const board = JSON.parse(readFileSync(path, 'utf8'))
      for (const theme of themes) {
        const name = basename(path, '.json')
        const file =
          outIsFile && files.length === 1 && themes.length === 1
            ? options.out
            : join(
                outIsFile ? dirname(options.out) : options.out,
                `${name}${themes.length > 1 || options.theme === 'dark' ? `-${theme}` : ''}.png`,
              )
        writeFileSync(join(work, 'index.html'), pageHtml({ board, theme, options }))
        try {
          await screenshot(cdp, {
            url: pathToFileURL(join(work, 'index.html')).href,
            width: options.width,
            scale: options.scale,
            clicks: options.clicks,
            wait: options.wait,
            file,
          })
          console.log(`✓ ${file}`)
        } catch (error) {
          failures += 1
          console.error(`✗ ${name} (${theme}): ${error.message}`)
        }
      }
    }
  } finally {
    cdp.close()
    await browser.close()
  }
  if (failures) process.exitCode = 1
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
