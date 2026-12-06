![DrawBoard — Interactive In-Chat Boards for DeepSeek Harness](docs/assets/hero-banner.en.svg)

<div align="center">

[![version](https://img.shields.io/badge/version-0.1.0-D97757?style=flat-square)](package.json)
[![dsh](https://img.shields.io/badge/dsh-%3E%3D0.2.1--rc.1-B85C3E?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![Node](https://img.shields.io/badge/node-%3E%3D22.0.0-2E6F65?style=flat-square)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-57524C?style=flat-square)](LICENSE)

[简体中文](README.md) · **English**

[Why DrawBoard](#why-drawboard) · [How It Works](#how-it-works) · [Blocks & Live Formulas](#blocks--live-formulas) · [Quick Start](#quick-start) · [Configuration](#configuration) · [Security Model](#security-model) · [Development](#development)

</div>

---

**DrawBoard (`dsh-drawboard`)** is a native interactive-board plugin for [DeepSeek Harness (`dsh`)](https://github.com/deepseek-ai/deepseek-harness). It equips agents with a declarative **`draw_board`** tool and an on-demand **`drawboard`** authoring skill so models can respond with interfaces you can explore directly inside the chat: tabbed architecture maps, auto-layout flow diagrams, live formula calculators, comparison dashboards, and decision panels that send structured choices back to the agent.

---

## Why DrawBoard

Plain prose is ideal for linear reasoning, but awkward for exploring multi-module architectures, testing parameter trade-offs, or making structured decisions. DrawBoard keeps visual exploration and two-way interaction inside the conversation:

| Common Pain Point                     | Plain Prose / Standalone Web App                                                  | With DrawBoard                                                                                        |
| ------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Hard-to-scan system architectures** | Long bullet walls or manual copy-pasting into external diagramming tools          | Tabbed views, nested selectable cards, animated links, and bottom/side/inline detail panels           |
| **Repetitive what-if recalculations** | Sending new prompts every time you tweak a replica count, QPS, or cost assumption | Sliders, toggles, and choices drive safe `{{ expr }}` formulas and charts instantaneously             |
| **One-way visual outputs**            | Static diagrams leave you typing prose to tell the agent what option you picked   | `actions` buttons preview the exact resolved text before confirming to send, or fill a composer draft |
| **Heavyweight ad-hoc web apps**       | Spawning local servers or installing generated code widens the attack surface     | Compact JSON stored in the standard session log, zero runtime dependencies, and `html` off by default |

---

## How It Works

![DrawBoard Real Rendered Boards (Light & Dark Host Theme Sync)](docs/assets/board-showcase.en.png)

![DrawBoard Execution Workflow & Dual-Runtime Architecture](docs/assets/architecture-flow.en.svg)

- **Session Log as Single Source of Truth**: Complete board specifications live inside standard `draw_board` tool-call arguments with zero custom session event types, replaying identically across reloads, `resume`, `fork`, and exports.
- **Live Streaming & Pinned Post-Turn Views**: While a turn runs, the tool row renders a live board; once the turn completes, a pinned copy stays visible below the assistant's answer—outside folded tool groups—preserving active tabs, selection, and control values.
- **Isomorphic Zero-Dependency Core**: `src/shared/` runs unchanged in Node and the browser so normalization, `{{ expr }}` evaluation, safe Markdown parsing, and layered graph layout never drift between Host and Client.
- **Theme-Aware & Accessible by Default**: Every block inherits `dsh` `--dsw-alias-*` light/dark tokens, adapts via container queries, honors `prefers-reduced-motion`, and supports full keyboard navigation.

---

## Blocks & Live Formulas

![DrawBoard Block Taxonomy, Reactive Expressions & Security Model](docs/assets/capability-matrix.en.svg)

See **[docs/SPEC.md](docs/SPEC.md)** for the full board specification, **[docs/GUIDE.md](docs/GUIDE.md)** for practical layout recipes, and **[`examples/`](examples/)** for 13 runnable boards.

### 1. An Interactive Board in One Tool Call

The arguments to `draw_board` are the declarative board JSON itself:

```json
{
  "title": "Checkout Service",
  "subtitle": "click any card to inspect",
  "blocks": [
    {
      "type": "row",
      "children": [
        {
          "type": "card",
          "id": "client",
          "title": "Client",
          "badge": "HTTPS",
          "detail": "Sends signed checkout requests with idempotency keys."
        },
        {
          "type": "card",
          "id": "api",
          "title": "Checkout API",
          "badge": "stateless",
          "tone": "blue",
          "detail": "Authenticates callers, enforces quotas, and routes pricing."
        },
        {
          "type": "card",
          "id": "db",
          "title": "Orders DB",
          "badge": "Postgres",
          "tone": "green",
          "detail": "Persists durable order state transitions and ledger entries."
        }
      ]
    }
  ],
  "links": [
    { "from": "client", "to": "api", "animated": true },
    { "from": "api", "to": "db", "animated": true }
  ]
}
```

### 2. Live Expressions & Two-Way Agent Actions

Variables come from `state` and interactive controls. Text and dynamic fields evaluate `{{ … }}` safely, while `actions` reply to the agent or populate a composer draft:

```json
{
  "title": "Choose a Rollout Strategy",
  "state": { "strategy": "canary", "replicas": 4 },
  "blocks": [
    {
      "type": "slider",
      "id": "replicas",
      "label": "Target Replicas",
      "min": 1,
      "max": 12,
      "step": 1
    },
    {
      "type": "choice",
      "id": "strategy",
      "label": "Strategy",
      "options": ["canary", "blue-green"]
    },
    {
      "type": "actions",
      "items": [
        {
          "label": "Proceed",
          "primary": true,
          "send": "Roll out using {{ strategy }} with {{ replicas }} replicas."
        },
        {
          "label": "Edit first",
          "draft": "Adjust the {{ strategy }} ({{ replicas }} replicas) plan because "
        }
      ]
    }
  ]
}
```

---

## Quick Start

### Prerequisites

- Node.js `>= 22.0.0`
- `@deepseek-ai/dsh` `>= 0.2.1-rc.1 < 0.3.0`

### 1. Install

#### Option 1: Install from npm (Recommended)

- **DSH Desktop**: Open **Plugins → Add plugin** in the sidebar, enter `dsh-drawboard`, and enable it.
- **DSH Web / CLI Profile**:

```sh
# Install into a target dsh profile (e.g. web)
dsh plugin --profile web add dsh-drawboard
```

> Note: Reload any already-open DSH Web tab once after installation so the browser loads the client renderer module. On DSH Desktop, install via **Plugins → Add plugin** inside the app.

#### Option 2: Build & Install from Source (Development)

```sh
git clone https://github.com/chengyuchen1037/DrawBoard.git
cd DrawBoard
npm install && npm run build

# Link into a target dsh profile (e.g. web)
dsh plugin --profile web add .
```

To remove the plugin, uninstall it from the Plugins page or run:

```sh
dsh plugin --profile web remove dsh-drawboard
```

### 2. Using DrawBoard

| Surface              | Action                                                                                                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Natural Prompt**   | Ask the agent to _"draw an interactive architecture map of this repo"_, _"build a live capacity calculator with sliders"_, or _"compare three rollout plans with decision buttons"_ |
| **Slash Skill**      | Run `/drawboard` in the chat composer to load the complete authoring guide into context explicitly                                                                                  |
| **Two-Way Controls** | Click cards to inspect details, drag sliders to recompute formulas, or click action buttons to preview & confirm a reply or draft a follow-up                                       |

---

## Configuration

Configure options under `id: drawboard` in `cordis.patch.yml` (note: `examples/html-canvas.json` and `examples/kitchen-sink.json` include `html` blocks and require `allowHtml: true`):

| Option         | Type      |  Default | Description                                                                                             |
| -------------- | --------- | -------: | ------------------------------------------------------------------------------------------------------- |
| `skill`        | `boolean` |   `true` | Register the model-facing on-demand `drawboard` authoring skill                                         |
| `allowHtml`    | `boolean` |  `false` | Allow sandboxed `html` blocks (off by default and fail-closed; see [SECURITY.md](SECURITY.md))          |
| `subagents`    | `boolean` |   `true` | Expose `draw_board` and the `drawboard` skill to subagents (`false` hides both for token/noise control) |
| `maxSpecBytes` | `integer` | `262144` | Maximum UTF-8 JSON size per board (`4096`–`2000000`)                                                    |
| `maxBlocks`    | `integer` |    `600` | Maximum number of blocks per board (`10`–`2000`)                                                        |

```yaml
- id: drawboard
  name: dsh-drawboard
  config:
    skill: true
    allowHtml: false
    subagents: true
    maxSpecBytes: 262144
    maxBlocks: 600
```

---

## Security Model

DrawBoard treats all model-authored board specs and widget markup as untrusted input (see **[SECURITY.md](SECURITY.md)**):

| Surface                          | Protection                                                                                                                                                                                                                                                        |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Declarative Boards**           | JSON-only schema normalization with size/depth caps; rendered as React elements, never injected HTML                                                                                                                                                              |
| **Expression Engine**            | Hand-written tokenizer & Pratt parser with per-step output clipping; no `eval`, `Function`, property access, or prototype traversal                                                                                                                               |
| **Safe Rich Text**               | Dedicated micro-Markdown AST (bounded heading detection); permits only `http(s):` and `mailto:` links; raw HTML stays literal text                                                                                                                                |
| **Action Send Confirmation**     | Declarative `send` buttons always open an inline confirmation step showing the full resolved text before submission                                                                                                                                               |
| **Fail-Closed Custom HTML**      | `allowHtml` defaults to `false`; when enabled, runs in an opaque-origin `<iframe sandbox="allow-scripts">` whose CSP blocks `fetch`, images, forms, and subframes (it cannot block script navigation, `WebRTC`, or `dns-prefetch`; enable only for trusted input) |
| **Widget Bridge & Reload Guard** | Rate-limited postMessage bridge with host-rendered send/link confirmation (`draft` fills the composer without confirmation); a second frame load disables the widget                                                                                              |

---

## Development

Enable the pre-commit privacy hook after cloning (see [AGENT.md](AGENT.md)):

```sh
git config core.hooksPath .githooks
```

Common commands:

```sh
npm run check          # Build + Vitest suite + Prettier check + full privacy scan
npm test               # Run all unit, fuzz, a11y, bundle, doc, and SVG asset tests
npm run build          # Bundle the browser module into dist/client.js
npm run assets         # Regenerate icon.svg, bilingual SVGs, showcase PNGs & social card

# Render all example boards in light & dark themes via local headless Chromium
node scripts/preview.mjs examples/ --theme both --out tmp/shots
```

### Repository Structure

```text
DrawBoard/
├── src/
│   ├── host/          # Host plugin entry: draw_board tool, config, skill & read-only route
│   ├── shared/        # Isomorphic zero-dep core: normalization, expressions, Markdown & layout
│   └── client/        # Browser renderer: 25 themed block types, links, sandbox & chat slots
├── skill/             # On-demand model authoring guide (SKILL.md)
├── examples/          # 13 runnable example boards across architecture, data, forms & canvas
├── docs/              # DSH plugin detail docs (DETAIL*.md), specs (SPEC/GUIDE/ARCHITECTURE) & assets
├── locale/            # Bilingual display metadata for DSH Plugins UI (en.json / zh.json)
├── scripts/           # Bundler, bilingual SVG/PNG asset generator, preview tool & privacy scanner
├── test/              # Unit, fuzz, security, production-bundle, doc & artwork verification suites
├── icon.svg           # Plugin icon
├── screenshots.json   # Storefront screenshot manifest
├── AGENT.md           # Development & repository guidelines
└── cordis.patch.yml   # dsh bundle patch manifest
```

---

## License

Released under the [MIT License](LICENSE).
