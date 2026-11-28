<p align="center">
  <img src="docs/assets/banner.svg" alt="DrawBoard" width="960" />
</p>

<p align="center">
  <strong>Interactive boards, architecture diagrams and animated UI — drawn by your DSH agent, inside the conversation.</strong>
</p>

<p align="center">
  <a href="https://github.com/hairen-org/DrawBoard/actions/workflows/ci.yml"><img src="https://github.com/hairen-org/DrawBoard/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A5%2020-339933?logo=nodedotjs&logoColor=white" alt="Node 20+" />
  <img src="https://img.shields.io/badge/DeepSeek-Harness_plugin-d97757" alt="DeepSeek Harness plugin" />
</p>

<p align="center">English · <a href="README.zh-CN.md">简体中文</a></p>

---

DrawBoard adds a native **`draw_board`** tool to [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH). A model can answer with something you can **explore**, not just read: a tabbed module map, an animated request flow, a live capacity calculator, a comparison dashboard, or a decision form whose buttons reply to the agent.

Everything is described by a compact JSON language. The Host validates it, the web client renders it with the current theme, and the complete board stays in the session log — no separate server, canvas runtime, or model-generated application to install.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/architecture-explorer-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/screens/architecture-explorer-light.png" />
    <img src="docs/assets/screens/architecture-explorer-light.png" alt="A tabbed architecture explorer with selectable cards and a detail panel" width="920" />
  </picture>
  <br />
  <sub>A real DrawBoard render, captured with the preview tool; host theme tokens are approximated.</sub>
</p>

## Why DrawBoard?

Text is excellent for reasoning, but a poor interface for exploring a system or comparing options. Copying a model's answer into a diagramming tool breaks the flow, and asking it to produce a standalone web app is unnecessary for a visual explanation.

DrawBoard keeps the interaction in the conversation:

- **For the model:** one declarative tool, forgiving validation, and an on-demand `drawboard` skill with recipes.
- **For the user:** clickable details, tabs, forms, charts, animated flows and buttons that continue the conversation.
- **For the operator:** no runtime dependencies, no network access from custom widgets, and an explicit security boundary.

## Features

### Explore, don't scroll

- **Selectable cards** with icons, tones, badges, status dots and nested children.
- **Detail panels** below, beside, or inline with the selected item; details can contain their own blocks.
- **Tabs**, sortable tables, key/value grids, lists, code blocks, callouts, chips and steps.
- **Links between cards** with labels, line styles and animated flow indicators.

### Explain structure and change

- **Automatic diagrams** from nodes and edges — no coordinates. Four directions, six node shapes, cycles, self-loops and parallel edges.
- **Live data views**: stats, sparklines, progress bars/rings, and bar, horizontal-bar, line, area, pie and donut charts.
- **Step-through animation** with a play/pause/scrub player that drives highlights, visibility and status.

### Make the conversation two-way

- **Controls** — sliders, toggles, choices and inputs — feed safe `{{ expressions }}`.
- **Actions** can send a fully composed message to the agent, put a draft in the composer, update local state, or select an item.
- Boards keep their local interaction state when the live view becomes the pinned view after a turn.

### Customize when necessary

A sandboxed **`html`** block supports custom canvas animations, simulations and small widgets. It is an escape hatch, not the default: declarative blocks are themed, accessible and safe by construction.

## Installation

DrawBoard is distributed as a DSH bundle. It is not currently published to npm.

1. Clone the repository:

   ```sh
   git clone https://github.com/hairen-org/DrawBoard.git
   cd DrawBoard
   ```

   No `npm install` is needed to use it: `dist/client.js` is committed and the Host has no external dependencies.

2. In DSH, ask an agent with the `plugin_manager` tool:

   > Install the DSH bundle at `<absolute path to DrawBoard>` using `plugin_manager` → `install_bundle`.

   The directory is **linked**, not copied, so local development updates are easy to apply.

3. **Reload the DSH web page** after installation so the client module is loaded. The Host tool activates immediately; existing pages do not necessarily load a newly installed client module.

You should now see `draw_board` in the model's tool list and **DrawBoard** in the plugin inventory. Developed and smoke-tested against DSH `0.2.1-rc.3` on Windows.

## Quick start

Ask your agent something visual:

> Draw an interactive architecture diagram of this repository. Group modules into columns and let me click each one for its responsibility and important files.

> Make a capacity calculator with sliders for replicas and requests per second, and show utilization and estimated cost live.

> Compare these three rollout strategies in a dashboard, then give me buttons to choose one and tell you why.

The model decides when a board helps. You can also invoke **`/drawboard`** to load the authoring skill explicitly.

### A board in one call

The arguments to `draw_board` are the board itself:

