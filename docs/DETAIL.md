![DrawBoard — Interactive In-Chat Boards for DeepSeek Harness](assets/hero-banner.en.svg)

**DrawBoard (`dsh-drawboard`)** is a native interactive-board plugin for DeepSeek Harness (`dsh`). It equips agents with a declarative **`draw_board`** tool and an on-demand **`drawboard`** authoring skill to render tabbed architecture maps, auto-layout flow diagrams, live formula calculators, comparison dashboards, and two-way decision panels directly inside the chat.

## Why DrawBoard

| Common Pain Point                     | Plain Prose / Standalone Web App                                                  | With DrawBoard                                                                                        |
| ------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Hard-to-scan system architectures** | Long bullet walls or manual copy-pasting into external diagramming tools          | Tabbed views, nested selectable cards, animated links, and bottom/side/inline detail panels           |
| **Repetitive what-if recalculations** | Sending new prompts every time you tweak a replica count, QPS, or cost assumption | Sliders, toggles, and choices drive safe `{{ expr }}` formulas and charts instantaneously             |
| **One-way visual outputs**            | Static diagrams leave you typing prose to tell the agent what option you picked   | `actions` buttons preview the exact resolved text before confirming to send, or fill a composer draft |
| **Heavyweight ad-hoc web apps**       | Spawning local servers or installing generated code widens the attack surface     | Compact JSON stored in the standard session log, zero runtime dependencies, and `html` off by default |

## Real Renders & Execution Workflow

![DrawBoard Real Rendered Boards (Light & Dark Host Theme Sync)](assets/board-showcase.en.png)

![DrawBoard Execution Workflow & Dual-Runtime Architecture](assets/architecture-flow.en.svg)

- **Session Log as Single Source of Truth**: Complete board specs live inside standard `draw_board` tool-call arguments with zero custom session events, surviving page reloads, `resume`, `fork`, and exports.
- **Live Streaming & Pinned Post-Turn Views**: Renders live in the tool row while a turn runs, then pins cleanly below the assistant's reply once finished—preserving active tabs, selection, and control values.
- **Theme-Aware & Accessible**: Automatically tracks `dsh` `--dsw-alias-*` light/dark tokens, adapts via container queries, respects `prefers-reduced-motion`, and supports full keyboard navigation.

## Block Taxonomy & Security Boundary

![DrawBoard Block Taxonomy, Reactive Expressions & Security Model](assets/capability-matrix.en.svg)

25 declarative block types across 7 families (`columns`, `row`, `stack`, `grid`, `card`, `steps`, `divider`, `text`, `heading`, `kv`, `list`, `table`, `code`, `chips`, `callout`, `stats`, `progress`, `chart`, `diagram`, `slider`, `toggle`, `choice`, `input`, `player`, `actions`) plus an opt-in (`allowHtml: false` by default) sandboxed `html` block cover architecture walkthroughs, telemetry dashboards, interactive calculators, and decision workflows.

## Using DrawBoard

| Surface              | Action                                                                                                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Natural Prompt**   | Ask the agent to _"draw an interactive architecture map of this repo"_, _"build a live capacity calculator"_, or _"compare three rollout plans with decision buttons"_ |
| **Slash Skill**      | Run `/drawboard` in the chat composer to load the complete authoring guide explicitly                                                                                  |
| **Two-Way Controls** | Click cards to inspect details, drag sliders to recompute formulas, or click action buttons to preview & confirm a reply or draft a follow-up                          |

## Configuration

Override options under `id: drawboard` in your profile `cordis.patch.yml`:

| Option         | Type      |  Default | Description                                                                                             |
| -------------- | --------- | -------: | ------------------------------------------------------------------------------------------------------- |
| `skill`        | `boolean` |   `true` | Register the model-facing on-demand `drawboard` authoring skill                                         |
| `allowHtml`    | `boolean` |  `false` | Allow sandboxed `html` blocks (off by default and fail-closed; enable only for trusted input)           |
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
