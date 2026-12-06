---
name: drawboard
description: >-
  Build interactive boards with the draw_board tool: tabbed layouts, clickable architecture cards with
  detail panels, auto-laid-out diagrams with animated links, dashboards, calculators driven by live
  {{formulas}}, step-through animations, forms, and buttons that message the agent back. Load it before
  building anything beyond a simple board, for the block reference, recipes and common mistakes.
---

# DrawBoard — interactive boards in the chat

`draw_board` renders a **board** (JSON) inline in the conversation, themed to the host and pinned under your answer. The user can switch tabs, click cards to read details, drag sliders, press buttons. Boards are **data**: you never write markup, except in the optional sandboxed `html` block.

## When to use it — and when not

Use a board when something is easier to **explore** than to read: architectures and module maps, pipelines, comparisons, dashboards, plans with options, calculators, decisions the user must make, step-by-step explanations.
Skip it for short answers, plain lists, or anything prose handles well. One board per idea. Do not restate a board's content in prose afterwards.

## Mental model

```
board ─ tabs[] ─ blocks[]        (or just blocks[] for a single view)
          card ⊃ children (cards nest) · detail → makes it selectable → bottom detail panel
          links[]  arrows between block ids          state{}  variables for controls + {{expr}}
          actions  buttons whose `send` text arrives as the USER'S NEXT MESSAGE
```

Board fields: `title`, `subtitle` (mono, right), `icon` (emoji or name), `accent` (tone), `tabs` | `blocks`, `links` (single view), `state`, `detail` (`bottom`|`side`|`inline`), `height` (px, scrolls), `footer`, `animate` (false = no motion), `id` (same id again in one turn replaces the board).
Tab: `{ label, id?, icon?, blocks, links?, selected? }`.

Common block fields: `type` (required), `id` (needed for links/selection/controls), `when` (hidden while falsy), `grow` (in a row), `span` (in a grid).
Tones: `neutral brand blue teal green amber orange red pink purple` (aliases `ok warn error info muted accent`).
Icons: emoji or `server db cloud user users gear bolt lock key box cpu gpu globe file folder terminal chart check alert info arrow queue api shield clock search code mail`.

## Blocks

**Layout** — `stack {children, gap, align}` · `row {children, gap, align, justify, wrap}` (children share width by `grow`) · `grid {children, cols|"auto", min, gap}` · `columns {columns: Block[][], weights?, gap}` — independent vertical stacks side by side (the natural shape for architectures; collapses on narrow widths).

**card** — the workhorse: `title, subtitle, text, icon, badge, badgeTone, tone, status (ok|warn|error|running|idle), children, detail, selected, highlight, pulse, mono, compact, collapsible, open`. `badge` = small mono label top-right (`"~2 GB GPU"`, `"stdio"`). `detail` = string or `{title?, meta?, text?, blocks?}` — **a card is selectable only if it has `detail`**.

**Content** — `text {text, size, tone, align, muted, mono}` · `heading {text, level, icon, badge}` · `kv {items:[{k,v}] | {k:v}, cols}` · `list {items:[str|{text,icon,tone,detail}], ordered, dense}` · `table {columns:[str|{label,align,mono,width}], rows:[[…]|{cells,detail,tone}], striped, dense, sortable}` · `code {code, lang, title, wrap, maxHeight}` · `callout {text, title, tone: info|success|warn|error|tip|neutral}` · `chips {items:[str|{label,tone,detail,set}]}` · `divider {label}`.
Text fields accept light Markdown: `**bold**`, `*italic*`, `` `code` ``, `~~strike~~`, `[text](https://…)`, `-` lists, `#` headings, fenced code.

**Data** — `stats {items:[{label,value,unit,delta,tone,hint,icon,spark:[n…]}]}` · `progress {label, value, max, variant: bar|ring|segments, format: percent|value|fraction, tone}` · `steps {items:[{title,text,status,detail}], current, orientation}` · `chart {kind: bar|hbar|line|area|pie|donut, labels, series:[{name,data,tone}], title, unit, stacked, smooth, height}` · `diagram {direction: LR|RL|TB|BT, nodes:[{id,label,sub,icon,shape,tone,badge,status,detail}], edges:[{from,to,label,style,animated,arrow}]}` — **no coordinates, ever**; layout is automatic. Node shapes: `box round pill circle diamond db`.