```json
{
  "title": "A tiny service",
  "subtitle": "click a card",
  "blocks": [
    {
      "type": "row",
      "children": [
        {
          "type": "card",
          "id": "client",
          "title": "Client",
          "badge": "HTTPS",
          "detail": "Sends signed requests."
        },
        {
          "type": "card",
          "id": "api",
          "title": "API",
          "badge": "stateless",
          "tone": "blue",
          "detail": "Authenticates and routes requests."
        },
        {
          "type": "card",
          "id": "db",
          "title": "Database",
          "badge": "primary",
          "tone": "green",
          "detail": "Stores durable state."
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

That is enough for a themed, interactive card row with animated links and clickable details. The complete language is in **[docs/SPEC.md](docs/SPEC.md)**; practical recipes are in **[docs/GUIDE.md](docs/GUIDE.md)** and **[`examples/`](examples/)**.

## How it works

```mermaid
flowchart LR
  M[Model] -->|draw_board arguments| H[DSH Host]
  H --> V[Shared validator]
  V -->|short result| M
  L[Session log] -->|tool-call arguments| C[DSH web client]
  C --> V
  V --> R[Themed React board]
  R -->|user action| P[Next user message]
  P --> M
```

- **The session log is the source of truth.** A board is stored in the tool call's arguments, so reloads, forks and exports replay it without another event type.
- **One shared core.** `src/shared/` runs unchanged in Node and the browser: normalization, expressions, rich-text parsing and graph layout never drift between Host and Client.
- **Two presentation moments.** While the turn runs, the tool row can show the live board. When the turn finishes, a pinned copy appears below the answer, outside the collapsible tool-call group.
- **A small host interface.** Buttons use the existing conversation/composer services; there is no private transport or parallel agent loop.

See **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for the internal contracts.

## The board language

| Family      | Block types                                                          |
| ----------- | -------------------------------------------------------------------- |
| Layout      | `columns`, `row`, `stack`, `grid`                                    |
| Structure   | `card`, `steps`, `divider`                                           |
| Content     | `text`, `heading`, `kv`, `list`, `table`, `code`, `chips`, `callout` |
| Data        | `stats`, `progress`, `chart`, `diagram`                              |
| Controls    | `slider`, `toggle`, `choice`, `input`, `player`                      |
| Interaction | `actions`                                                            |
| Custom UI   | `html`                                                               |

A few useful conventions:

- Give a block an `id` when a link or action should address it.
- A card, list item, table row, chip, step or diagram node becomes selectable when it has a `detail`.
- `columns` takes an **array of arrays**, making independent vertical stacks.
- Text accepts a deliberately small Markdown subset: emphasis, inline code, safe links, lists, headings, quotes and fenced code.
- `animate: false` disables board motion; the operating system's reduced-motion preference is always respected.

### Live expressions

Variables come from `state` and controls. Text and selected dynamic properties may contain `{{ … }}`:

```text
{{ fixed(rps / replicas, 1) }} rps per replica
{{ env == 'prod' ? 'production' : 'non-production' }}
{{ replicas * price }} USD
```

A lone expression preserves its type; mixed text becomes a string. The engine supports arithmetic, comparisons, logical operators, ternaries and a whitelist of formatting/math/array helpers. It has **no property access, assignment, loops or evaluation of JavaScript**.

### Actions that continue the conversation

```json
{
  "title": "Choose a rollout",
  "state": { "strategy": "canary" },
  "blocks": [
    { "type": "choice", "id": "strategy", "options": ["canary", "blue-green"] },
    {
      "type": "actions",
      "items": [
        { "label": "Continue", "primary": true, "send": "Use the {{ strategy }} rollout." },
        { "label": "Edit first", "draft": "I want to change the {{ strategy }} plan because " }
      ]
    }
  ]
}
```

`send` posts as the user's next message (queued behind a running turn), while `draft` only fills the composer. Tabs, selection and control values remain local unless an action explicitly includes them.

### Custom widgets

```json
{
  "blocks": [
    {
      "type": "html",
      "title": "Custom widget",
      "height": 160,
      "html": "<button id='go'>Draft a prompt</button><script>document.getElementById('go').onclick=()=>drawboard.draft('Explain this widget: ')</script>"
    }
  ]
}
```

Inside the frame, `drawboard` provides `send(text)`, `draft(text)`, `resize(px)`, `theme` and `onTheme(fn)`. The page inherits `--db-bg`, `--db-fg`, `--db-accent` and other theme variables. See the **[security model](#security-model)** before enabling this block for untrusted models.

## Configuration

The bundle's `cordis.patch.yml` contains one `drawboard` row. Every setting is optional:

```yaml
- insert:
    - id: drawboard
      name: 'dsh-drawboard'
      config:
        skill: true # register the on-demand `drawboard` skill
        allowHtml: true # allow sandboxed `html` blocks
        subagents: true # offer the tool and the skill to subagents too (false: main agent only)
        maxSpecBytes: 262144 # maximum UTF-8 JSON size per board
        maxBlocks: 600 # maximum number of blocks per board
