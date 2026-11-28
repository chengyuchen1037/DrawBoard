# DrawBoard architecture

How the pieces fit, and the **module contracts** every contributor codes against.
Read [SPEC.md](./SPEC.md) first — it defines the board language this document implements.

## 1. Big picture

```
 model ──draw_board(spec)──▶ HOST half (src/host)               CLIENT half (src/client → dist/client.js)
                              • validates with src/shared        • reads the call args from the session log
                              • returns a short text result      • normalizes with the same src/shared code
                              • registers the `drawboard` skill  • renders <Board/> in three places:
                                                                    1. tool row   (live, while the turn runs)
 user ──clicks / types──▶ board (React, local state) ──▶ prompt     2. turn tail  (pinned under the answer)
                                                                    3. inline     (expand a folded tool row)
```

- **Single source of truth = the session log.** The tool call's arguments _are_ the board.
  Nothing extra is persisted; reload, fork and export replay identically.
- **Two halves, one shared core.** `src/shared` is pure, dependency-free ESM used by the Host
  directly and bundled into the Client by esbuild. Validation therefore can never drift
  between "what the model is told" and "what the user sees".
- **No network, no secrets, no eval.** Boards are data. The only executable surface is the
  `html` block inside a sandboxed iframe (opaque origin, CSP `connect-src 'none'`, host-side confirmation for sends).

## 2. Repository map & ownership

```
index.js                      Host entry (re-exports src/host/plugin.js)         [lead]
src/shared/                   pure logic, no DOM, no React, no Node-only APIs
  limits.js                   LIMITS, ENUMS, TONES, ICON_NAMES, patterns          [lead — done]
  expr.js                     expression engine                                   [shared-engine]
  markdown.js                 rich-text parser                                    [shared-engine]
  normalize.js                validation + normalization                          [shared-schema]
  layout.js                   layered graph layout + edge routing                 [shared-engine]
  walk.js                     walkBlocks(), collectSelectables()                  [shared-schema]
  types.js                    JSDoc typedefs of the normalized model              [shared-schema]
src/host/                     Host plugin: tool, skill, config                    [lead]
src/client/
  index.js                    module entry: { inject, apply(ctx) }                [lead]
  jsx.js                      classic-JSX factory (injected by the bundler)       [lead]
  chat/                       toolview, turn tail, event definition, host glue    [lead]
  styles/index.js             concatenates the stylesheets below                  [lead]
  styles/base.js              tokens, tones, board chrome, cards, text blocks     [renderer-core]
  styles/extras.js            charts, diagram, controls, html frame               [renderer-extras]
  board/context.js            BoardContext + useBoard()                           [renderer-core]
  board/provider.jsx          <BoardProvider> (state, selection, send, eval)      [renderer-core]
  board/registry.js           type → component map + <RenderBlock/>               [renderer-core]
  board/board-root.jsx        <Board/>: header, tabs, body, detail panel, footer  [renderer-core]
  board/links.jsx             <LinksOverlay/>                                     [renderer-core]
  board/rich-text.jsx         markdown AST → React                                [renderer-core]
  board/icons.jsx             named SVG icons + <Icon/>                           [renderer-core]
  board/blocks/layout.jsx     stack, row, grid, columns                           [renderer-core]
  board/blocks/card.jsx       card (+ detail selection)                           [renderer-core]
  board/blocks/content.jsx    text, heading, kv, list, table, code, chips, callout, divider  [renderer-core]
  board/blocks/metrics.jsx    stats, progress, steps                              [renderer-extras]
  board/blocks/player.jsx     player                                              [renderer-extras]
  board/blocks/chart.jsx      chart                                               [renderer-extras]
  board/blocks/diagram.jsx    diagram                                             [renderer-extras]
  board/blocks/controls.jsx   slider, toggle, choice, input, actions              [renderer-extras]
  board/blocks/html.jsx       html (sandboxed frame) + bridge                     [renderer-extras]
skill/SKILL.md                model-facing reference                              [docs]
docs/, README*.md, examples/  public documentation                                [docs]
test/                         vitest (shared/host in Node, client in jsdom)       [each owner tests their code]
```

Only the owner edits a file. If you need a change in a file you don't own, message its owner.

## 3. Shared module contracts (`src/shared`)

All shared modules are plain ESM, `"type": "module"`, zero imports from outside `src/shared`,
no `process`/`window`/`document`/`require`. They must work in Node ≥ 20 and in the browser bundle.

### 3.1 `limits.js`

```js
export const LIMITS // every numeric/count limit used by normalize (see SPEC §10 and per-field maxima)
export const TONES = [
  'neutral',
  'brand',
  'blue',
  'teal',
  'green',
  'amber',
  'orange',
  'red',
  'pink',
  'purple',
]
export const TONE_ALIASES // { ok:'green', warn:'amber', error:'red', danger:'red', info:'blue', muted:'neutral', accent:'@accent' }
export const ICON_NAMES // string[] from SPEC §2
export const BLOCK_TYPES // every block type string
```