**Controls** (each declares a variable named by its `id`) — `slider {id,label,min,max,step,value,unit,format,marks}` · `toggle {id,label,value}` · `choice {id,label,options:[str|{value,label,hint,icon}],multiple,variant: pills|cards|radio}` · `input {id,label,placeholder,multiline,kind: text|number}` · `player {id,max,min,step,interval,autoplay,loop,label}` (play/pause/scrub; drives step-through animations).

**actions** — `{items:[{label, send?, draft?, set?, select?, confirm?, primary?, tone?, disabled?}], align}`. `send` posts the text as the user's next message once the user has read it in an inline confirmation step (a `confirm` message of yours is shown above that text, never instead of it, so add one only when it helps); `draft` puts it in their composer; `set` writes variables; `select` selects an item id.

**html** (off unless the operator enabled it; otherwise the tool rejects it, so use declarative blocks) — `{html, title?, height?}`: custom HTML/CSS/JS in a sandboxed frame whose CSP blocks `fetch` and external scripts, fonts, images, forms and subframes (use inline code and `data:` URLs). The frame is **not** network-isolated, so never put conversation or user data into a URL, navigation or other outbound request. Page helpers: `drawboard.send(text)` (the user must confirm) / `drawboard.draft(text)` (fills the composer without asking), `drawboard.theme`, CSS variables `--db-bg --db-fg --db-accent …`. Use it only when no declarative block fits (canvas animations, simulations).

## Links, state, expressions

- `links: [{from, to, label?, style: solid|dashed|dotted, animated?}]` connect **blocks that have an `id`** (cards, chips…) inside a tab. For graphs prefer a `diagram`.
- `state: {replicas: 3}` seeds variables; controls write them; `selected`, `tab`, `tabIndex` are built in.
- Any text, plus `when`, `highlight`, `pulse`, `status`, `disabled`, `steps.current`, `progress.value`, `stats.value|delta`, `chart.series[].data[]` and `set` values may contain `{{ expression }}`. A lone `{{ … }}` keeps its type. Escape a literal with `\{{`.
- Expression language (JS-like subset): numbers, strings, `+ - * / % **`, comparisons, `&& || ?? !`, `a ? b : c`; functions `abs ceil floor round(x,d) sqrt pow min max clamp sign`, `fixed(x,d) pct(x,d) si(x) bytes(x) dur(s)`, `len upper lower trim includes startsWith endsWith join replace sum avg count if`. No property access, no assignment. Errors show `—`, never crash.

## Recipes (adapt, don't paste blindly)

**1 · Architecture explorer** — columns of nested, selectable cards, links, detail panel:

```json
{
  "title": "Request pipeline",
  "subtitle": "v1.4 · 3 services",
  "tabs": [
    {
      "label": "Architecture",
      "blocks": [
        {
          "type": "columns",
          "weights": [1, 1.4, 1],
          "columns": [
            [
              {
                "type": "card",
                "id": "client",
                "title": "Web client",
                "badge": "HTTPS",
                "text": "Browser and mobile",
                "detail": "Sends signed requests and retries with backoff."
              }
            ],
            [
              {
                "type": "card",
                "id": "api",
                "title": "API gateway",
                "badge": "Go",
                "tone": "blue",
                "selected": true,
                "detail": {
                  "title": "API gateway",
                  "meta": "12k req/s",
                  "text": "Stateless, scales horizontally.\n\n- terminates TLS\n- rate limits per key"
                },
                "children": [
                  {
                    "type": "card",
                    "id": "auth",
                    "title": "auth.go",
                    "text": "JWT verification",
                    "mono": true,
                    "compact": true,
                    "detail": "Verifies tokens in about 2 ms."
                  },
                  {
                    "type": "card",
                    "id": "router",
                    "title": "router.go",
                    "text": "path to service",
                    "mono": true,
                    "compact": true,
                    "detail": "Static routing table."
                  }
                ]
              }
            ],
            [
              {
                "type": "card",
                "id": "db",
                "title": "Postgres",
                "badge": "~2 GB",
                "tone": "green",
                "detail": "Primary plus two replicas."
              }
            ]
          ]
        }
      ],
      "links": [
        { "from": "client", "to": "api", "label": "HTTPS", "animated": true },
        { "from": "api", "to": "db", "style": "dashed" }
      ]
    },
    {
      "label": "Ops",
      "blocks": [
        {
          "type": "stats",
          "items": [
            { "label": "Uptime", "value": "99.98", "unit": "%" },
            { "label": "p99", "value": 182, "unit": "ms", "delta": "-12%" }
          ]
        }
      ]
    }
  ]
}
```

