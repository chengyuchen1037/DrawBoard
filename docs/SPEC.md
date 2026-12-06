# DrawBoard board specification (v1)

This document is the contract between the model-facing tool (`draw_board`), the
validator (`src/shared/normalize.js`) and the renderer (`src/client`). It is also
the public reference for anyone authoring boards by hand or in a prompt.

- A **board** is a JSON object passed as the arguments of one `draw_board` call.
- It is rendered inline in the conversation as a themed, interactive card.
- Everything is **data**: there is no code execution except the optional,
  sandboxed `html` block (see [html](#html)).
- Authoring is **forgiving**: unknown fields are dropped with a warning, bad
  values fall back to defaults, and only structural problems that make a block
  meaningless are errors. An error rejects the call with an actionable message
  so the model can fix and retry.

Conventions used below: `T?` is optional, `T|U` is a union, `"a"|"b"` are
literal strings, `expr` means "string that may contain `{{ … }}`" (see
[Expressions](#expressions)), `Tone` is defined in [Tones](#tones).

---

## 1. Board

Top-level arguments of `draw_board`.

| Field      | Type                               | Default    | Notes                                                                                                                                           |
| ---------- | ---------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`       | string `[A-Za-z0-9_.:-]{1,64}`     | —          | Stable board id. A later call with the same `id` **in the same turn** replaces the earlier board in the pinned display (the newest wins).       |
| `title`    | string ≤ 120                       | —          | Header title.                                                                                                                                   |
| `subtitle` | string ≤ 160                       | —          | Header meta, right-aligned, monospace (version, status, …).                                                                                     |
| `icon`     | string                             | —          | Emoji (≤ 4 chars) or a named [icon](#icons) shown before the title.                                                                             |
| `accent`   | `Tone`                             | `"brand"`  | Selection ring, active-tab underline, detail title.                                                                                             |
| `tabs`     | `Tab[]` (1–12)                     | —          | Tabbed board. Wins over `blocks`.                                                                                                               |
| `blocks`   | `Block[]`                          | —          | Single-view board (no tab bar). Ignored (with a warning) when `tabs` is non-empty. One of `tabs`/`blocks` is required.                          |
| `links`    | `Link[]`                           | `[]`       | Links for the single view (`blocks`). Tabs carry their own `links`.                                                                             |
| `state`    | `Record<string, Scalar\|string[]>` | `{}`       | Initial values for variables used by controls and `{{ expr }}`. `Scalar = string\|number\|boolean`.                                             |
| `detail`   | `"bottom"\|"side"\|"inline"`       | `"bottom"` | Where the selection [detail](#detail) appears. `side` needs ≥ 720 px of board width (falls back to `bottom`). `inline` expands inside the card. |
| `height`   | integer 120–1200                   | —          | Max body height in px; the body scrolls beyond it. Default: grow to fit.                                                                        |
| `footer`   | string ≤ 240                       | —          | Small muted note under the board.                                                                                                               |
| `animate`  | boolean                            | `true`     | `false` disables entrance, link and pulse animations (reduced-motion users never get them).                                                     |

### Tab

| Field      | Type        | Default  | Notes                                                          |
| ---------- | ----------- | -------- | -------------------------------------------------------------- |
| `id`       | string      | `tab<n>` | Unique; usable as `{{ tab }}` in expressions.                  |
| `label`    | string 1–40 | required | Tab title.                                                     |
| `icon`     | string      | —        | Emoji or named icon.                                           |
| `blocks`   | `Block[]`   | required | Content (≥ 1 block).                                           |
| `links`    | `Link[]`    | `[]`     | Arrows between blocks that have an `id` (see [Links](#links)). |
| `selected` | string      | —        | Id of the item selected initially.                             |

---

## 2. Common block fields

Every block is an object with a `type`. These fields are accepted by **all** blocks:

| Field  | Type          | Notes                                                                                                                                 |
| ------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `type` | string        | **Required.** One of the block types below.                                                                                           |
| `id`   | string        | Unique in the board (`[A-Za-z0-9_.:-]{1,64}`). Needed for `links`, `select`, and controls. Auto-assigned (`b1`, `b2`, …) when absent. |
| `when` | boolean\|expr | Hidden while falsy. Evaluated against the current variables.                                                                          |
| `grow` | number 0–12   | Flex weight inside a `row` (default 1).                                                                                               |
| `span` | integer 1–6   | Column span inside a `grid`.                                                                                                          |

### Tones

`Tone` is one of: `"neutral"`, `"brand"`, `"blue"`, `"teal"`, `"green"`, `"amber"`,
`"orange"`, `"red"`, `"pink"`, `"purple"`. `green`/`amber`/`red`/`brand`/`neutral`
follow the host theme tokens; the other hues are fixed artwork colours tinted to
the current light/dark background. Unknown tones fall back to `neutral` (warning).

Semantic aliases accepted wherever a `Tone` is: `"ok"`→`green`, `"warn"`→`amber`,
`"error"`/`"danger"`→`red`, `"info"`→`blue`, `"muted"`→`neutral`, `"accent"`→board accent.

### Icons

`icon` accepts an emoji (≤ 4 characters, rendered as text) or a built-in name:
`server`, `db`, `cloud`, `user`, `users`, `gear`, `bolt`, `lock`, `key`, `box`,
`cpu`, `gpu`, `globe`, `file`, `folder`, `terminal`, `chart`, `check`, `alert`,
`info`, `arrow`, `queue`, `api`, `shield`, `clock`, `search`, `code`, `mail`.
Unknown names render nothing (warning).

---

## 3. Layout blocks

### `stack`

Vertical stack.
`{ type:"stack", children: Block[], gap?: "sm"|"md"|"lg", align?: "start"|"center"|"end"|"stretch" }`
Defaults: `gap:"md"`, `align:"stretch"`. `children` 1–40.

### `row`

Horizontal flow; children share the width by `grow` and wrap under ~160 px.
`{ type:"row", children: Block[], gap?, align?: "start"|"center"|"end"|"stretch", justify?: "start"|"center"|"end"|"between", wrap?: boolean }`
Defaults: `gap:"md"`, `align:"stretch"`, `justify:"start"`, `wrap:true`. `children` 1–24.

### `grid`

`{ type:"grid", children: Block[], cols?: 1..6|"auto", min?: integer 120–600, gap? }`
Defaults: `cols:"auto"` (as many columns as fit `min`, default `min:200`), `gap:"md"`. `children` 1–60.

### `columns`

Independent vertical stacks side by side, top-aligned. This is the natural shape for
architecture diagrams (client → server → workers). Collapses to one column under
~560 px board width.
`{ type:"columns", columns: Block[][], weights?: number[], gap? }`
`columns` 1–6 lists (each 1–30 blocks). `weights`: one positive number (0.2–10) per
column, default all `1`. Missing/extra weights are ignored with a warning.

---

## 4. `card`

The workhorse: a titled container that can nest, be selected, and show status.

```jsonc
{
  "type": "card",
  "id": "server",
  "title": "server.py",
  "subtitle": "protocol & async JobStore",
  "text": "Slim schema (5.4k chars) · 150 s blocking cap",
  "icon": "api",
  "badge": "stdio",
  "tone": "blue",
  "status": "ok",
  "children": [/* nested blocks, e.g. more cards */],
  "detail": { "title": "src/…/server.py", "meta": "530 lines", "text": "Markdown…" },
  "selected": true,
}
```

| Field         | Type                                             | Default   | Notes                                                                                  |
| ------------- | ------------------------------------------------ | --------- | -------------------------------------------------------------------------------------- |
| `title`       | expr ≤ 120                                       | —         | Bold title.                                                                            |
| `subtitle`    | expr ≤ 200                                       | —         | Muted line under the title.                                                            |
| `text`        | expr ≤ 2000 (rich text)                          | —         | Body text ([rich text](#rich-text)).                                                   |
| `icon`        | string                                           | —         | Emoji or named icon before the title.                                                  |
| `badge`       | expr ≤ 40                                        | —         | Small monospace label right-aligned on the title line (`"~2.0 GB GPU"`, `"stdio"`).    |
| `badgeTone`   | `Tone`                                           | `tone`    | Colour of the badge.                                                                   |
| `tone`        | `Tone`                                           | `neutral` | Tints border/background; also the selection colour when set.                           |
| `status`      | `"ok"\|"warn"\|"error"\|"running"\|"idle"`\|expr | —         | Dot before the title; `running` pulses.                                                |
| `children`    | `Block[]` (≤ 24)                                 | `[]`      | Nested blocks, stacked.                                                                |
| `detail`      | [Detail](#detail)                                | —         | Makes the card **selectable**.                                                         |
| `selected`    | boolean                                          | `false`   | Initially selected (needs `detail`). At most one item is selected at a time.           |
| `highlight`   | boolean\|expr                                    | `false`   | Emphasis ring (not a selection) — drive it with variables for step-through animations. |
| `pulse`       | boolean\|expr                                    | `false`   | Slow glow (live/attention). No effect with `animate:false` or reduced motion.          |
| `mono`        | boolean                                          | `false`   | Title in monospace (file names, identifiers).                                          |
| `compact`     | boolean                                          | `false`   | Tighter padding.                                                                       |
| `collapsible` | boolean                                          | `false`   | Header toggles the children.                                                           |
| `open`        | boolean                                          | `true`    | Initial state when `collapsible`.                                                      |

### Detail

`detail` is a string (rich text) or an object:

```ts
type Detail =
  | string
  | {
      title?: expr // defaults to the owner's title/label
      meta?: expr // right-aligned monospace (counts, timings, paths)
      text?: expr // rich text
      blocks?: Block[] // any blocks (≤ 20) — tables, code, stats, actions…
    }
```

Blocks that accept `detail` make themselves selectable: `card`, `list` items,
`table` rows, `chips` items, `steps` items, `diagram` nodes. Clicking (or Enter/Space)
selects; clicking again deselects. The detail panel shows the selected item's
detail at the position given by the board's `detail` option and the
`selected` variable holds its id. If a tab has selectable items but nothing is
selected the panel shows a localized hint.

---

## 5. Content blocks

All text fields are `expr` and, unless marked **plain**, render [rich text](#rich-text).

### `text`

`{ type:"text", text, size?: "sm"|"md"|"lg", tone?, align?: "start"|"center"|"end", muted?: boolean, mono?: boolean }` — `text` ≤ 8000.

### `heading`

`{ type:"heading", text (plain ≤ 160), level?: 1|2|3, icon?, badge? }` — default level 2.

### `kv`

Key/value rows. `{ type:"kv", items: {k, v, tone?, mono?}[] | Record<string, Scalar>, cols?: 1|2|3 }` — ≤ 60 items, default `cols:1`. `k` plain, `v` rich inline.

### `list`

`{ type:"list", items: (string | {text, icon?, tone?, detail?, id?})[], ordered?: boolean, dense?: boolean }` — ≤ 60 items.

### `table`

```jsonc
{
  "type": "table",
  "columns": ["Module", { "label": "Load", "align": "end", "mono": true }],
  "rows": [
    ["server.py", "530"],
    { "cells": ["pipeline.py", "812"], "detail": "…", "tone": "amber" },
  ],
  "dense": false,
  "striped": true,
  "sortable": false,
}
```

`columns`: strings or `{key?, label, align?: "start"|"center"|"end", width?: number|string, mono?: boolean, tone?}`. `rows`: arrays of cells, objects keyed by column `key`, or `{cells, detail?, tone?, id?}`. Cells: string (rich inline), number, boolean, null. ≤ 200 rows × 20 columns. `sortable:true` lets users click headers (numeric-aware).

### `code`

`{ type:"code", code, lang?, title?, wrap?: boolean, maxHeight?: integer 80–800, copy?: boolean }` — `code` plain ≤ 20000. `copy` defaults to `true`.

### `stats`

`{ type:"stats", items: {label, value, unit?, delta?, tone?, hint?, icon?, spark?: number[]}[] }` — 1–12 items. `value`/`delta`: string|number|expr. `delta` starting with `+` is shown positive, `-`/`−` negative (tone overrides). `spark`: ≤ 40 numbers drawn as a sparkline.

### `progress`

`{ type:"progress", label?, value: number|expr, max?: number, tone?, variant?: "bar"|"ring"|"segments", segments?: integer 3–20, format?: "percent"|"value"|"fraction", animated?: boolean, hint? }` — default `max:100`, `format:"percent"`.

### `chips`

`{ type:"chips", items: (string | {label, tone?, icon?, detail?, id?, set?: Record<string, Scalar>})[] }` — ≤ 60. Items with `detail` select; items with `set` write variables on click.

### `callout`

`{ type:"callout", text, title?, tone?: "info"|"success"|"warn"|"error"|"tip"|"neutral", icon? }` — default `info`.

### `divider`

`{ type:"divider", label? }`

### `steps`

```jsonc
{
  "type": "steps",
  "current": "{{ step }}",
  "items": [
    { "title": "Clean text" },
    { "title": "Lexicon", "text": "…" },
    { "title": "ASR check", "status": "error" },
  ],
}
```

`items`: 1–24 of `{ title, text?, status?: "done"|"active"|"todo"|"error", icon?, badge?, detail?, id? }`.
`current` (integer|expr, 0-based) derives statuses: index < current → `done`, == → `active`, > → `todo`; an explicit item `status` always wins. `orientation?: "horizontal"|"vertical"` (default: horizontal when ≤ 6 items).

### `player`

A variable driven by play/pause/step/scrub controls: the foundation of step-through animations.
`{ type:"player", id (required), max (required, integer ≥ 1), min?: integer, step?: integer, value?: integer, interval?: integer 300–10000 ms, autoplay?: boolean, loop?: boolean, label?: expr }`
Defaults: `min:0`, `step:1`, `value:min`, `interval:1200`, `autoplay:false`, `loop:true`.
`label` example: `"Step {{ phase + 1 }} of 5"`. Autoplay never runs under reduced motion.
Other blocks react through `{{ phase }}` in `when`, `highlight`, `status`, `steps.current`, text, …

### `chart`

```jsonc
{
  "type": "chart",
  "kind": "bar",
  "title": "Latency (ms)",
  "labels": ["p50", "p90", "p99"],
  "series": [
    { "name": "before", "data": [120, 340, 900] },
    { "name": "after", "data": [80, 150, "{{ target }}"], "tone": "green" },
  ],
}
```

`kind`: `"bar"|"hbar"|"line"|"area"|"pie"|"donut"`. `labels` ≤ 100 strings. `series` 1–8 of `{ name?, data: (number|expr)[] (≤ 200), tone? }`. Options: `title`, `unit`, `stacked`, `legend` (default true when > 1 series or pie), `grid` (default true), `smooth`, `height` (integer 80–400, default 180). pie/donut use `labels` + the first series.

### `diagram`

Auto-laid-out node–link graph (flowcharts, pipelines, state machines, service maps).

```jsonc
{
  "type": "diagram",
  "direction": "LR",
  "nodes": [
    { "id": "api", "label": "API", "sub": "FastAPI", "icon": "api", "tone": "blue", "detail": "…" },
    { "id": "q", "label": "Queue", "shape": "pill" },
    { "id": "w", "label": "Worker", "shape": "db" },
  ],
  "edges": [
    { "from": "api", "to": "q", "label": "enqueue", "animated": true },
    { "from": "q", "to": "w", "style": "dashed" },
  ],
}
```

- `direction`: `"LR"|"RL"|"TB"|"BT"`, default `"LR"`.
- Node: `{ id (required, unique), label (plain ≤ 60), sub? (plain ≤ 80), icon?, shape?: "box"|"round"|"pill"|"circle"|"diamond"|"db", tone?, badge?, status?, detail?, highlight?, pulse? }`. ≤ 60 nodes.
- Edge: `{ from, to, label?, style?: "solid"|"dashed"|"dotted", animated?: boolean, arrow?: "end"|"both"|"none", tone? }`. Endpoints must exist. ≤ 150 edges. Cycles and self-loops are supported.
- Options: `nodeGap?`, `rankGap?` (px, sane clamps), `curve?: "smooth"|"straight"|"orthogonal"` (default `smooth`), `height?` (px cap; the diagram scrolls/scales).
- Layout is computed by `src/shared/layout.js` (layered / Sugiyama-style): no coordinates are ever authored.

### `html`

Model-authored markup in a **sandboxed frame** — the escape hatch for custom
animation, simulations or canvases the declarative blocks cannot express. The frame is **not
network-isolated** (see the CSP below), so the block is off by default.
`{ type:"html", html (≤ 60000), title?, height?: integer 60–800, autoHeight?: boolean }`
Defaults: `height:240`, `autoHeight:true` (grows to the content, capped at 800).
Off by default: rejected unless the plugin is configured with `allowHtml: true`.

Execution environment (enforced by the renderer, documented for authors):

- `<iframe sandbox="allow-scripts">` (opaque origin: no cookies, storage, parent DOM).
- CSP: `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'`. The CSP blocks `fetch`/XHR, external scripts, styles, fonts, images and media, forms and subframes. **It does not make the frame network-less:** a CSP cannot restrict navigation, so a script in the frame can still navigate itself to a URL that carries data, open a WebRTC connection or trigger `dns-prefetch`, none of which needs a click. That is why `html` is off unless the operator sets `allowHtml: true`, and should only be enabled for trusted input.
- CSS variables mirror the host theme: `--db-bg`, `--db-bg2`, `--db-fg`, `--db-fg2`, `--db-line`, `--db-accent`, `--db-ok`, `--db-warn`, `--db-err`, `--db-font`, `--db-mono`, plus `color-scheme`. A tiny base stylesheet styles bare elements (`body`, `h1–h4`, `p`, `button`, `input`, `table`, `code`) to match; authors may override anything.
- Global `drawboard` object:
  - `drawboard.send(text)` — ask to send `text` as the user's next message. **The host shows an inline confirmation (Send / Edit / Dismiss)**; widgets can never auto-submit. Rate-limited.
  - `drawboard.draft(text)` — put `text` in the composer **without a confirmation** (the user still has to press Send).
  - `drawboard.theme` — `{ scheme: "light"|"dark", vars: {...} }`; `drawboard.onTheme(fn)` fires on changes.
  - `drawboard.resize(px)` — force a height (normally automatic).
- Host ⇄ frame protocol: `postMessage` with `{ drawboard: 1, type, … }` messages, validated by `event.source === iframe.contentWindow`. See `docs/ARCHITECTURE.md`.

---

## 6. Controls and state

Controls declare **variables** named by their `id` and write them as the user interacts.
Variables feed [expressions](#expressions) everywhere, and `actions` can send them back.
A control's `id` is **required** and must be a valid variable name — `[A-Za-z_][A-Za-z0-9_]{0,63}`
(no dashes or dots), unique across the board, and not `selected`/`tab`/`tabIndex`. Keys of the
board `state` object follow the same rule (invalid keys are dropped with a warning).

| Block    | Fields                                                                                                                                             | Variable value                       |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `slider` | `{ id, label?, min?: 0, max?: 100, step?: 1, value?, unit?, format?: "number"\|"percent"\|"fixed1"\|"fixed2", hint?, marks?: number[] }`           | number                               |
| `toggle` | `{ id, label?, value?: false, hint? }`                                                                                                             | boolean                              |
| `choice` | `{ id, label?, options: (string \| {value, label?, hint?, icon?, tone?})[] (1–24), multiple?, variant?: "pills"\|"cards"\|"radio", value?, max? }` | string (or string[] when `multiple`) |
| `input`  | `{ id, label?, placeholder?, value?, multiline?, rows?: 2–12, maxLength?: ≤ 2000, kind?: "text"\|"number" }`                                       | string (number for `kind:"number"`)  |
| `player` | see [player](#player)                                                                                                                              | integer                              |

Initial value precedence: block `value` → board `state[id]` → type default (0 / `min` / false / first option for single `choice` / `""`).

### `actions`

Buttons — the main way a board talks back.

```jsonc
{
  "type": "actions",
  "align": "end",
  "items": [
    {
      "label": "Use blue/green",
      "primary": true,
      "send": "Deploy {{ env }} with a blue/green rollout, {{ replicas }} replicas.",
    },
    { "label": "Edit first", "draft": "Deploy {{ env }} but " },
    { "label": "Reset", "set": { "replicas": 3 }, "tone": "neutral" },
    { "label": "Show server", "select": "server" },
  ],
}
```

Action: `{ label (plain ≤ 60), send?: expr ≤ 2000, draft?: expr ≤ 2000, set?: Record<string, Scalar|expr>, select?: string, tone?: "primary"|"neutral"|"danger"|"success", icon?, primary?: boolean, confirm?: expr, disabled?: boolean|expr, hint?: plain }`.
At least one of `send`, `draft`, `set`, `select` is required. When several are present they run in that
order's reverse: `set`, then `select`, then `draft`/`send`.

- `send` → the text becomes **the user's next message** (queued if the agent is busy), but only after the user confirms: clicking first opens an inline confirm / cancel step that shows the exact text ("Sends: …"), and Cancel or Escape sends nothing. The user then sees it in the transcript exactly as sent; the button tooltip shows the text too.
- `draft` → the text is put into the composer for editing.
- `set` / `select` → purely local (no message).
- `confirm` → text shown in that inline confirm / cancel step. With `send`, it appears above the text that will be sent, never instead of it, and an empty `confirm` does not skip the step; without `send` it is the only text the step shows.
- Tool result text tells the model that actions arrive as user messages, so it can end its turn after drawing a decision board.

### Selection variables (read-only)

`selected` (id of the selected item in the active tab or `""`), `tab` (active tab id), `tabIndex`.

---

## 7. Links

Arrows between blocks that have an `id` (cards, chips, …), drawn over the tab by measuring the laid-out DOM.
`links: { from: id, to: id, label?, style?: "solid"|"dashed"|"dotted", animated?: boolean, arrow?: "end"|"both"|"none", tone?, curve?: "smooth"|"straight" }[]` — ≤ 80 per tab.
Links whose endpoint is missing or hidden (`when`) are skipped silently at render time
(validation warns about unknown ids). `animated` draws moving dashes along the link (disabled by `animate:false`/reduced motion).

---

## 8. Expressions

Strings may embed `{{ expression }}`. If a value is exactly one `{{ … }}` it keeps its
type (number/boolean/string/array); otherwise the result is text.

```
"{{ replicas * price }} USD"          → "180 USD"
"{{ fixed(load / cap * 100, 1) }}%"   → "62.5%"
"{{ env == 'prod' ? 'careful' : 'ok' }}"
```

**Language** (JS-like subset; no statements, no assignment, no property access, no `eval`):

- literals: numbers, `'single'`/`"double"` strings, `true`, `false`, `null`
- identifiers: variables from `state`/controls/`player`, plus `selected`, `tab`, `tabIndex`
- operators: `+ - * / % **`, comparisons `< <= > >=`, `== !=` (numeric-aware loose equality), `=== !==`, `&& || ??`, unary `! - +`, ternary `?:`, parentheses
- functions (whitelist):
  - math: `abs ceil floor round sqrt pow exp log log2 log10 sin cos tan min max clamp(x,lo,hi) sign hypot`
  - format: `fixed(x, digits=0)` `pct(x, digits=0)` (x·100 + `%`) `si(x, digits=1)` (1.2k / 3.4M) `bytes(x, digits=1)` (KiB/MiB…) `dur(seconds)` (`1m 05s`) `num(x)` `str(x)`
  - text/array: `len upper lower trim includes(x, y) startsWith endsWith join(arr, sep=", ") replace(s, from, to) sum(...) avg(...) count(arr)`
  - logic: `if(cond, a, b)`
- limits: ≤ 400 chars, ≤ 200 AST nodes, depth ≤ 24. Division by zero → `Infinity`/`NaN` → shown as `—`.
- Errors never throw at render time: a failed expression evaluates to `undefined` and displays as `—`.
  The validator reports syntax errors and unknown identifiers as **warnings**.
- Number display: finite numbers print with up to 6 significant decimals, no exponent below 1e21.

Which props are reactive: every `expr`-typed text field, plus the dynamic-typed fields
`when`, `highlight`, `pulse`, `status`, `disabled`, `steps.current`, `progress.value`,
`stats.value|delta`, `chart.series[].data[]`, `action.set` values.

---

## 9. Rich text

A deliberately small Markdown subset rendered as React elements (never `innerHTML`):

- Blocks: paragraphs (blank-line separated; a single newline is a line break), `#`/`##`/`###` headings, `-`/`*` and `1.` lists, `> ` quotes, fenced ``` code, `---` rule.
- A heading line longer than 200 characters (JavaScript `line.length`, so the `#` and any whitespace count) is read as an ordinary paragraph line: the pattern that matches a heading backtracks cubically on a long run of whitespace, so it is not run on longer lines.
- Inline: `**bold**`, `*italic*` / `_italic_`, `` `code` ``, `~~strike~~`, `[text](https://…)` (http/https/mailto only; opens in a new tab with `rel="noopener noreferrer"`), plus raw emoji.
- Everything else is literal text. HTML tags are shown as text.

---

## 10. Limits and validation

| Limit                                       | Default                                          |
| ------------------------------------------- | ------------------------------------------------ |
| Spec size (JSON bytes)                      | 262 144 (`maxSpecBytes`)                         |
| Total blocks (incl. nested, nodes excluded) | 600 (`maxBlocks`)                                |
| Nesting depth                               | 8                                                |
| Tabs                                        | 12                                               |
| String fields                               | clipped to the per-field maximum above (warning) |

Issue levels:

- **error** — the call is rejected: missing `tabs`/`blocks`, a block without a valid `type`, a `columns`
  block with no columns, duplicate `id`s, a `link`/`edge` that references nothing **and** leaves
  no valid element, an invalid `html` block when `allowHtml:false`, limits exceeded, an expression
  that fails to _parse_ inside a field that cannot degrade.
- **warn** — rendered anyway: unknown fields/tones/icons dropped, clipped strings, unknown variable
  names, edges/links to missing ids (edge skipped), weights mismatch, etc.

Every issue carries a JSON-path-like location (`tabs[1].blocks[3].items[0]`), a message, and a hint.
The tool result returns the first 12 errors (call rejected) or warnings (call accepted).

---

## 11. Normalized model

`normalizeBoard(raw, options)` (src/shared/normalize.js) returns
`{ board, issues, stats }`; `board` is `null` iff there is any `error` issue.

- Every block has `type` and a unique `id` (assigned `b1…` when absent), `_path` (string location).
- Defaults from this document are applied; enums are validated; strings clipped.
- Shorthands are expanded: `detail: "text"` → `{ text }`; `list.items: ["a"]` → `[{ text: "a" }]`;
  `chips.items`, `choice.options`, `table.columns/rows`, `kv.items` (object form) → object arrays;
  tone aliases → canonical tones; `tabs` always exists (a `blocks`-only board becomes one tab with
  `hidden: true`, `label: ""`).
- Dynamic fields keep their original strings; the renderer evaluates them through
  `useBoard()` helpers.
- Unknown fields are dropped.

Full field-level typedefs live in `src/shared/types.js` (JSDoc).

```ts
type Board = {
  v: 1
  id?: string
  title?: string
  subtitle?: string
  icon?: string
  accent: Tone
  detail: 'bottom' | 'side' | 'inline'
  height?: number
  footer?: string
  animate: boolean
  state: Record<string, Scalar | string[]>
  tabs: Tab[] // ≥ 1
}
type Tab = {
  id: string
  label: string
  icon?: string
  hidden: boolean
  blocks: Block[]
  links: Link[]
  selected?: string
}
```

---

## 12. Tool contract

- Tool name: **`draw_board`**. Arguments: the Board above. Result (text for the model):
  `Board "<title>" displayed (<n> tabs, <m> blocks, <k> diagram nodes, <a> actions, <l> links). Actions the user presses arrive as their next message. Warnings: …`
- Failed validation → tool error listing issues so the model can correct the spec and call again.
- The renderer reads the call arguments directly from the session log, so boards replay
  identically after reload, fork or export; no extra events are written.