### 3.2 `expr.js`

```js
compile(source: string) → { ok:true, ast, identifiers: string[] } | { ok:false, error: string }   // cached (LRU ≥ 500)
evaluate(source: string, scope: object) → any            // NEVER throws; undefined on any error
interpolate(template: any, scope: object) → any          // non-string → returned unchanged
                                                         // string without '{{' → returned unchanged (fast path)
                                                         // exactly one {{ expr }} (after trim) → the typed value
                                                         // otherwise → string with each expr formatted by formatValue()
isDynamic(v: any) → boolean                              // typeof v === 'string' && v.includes('{{')
formatValue(v: any) → string                             // numbers ≤6 sig. decimals, null/undefined/NaN/Infinity → '—', arrays → ', '-joined
resolveBool(v: any, scope, fallback=false) → boolean     // booleans pass through; strings via interpolate + truthiness ('false','0','' are false)
resolveNumber(v: any, scope, fallback=0) → number        // finite number or fallback
checkTemplate(template: string) → { errors: string[], identifiers: string[] }   // syntax errors + referenced identifiers, for the validator
FUNCTIONS: Record<string, Function>                      // the whitelist from SPEC §8 (exported for tests/docs)
```

Security: hand-written tokenizer + Pratt parser + AST interpreter. No `eval`, no `Function`, no
property access, prototype-less scopes (`Object.create(null)` copy), builtin names cannot be shadowed
into code execution. Limits: 400 chars, 200 nodes, depth 24, string results ≤ 10 000 chars.

### 3.3 `markdown.js`

```js
parseBlocks(text: string) → MdBlock[]    // {type:'p',children:MdInline[]} | {type:'h',level,children} | {type:'ul'|'ol',items:MdInline[][]}
                                         // | {type:'code',lang,text} | {type:'quote',children:MdBlock[]} | {type:'hr'}
parseInline(text: string) → MdInline[]   // {t:'text',v} | {t:'b'|'i'|'s',c:MdInline[]} | {t:'code',v} | {t:'a',href,c:MdInline[]} | {t:'br'}
plainText(text: string) → string         // markdown stripped (tooltips, aria-labels, copy)
safeUrl(href: string) → string | null    // http/https/mailto only
```

Never produces HTML strings. Input length is clipped to 20 000 chars.

### 3.4 `normalize.js`

```js
normalizeBoard(raw: unknown, options?: {
  allowHtml?: boolean            // default true
  maxBlocks?: number             // default LIMITS.maxBlocks
  maxSpecBytes?: number          // default LIMITS.maxSpecBytes
}) → { board: Board | null, issues: Issue[], stats: Stats }
formatIssues(issues: Issue[], max = 12) → string          // multi-line, error-first, with hints
Issue = { level: 'error'|'warn', path: string, message: string, hint?: string }
Stats = { tabs, blocks, nodes, edges, links, actions, controls, bytes, byType: Record<string, number> }
```

`raw` may be an object or a JSON string (parsed defensively). Never throws. `board === null` iff
any `error` issue. Idempotent: `normalizeBoard(normalizeBoard(x).board).board` deep-equals the first result.

### 3.4b `walk.js`

```js
walkBlocks(board: Board, visit: (block, info: { tab: Tab, parent: Block|null, path: string, depth: number }) => void | false): void
  // depth-first over every block of every tab, including blocks nested in card.children, columns, rows, stacks, grids and
  // detail.blocks (info.parent = the owning block). Returning false skips that block's descendants.
collectSelectables(board: Board) → Map<string, { id: string, tabId: string, kind: 'card'|'list'|'table'|'chips'|'steps'|'node',
                                                 title: string, detail: Detail, tone?: Tone, mono?: boolean }>
  // every item that carries a `detail` (card, list item, table row, chips item, steps item, diagram node), keyed by id.
```

In the normalized model every selectable item has a unique `id` (explicit or auto-assigned) —
auto ids never collide with block ids; items **without** `detail` keep only an id they were given explicitly.

### 3.5 `layout.js`

```js
layoutDiagram(diagram: NormalizedDiagramBlock, options?: {
  measure?: (text: string, fontSize: number, bold?: boolean) => number   // default: width estimator (CJK ≈ 1em, latin ≈ 0.56em)
  maxWidth?: number              // advisory; layout never scales, the renderer fits/scrolls
}) → {
  direction: 'LR'|'RL'|'TB'|'BT', width: number, height: number,
  nodes: { id, x, y, w, h, cx, cy, lines: string[], subLines: string[] }[],      // x/y = top-left
  edges: { id, from, to, path: string, points: {x,y}[], label?: string, labelAt?: {x,y},
           start: {x,y,angle}, end: {x,y,angle}, style, animated, arrow, tone }[]
}
```