```

`allowHtml: false` is enforced when the tool is called **and** when existing boards are displayed, so previously created widgets stop executing too. The browser reads that single public setting from a read-only Host route; no secrets are exposed.

`subagents` (default `true`, which changes nothing) decides whether subagents get `draw_board` and the `drawboard` skill. With `subagents: false` neither is in a subagent's tool list or skill catalog, and the main agent is unchanged. That covers the `subagent` and `subagent_fork` tools and the one-shot and long-lived agents that an agent team plugin starts. Turn it off when subagents should not carry the tool in every request (roughly 900 tokens each) or draw boards you only see by opening that subagent's own conversation, because a board a subagent draws is not shown in the main one. DSH marks a subagent in its session header (`origin: "subagent"`, with the main session as `parentSession` and a `delegationDepth` of 1), and only that origin decides. A conversation you fork yourself, even from a subagent's conversation, has no origin and no `parentSession`, so it counts as a main agent and gets the tool and the skill. This is cost and noise control, **not a security boundary**: when DSH cannot tell which agent is asking, the tool and the skill stay available. Only the boolean `true`/`false` or the strings `"true"`/`"false"` are read; any other value leaves the default.

What `subagents: false` does not hide. It acts on subagents that are alive: their skill catalog drops `drawboard` and they cannot load or invoke it. A stored subagent conversation with no live agent behind it is read from the host's own skill layers, so the Web `/` menu of such a conversation may still list `drawboard`. Typing the name does not put the skill text in front of the model once the hidden entry has been installed for that subagent, which happens when its agent starts or resumes; a conversation that is not running has none. A `subagent_fork` copies the parent's finished events, so the skill catalog the parent saw and any skill text it had already loaded stay in the child's history; from then on the child is no longer offered or given the skill, but those old messages cannot be erased. An agent that another plugin starts without writing `origin: "subagent"` into its session header counts as a main agent and keeps the tool and the skill.

## Security model

DrawBoard treats model-authored UI as untrusted input.

| Surface            | Protection                                                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Declarative boards | JSON only; validated and size-limited; rendered as React elements, never injected HTML                                      |
| Expressions        | Hand-written parser/interpreter; no `eval`, `Function`, property access or prototype traversal                              |
| Rich text          | Small Markdown AST; only absolute HTTP(S)/mailto links; raw HTML remains text                                               |
| Custom HTML        | `<iframe sandbox="allow-scripts">` with an opaque origin and a CSP denying network, forms, subframes and external resources |
| Widget → agent     | Strict source/message validation, rate limits, and a host-rendered Send confirmation; nothing is auto-submitted             |
| Widget links       | Confirmed by the user and opened with `noopener,noreferrer`; unsafe schemes are rejected                                    |
| Navigation         | A widget that navigates or reloads its frame is stopped and replaced by a notice                                            |
| Theme data         | Only sanitized colour/font values cross into the frame                                                                      |

Declarative action buttons intentionally send their configured text when the **user** clicks them; the tooltip shows what will be sent. As with any agent UI, review model-authored text before approving an action.

Report vulnerabilities privately through GitHub's private vulnerability reporting; see **[SECURITY.md](SECURITY.md)**.

## Examples

| Example                                                      | What it demonstrates                                         |
| ------------------------------------------------------------ | ------------------------------------------------------------ |
| [Architecture explorer](examples/architecture-explorer.json) | Tabs, nested selectable cards, links and a detail panel      |
| [Dashboard](examples/dashboard.json)                         | Stats, sparklines, progress, line charts and sortable tables |
| [Calculator](examples/calculator.json)                       | Sliders, choices, expressions and reactive charts            |
| [Decision board](examples/decision-board.json)               | Options, conditional controls and actions                    |
| [Pipeline animation](examples/pipeline-animation.json)       | Player-driven steps, highlights and animated links           |
| [Flowchart](examples/flowchart.json)                         | Automatic diagram layout and selectable nodes                |
| [Form wizard](examples/form-wizard.json)                     | Inputs, live summaries, validation and composer drafts       |
| [Incident postmortem](examples/incident-postmortem.json)     | Timeline, impact metrics and follow-up actions               |
| [Block gallery](examples/kitchen-sink.json)                  | Every block family in one board                              |
| [Canvas widget](examples/html-canvas.json)                   | Sandboxed custom animation with theme integration            |

<details>
<summary>More real renders</summary>

**Dashboard**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/dashboard-dark.png" />
  <img src="docs/assets/screens/dashboard-light.png" alt="Dashboard example" width="920" />
</picture>

**Calculator**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/calculator-dark.png" />
  <img src="docs/assets/screens/calculator-light.png" alt="Interactive calculator example" width="920" />
</picture>

**Flowchart**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/flowchart-dark.png" />
  <img src="docs/assets/screens/flowchart-light.png" alt="Automatic flowchart example" width="920" />
</picture>

**Step-through animation**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/pipeline-animation-dark.png" />
  <img src="docs/assets/screens/pipeline-animation-light.png" alt="Pipeline animation example" width="920" />
</picture>

</details>

## Development

Requires Node.js 20 or newer. The optional screenshot tool requires Node 22+ (for the built-in WebSocket client) and a local Chrome, Edge or Chromium installation.

```sh
npm ci
npm test                 # Vitest: shared, Host and jsdom Client tests
npm run build            # build dist/client.js with esbuild
npm run check:dist       # fail if the committed bundle is stale
npm run format           # Prettier
```

Generate real renders of examples (no mock renderer):

```sh
node scripts/preview.mjs examples/architecture-explorer.json --theme both --out tmp/shots
node scripts/preview.mjs examples/ --theme both --out docs/assets/screens
node scripts/preview.mjs examples/dashboard.json --width 640 --click "[role=tab]:nth-of-type(2)"
```

Set `CHROME_PATH` if browser auto-detection does not find your installation. Screenshots use the actual renderer and stylesheet; only the Host's theme tokens are approximated by the preview page.

### Repository layout

```text
index.js                  Host entry
src/host/                 tool registration, configuration, skill and read-only config route
src/shared/               validator, expressions, Markdown, graph layout (zero dependencies)
src/client/               board runtime, blocks, chat integration and styles
dist/client.js            committed Client bundle (generated; do not edit)
skill/SKILL.md            on-demand model reference
examples/                 valid, warning-free boards
test/                     unit, integration, security and production-bundle tests
scripts/build.mjs         Host-loader-compatible Client build
scripts/preview.mjs       dependency-free headless-browser screenshots
docs/                     spec, architecture and authoring guide
```

To add a block type, update the shared limits/validator/typedefs, add and register its renderer, include localized strings and tests, then update the spec and skill. **[CONTRIBUTING.md](CONTRIBUTING.md)** has the checklist.

## Troubleshooting

<details>
<summary><strong>The model cannot see <code>draw_board</code></strong></summary>

Confirm the bundle is enabled in the DSH plugin inventory, then start a new model request. If the Host was changed while running, apply the profile change again or restart DSH. Refresh the web page so its Client module loads.

</details>

<details>
<summary><strong>A call succeeds but the board does not appear</strong></summary>

Reload the web page once after installation. If an older board is collapsed, expand its **Interactive board** row. Check the browser console and the plugin inventory for activation errors.

</details>

<details>
<summary><strong>The tool returned a validation error</strong></summary>

That is expected to be repairable: the error lists paths such as `tabs[1].blocks[3]`. The model should correct those fields and call again. The `drawboard` skill contains the complete reference and common mistakes.

</details>

<details>
<summary><strong>Custom HTML is disabled or cannot fetch something</strong></summary>

An operator can disable `html` blocks with `allowHtml: false`. Even when enabled, frames have no network access, cookies, local storage, parent DOM, external fonts or external scripts. Inline the required code and assets, or use declarative blocks.

</details>

<details>
<summary><strong>Hover, focus or theme rendering looks different in a screenshot</strong></summary>

Preview images use the real renderer but approximate theme tokens and do not capture transient hover/focus state. Verify a final visual change in your actual DSH theme as well.

</details>

## Compatibility and verification

- Targets the DSH web/desktop client on Chromium-based browsers; the layout uses container queries and `color-mix()`.
- Shared and Host logic run in Node; Client behaviour is tested in jsdom and in the production esbuild format.
- Visual checks use a real headless browser, light and dark, across several widths. They are not a substitute for checking the exact DSH version and theme you run.
- Reduced motion is respected; interactive elements have keyboard behaviour and ARIA state.

## Roadmap

Small, intentionally uncommitted ideas:

- Standalone HTML export for sharing a board outside DSH.
- Additional diagram layouts and reusable board templates.
- Optional, explicitly shared board state for multi-agent sessions.
- Visual regression coverage against more DSH themes.

## Contributing

Issues, focused pull requests, examples and accessibility improvements are welcome. Read **[CONTRIBUTING.md](CONTRIBUTING.md)** and keep the Host, Client and shared validator in sync. By participating, you agree to the **[Code of Conduct](CODE_OF_CONDUCT.md)**.

## License

[MIT](LICENSE) © 2026 hairen-org and DrawBoard contributors.