**2 · Dashboard** — `stats` + `progress` + `chart` + sortable `table`:

```json
{
  "title": "Service health",
  "blocks": [
    {
      "type": "stats",
      "items": [
        {
          "label": "Requests",
          "value": "12.4k",
          "unit": "/min",
          "delta": "+8%",
          "spark": [4, 6, 5, 8, 9, 12]
        },
        { "label": "Errors", "value": "0.2%", "tone": "green" }
      ]
    },
    { "type": "progress", "label": "Disk", "value": 72, "tone": "amber" },
    {
      "type": "chart",
      "kind": "line",
      "title": "Latency (ms)",
      "labels": ["Mon", "Tue", "Wed", "Thu"],
      "series": [
        { "name": "p50", "data": [80, 76, 90, 70] },
        { "name": "p99", "data": [210, 190, 240, 182], "tone": "amber" }
      ]
    },
    {
      "type": "table",
      "sortable": true,
      "columns": ["Service", { "label": "Load", "align": "end", "mono": true }],
      "rows": [
        ["api", "62%"],
        ["worker", "41%"]
      ]
    }
  ]
}
```

**3 · Calculator** — controls feed formulas:

```json
{
  "title": "Capacity planner",
  "state": { "replicas": 3, "rps": 200, "env": "prod" },
  "blocks": [
    { "type": "slider", "id": "replicas", "label": "Replicas", "min": 1, "max": 12 },
    {
      "type": "slider",
      "id": "rps",
      "label": "Requests per second",
      "min": 50,
      "max": 1000,
      "step": 50
    },
    {
      "type": "choice",
      "id": "env",
      "label": "Environment",
      "options": ["dev", "staging", "prod"]
    },
    {
      "type": "stats",
      "items": [
        { "label": "Load per replica", "value": "{{ fixed(rps / replicas, 1) }}", "unit": "rps" },
        { "label": "Monthly cost", "value": "${{ replicas * (env == 'prod' ? 90 : 30) }}" }
      ]
    },
    { "type": "progress", "label": "Utilisation", "value": "{{ rps / replicas / 2.5 }}" }
  ]
}
```

**4 · Decision** — the user decides; their click comes back as a message, so end your turn after drawing it:

```json
{
  "title": "Rollout strategy",
  "blocks": [
    { "type": "text", "text": "Pick how to ship **v2**. Your choice is sent back to me." },
    {
      "type": "choice",
      "id": "strategy",
      "variant": "cards",
      "options": [
        { "value": "blue-green", "label": "Blue / green", "hint": "Instant rollback, 2x capacity" },
        { "value": "canary", "label": "Canary", "hint": "Gradual, needs good metrics" }
      ]
    },
    { "type": "toggle", "id": "notify", "label": "Notify #ops", "value": true },
    {
      "type": "actions",
      "align": "end",
      "items": [
        {
          "label": "Go with this",
          "primary": true,
          "send": "Use a {{ strategy }} rollout{{ notify ? ' and notify #ops' : '' }}."
        },
        { "label": "Discuss first", "draft": "Before choosing, I would like to know " }
      ]
    }
  ]
}
```

**5 · Step-through animation** — a `player` variable drives highlights and animated links:

```json
{
  "title": "Request lifecycle",
  "blocks": [
    {
      "type": "player",
      "id": "phase",
      "max": 3,
      "interval": 1400,
      "label": "Step {{ phase + 1 }} of 4"
    },
    {
      "type": "steps",
      "current": "{{ phase }}",
      "items": [
        { "title": "Client" },
        { "title": "Gateway" },
        { "title": "Service" },
        { "title": "Database" }
      ]
    },
    {
      "type": "row",
      "children": [
        {
          "type": "card",
          "id": "gw",
          "title": "Gateway",
          "text": "Auth and route",
          "highlight": "{{ phase == 1 }}",
          "pulse": "{{ phase == 1 }}"
        },
        {
          "type": "card",
          "id": "svc",
          "title": "Service",
          "highlight": "{{ phase == 2 }}",
          "pulse": "{{ phase == 2 }}"
        },
        {
          "type": "card",
          "id": "db",
          "title": "Database",
          "highlight": "{{ phase == 3 }}",
          "pulse": "{{ phase == 3 }}"
        }
      ]
    },
    {
      "type": "callout",
      "when": "{{ phase == 3 }}",
      "tone": "success",
      "text": "Done. The response returns the same way."
    }
  ],
  "links": [
    { "from": "gw", "to": "svc", "animated": true },
    { "from": "svc", "to": "db", "animated": true }
  ]
}
```

**6 · Flowchart** — automatic layout, animated edge, per-node detail:

```json
{
  "blocks": [
    {
      "type": "diagram",
      "direction": "LR",
      "nodes": [
        { "id": "in", "label": "Request", "shape": "pill" },
        { "id": "auth", "label": "Valid token?", "shape": "diamond" },
        {
          "id": "svc",
          "label": "Service",
          "sub": "FastAPI",
          "icon": "api",
          "tone": "blue",
          "detail": "Handles the request."
        },
        { "id": "deny", "label": "401", "tone": "red" },
        { "id": "db", "label": "Postgres", "shape": "db" }
      ],
      "edges": [
        { "from": "in", "to": "auth" },
        { "from": "auth", "to": "svc", "label": "yes", "animated": true },
        { "from": "auth", "to": "deny", "label": "no", "style": "dashed" },
        { "from": "svc", "to": "db" }
      ]
    }
  ]
}
```

## Rules of thumb

- **Keep it scannable**: ≤ 7 cards per column, short titles, numbers in `badge`s, depth in `detail`s. Put the story in tabs, not in one giant tab.
- Use tones sparingly (one accent + status colours). Prefer `stats`/`table` over walls of text.
- Give every card you want to link, select or highlight an `id`.
- Make `detail`s genuinely useful (what, why, numbers, caveats) — they are the payoff of clicking.
- Sliders and toggles need a visible effect (a `stats`, `chart`, `progress` or text that reads their variable).
- Don't pad: a 6-block board that answers the question beats a 40-block one.

## Common mistakes → fixes

| Mistake                                      | Fix                                                                                                    |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Control `id` like `max-replicas`             | Ids of controls are variable names: `[A-Za-z_][A-Za-z0-9_]*`, unique, not `selected`/`tab`/`tabIndex`. |
| Link or `select` to something missing        | The target needs an `id` in the same tab; unknown ids are dropped with a warning.                      |
| Card that "should be clickable" does nothing | Add `detail`.                                                                                          |
| `columns` given a flat list                  | It is an array of arrays: `"columns": [[card, card], [card]]`.                                         |
| Nested arrays sent as JSON strings           | Send real arrays/objects (strings are repaired with a warning, but don't rely on it).                  |
| Unknown block `type`                         | The error lists the valid types; use them.                                                             |
| `{{ obj.field }}` or assignments             | Not supported: only variables, literals, operators and the listed functions.                           |
| Reactive tone/type/id                        | Only the fields listed above accept `{{ }}`; use `when`/`highlight` for conditional looks.             |
| `html` that fetches from the network         | The CSP blocks `fetch` and external resources: inline everything (and `html` may be switched off).     |
| Describing the board again in chat           | Don't. Say what to look at, or nothing.                                                                |

## Talking back

Whatever the user presses in `actions` arrives as **their next message** (queued if you are still running) — so after a decision board, end your turn and wait. `draft` only fills their composer. Selections, tabs and slider positions stay local and are never sent unless an action's `send`/`draft` text includes them via `{{ … }}`.

## Iterating

The tool result lists warnings (the board still rendered) or errors with paths such as `tabs[1].blocks[3].items[0]` — fix and call again. Calling `draw_board` again with the **same `id`** replaces that board for the turn; boards are pinned under your final answer.