Deterministic (same input → same output), no randomness, O(n·e) friendly for 60 nodes / 150 edges,
handles cycles (DFS back-edge reversal for ranking only), self-loops, parallel edges, disconnected components, one node.

## 4. Client contracts (`src/client/board`)

### 4.1 `useBoard()` — what every block component may rely on

```js
const b = useBoard()
b.board // normalized Board
b.tabId // active tab id            b.setTab(id)
b.vars // current variable values  b.setVar(id, value)   b.setVars(patch)
b.scope // vars + { selected, tab, tabIndex } — what expressions see
b.text(v) // → string   interpolate then formatValue (v may be undefined → '')
b.value(v) // → any      typed interpolation (single {{ }} keeps its type)
b.bool(v, fb) // → boolean  b.num(v, fb) → number
b.selected // id of the selected item in the active tab, '' if none
b.isSelected(id) // boolean    b.toggleSelect(id)   b.select(id|null)
b.send(text) // → Promise<{ ok: boolean, error?: string }>   send as the user's next message
b.draft(text) // put text in the composer          b.canSend: boolean
b.reset() // restore initial vars/selection/tab
b.t(key, params) // localized chrome strings (see src/client/chat/locale.js)
b.motion // boolean: animations allowed (board.animate && !prefers-reduced-motion)
b.scheme // 'light' | 'dark'
b.allowHtml // boolean
b.variant // 'live' | 'pinned' | 'inline'
```

The provider pre-scans the normalized board and indexes every detail-capable item
(`card`, `list` items, `table` rows, `chips` items, `steps` items, `diagram` nodes) by id,
so blocks only call `toggleSelect(id)` / `isSelected(id)`; the detail panel reads the index.

`BoardProvider` props: `{ board, host, variant, children }` where

```js
host = {
  sendPrompt(text: string): Promise<{ ok: boolean, error?: string }>,
  draftPrompt(text: string): void,
  t(key: string, params?: object): string,
  scheme?: 'light'|'dark',
  canSend?: boolean,
}
```

Tests pass a fake host. The real host object is built in `src/client/chat/host.js` (lead).

### 4.2 Rendering rules

- `registry.js` exports `BLOCKS` (type → component) and `RenderBlock({ block })`. `RenderBlock` handles
  `when`, wraps each block in `<div class="dbd-block" data-dbd-id data-dbd-type>` (needed by the links overlay
  and tests), isolates failures with an error boundary (a crashing block shows a small inline notice, never blanks the board).
- A block component signature is `function XBlock({ block })` and is **pure of side effects** except through `useBoard()`.
- Every addressable element (card, chip item, list item, table row, step, diagram node) carries `data-dbd-id={id}`.
- Selectable things: `role="button"`, `tabIndex=0`, `aria-pressed`/`aria-selected`, Enter/Space toggles, visible focus ring.
- Never use `dangerouslySetInnerHTML`. Rich text goes through `rich-text.jsx` only.
- Motion: gate every CSS animation behind `.dbd-root[data-motion="on"]`; `prefers-reduced-motion` forces off.
- Do not import anything except `react` (and `react-dom` for portals if truly needed) in `src/client`. No Harness packages.

### 4.3 Styling

- All CSS lives in JS template strings exported from `src/client/styles/*.js` and injected once as a `<style data-plugin="dsh-drawboard">`.
- Class prefix `dbd-`. Tokens on `.dbd-root`:
  ```css
  --dbd-bg: var(--dsw-alias-bg-layer-1, Canvas);
  --dbd-bg2: var(--dsw-alias-bg-layer-2, color-mix(in srgb, CanvasText 4%, Canvas));
  --dbd-fg: var(--dsw-alias-label-primary, CanvasText);
  --dbd-fg2: var(--dsw-alias-label-secondary, color-mix(in srgb, CanvasText 60%, Canvas));
  --dbd-line: var(--dsw-alias-border-l1, color-mix(in srgb, CanvasText 12%, Canvas));
  --dbd-line2: var(--dsw-alias-border-l2, color-mix(in srgb, CanvasText 22%, Canvas));
  --dbd-accent: var(--dsw-alias-brand-primary, #d97757);
  --dbd-ok: var(--dsw-alias-state-success-primary, #2f9e62);
  --dbd-warn: var(--dsw-alias-state-warn-primary, #d99a2b);
  --dbd-err: var(--dsw-alias-state-error-primary, #d4495a);
  --dbd-radius: 10px;
  --dbd-gap-sm: 6px;
  --dbd-gap-md: 12px;
  --dbd-gap-lg: 20px;
  --dbd-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  ```
  Only theme tokens (`--dsw-alias-*`) may be referenced from the host; literal colours exist only for the
  fixed artwork tones (blue/teal/pink/purple/orange) and are always blended with `color-mix(in srgb, <tone> N%, var(--dbd-bg))`.
- Tone: components set `data-tone="blue"` on their root; `.dbd-root [data-tone="blue"] { --tone: … }` defines `--tone`
  (`neutral` → `--dbd-fg2`, `brand` → `--dbd-accent`, `green|amber|red` → ok/warn/err tokens).
  Tinted surfaces use `color-mix(in srgb, var(--tone) 10%, var(--dbd-bg))`.
- Look and feel (reference: a clean "module explorer"): 1 px `--dbd-line` borders, 10 px radius, pale surfaces,
  bold titles, muted secondary text, small monospace accent badges right-aligned on the title row,
  selected items get a 2 px `--tone`/accent border, a bottom detail panel with an accent monospace title and
  right-aligned meta. Tabs: text buttons with an accent underline on the active one.
- Container queries: `.dbd-root { container-type: inline-size }`; collapse `columns`/`side` detail at < 560 px / < 720 px.
- Text: inherit the host font (`font: inherit`); sizes via `em`; line-height ≈ 1.5.

## 5. Host contract (`src/host`)

`index.js` exports `name`, `inject`, `apply(ctx, config)` (plain ESM, **no imports from `@deepseek-ai/*`**):

- registers tool `draw_board` through `ctx.tools.register` with a hand-built definition
  (`name`, `description`, JSON-schema `parameters`, `output { schema, render }`, `execute`);
  with `config.subagents === false` the registration carries `{ when }` (see `src/host/agents.js`),
  which is false for an agent whose session header says `origin: "subagent"`,
- validates with `normalizeBoard` and returns a compact result (see SPEC §12),
- registers the `drawboard` skill (`ctx.skills.register`) from `skill/SKILL.md` when `config.skill !== false`;
  with `config.subagents === false` every subagent also gets a same-name, non-invocable entry on its
  own `agent.ctx` (the skill registry gives a name to the nearest layer), released when that agent is
  disposed and when the plugin scope unloads,
- reads `config` defensively (`allowHtml`, `subagents`, `maxSpecBytes`, `maxBlocks`, `skill`).

## 6. Chat integration (`src/client/chat`)

Three registrations in `apply(ctx)`:

1. `tool.call.toolview`, key `draw_board` — a compact row; shows the live board while the session is
   running (latched: it collapses once the turn ends, because the pinned copy takes over), a skeleton while the
   model is still streaming arguments, and the validation error when the call failed.
2. `conversation.chat.turnTail`, id `drawboard` — pinned boards for the completed turn (newest per board `id`).
3. `uiConversation.events.register` — a turn-scoped definition (`kind: 'drawboard'`) that
   collects `draw_board` calls/results into `turn.data.get('drawboard')` for (2).

User → agent traffic goes through the Client conversation service (`sendSession`, with a local echo)
or `inputActions.insertText` at the captured caret (falling back to `setDraft`); the board itself only
talks to the `host` object of §4.1.

## 7. `html` block bridge protocol

Parent → frame (`window.postMessage(msg, '*')`; the frame has an opaque origin):
`{ drawboard: 1, type: 'theme', scheme, vars }` and `{ drawboard: 1, type: 'init', scheme, vars }`.

Frame → parent (validated: `event.source === iframe.contentWindow`, `msg.drawboard === 1`, known `type`, size caps):
`{ drawboard: 1, type: 'resize', height }`, `{ drawboard: 1, type: 'send', text }`,
`{ drawboard: 1, type: 'draft', text }`, `{ drawboard: 1, type: 'ready' }`, and
`{ drawboard: 1, type: 'open', url }` for user-confirmed external links.

`send` never submits directly: the parent shows an inline confirmation bar under the frame
(Send / Edit / Dismiss). `open` likewise requires a click on a host-rendered Open link button and
uses `noopener,noreferrer`. Rate limits: 1 request / 800 ms, ≤ 20 per frame lifetime, text ≤ 2000 chars.
A second frame `load` is treated as navigation/reload and replaces the widget with a notice.

## 8. Testing & quality bar

- `npm test` runs vitest. Shared/host tests run in Node; client tests start with `// @vitest-environment jsdom`.
- Every module ships tests next to the contract above (happy paths, edge cases, hostile input).
- Fuzz-ish tests for `expr` (garbage, deep nesting, huge strings) and `normalize` (random JSON never throws).
- No snapshot tests of large DOM trees; assert on roles, text, `data-*` attributes and behaviour.
- `npm run build` must stay green; `npm run check:dist` guards the committed bundle.
- Code style: Prettier (`npm run format`), no semicolons, single quotes, JSDoc on exported functions.
- Accessibility baseline: keyboard operable, visible focus, roles/labels, no colour-only meaning for status.
