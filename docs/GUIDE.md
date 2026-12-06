# Authoring guide

This guide helps a person — or an agent using the `drawboard` skill — design good DrawBoard boards. For exact fields and limits, use [SPEC.md](./SPEC.md). For complete runnable files, see [`examples/`](../examples/).

## 1. Start with the user's task

A board should answer a question or offer an action. Before choosing blocks, decide:

| If the user needs to…          | Start with…                                        |
| ------------------------------ | -------------------------------------------------- |
| Understand a system            | `columns` of selectable `card`s, plus `links`      |
| Follow a flow                  | `diagram`, or `steps` + `player` for a walkthrough |
| Compare options                | `table`, `stats`, or `choice` cards                |
| Explore trade-offs             | `slider`/`choice` controls + expressions           |
| Make a decision                | A short explanation + `actions`                    |
| Watch a process                | `steps`, `progress`, `stats`, `chart`              |
| Interact with something custom | `html`, only when built-ins do not fit             |

Prefer one focused board over a screen of unrelated widgets. Put secondary material in tabs or details.

## 2. Compose from structure outward

1. Choose `tabs` only when the views are genuinely different.
2. Choose the main layout: `columns` for independent stacks, `row` for peers, `grid` for repeated cards, `stack` for a simple sequence.
3. Add content blocks.
4. Give addressable items short, unique `id`s.
5. Add `detail` where clicking reveals useful depth.
6. Add `links` only when they communicate a real relationship.
7. Add controls and expressions only when they answer a question.

### Architecture explorer

`columns` is an array of arrays. Each inner array is a vertical stack; cards can contain more cards. A card with `detail` is keyboard- and pointer-selectable.

```json
{
  "title": "Checkout service",
  "blocks": [
    {
      "type": "columns",
      "columns": [
        [
          {
            "type": "card",
            "id": "web",
            "title": "Web",
            "badge": "React",
            "detail": "Collects the order and shows confirmation."
          }
        ],
        [
          {
            "type": "card",
            "id": "api",
            "title": "Checkout API",
            "badge": "Go",
            "tone": "blue",
            "selected": true,
            "detail": "Owns validation, pricing and the order transaction.",
            "children": [
              {
                "type": "card",
                "id": "price",
                "title": "pricing.go",
                "mono": true,
                "compact": true,
                "detail": "Pure price calculation with deterministic rounding."
              }
            ]
          }
        ],
        [
          {
            "type": "card",
            "id": "orders",
            "title": "Orders DB",
            "badge": "Postgres",
            "tone": "green",
            "detail": "Durable orders and idempotency keys."
          }
        ]
      ]
    }
  ],
  "links": [
    { "from": "web", "to": "api", "animated": true },
    { "from": "api", "to": "orders", "animated": true }
  ]
}
```

See [architecture-explorer.json](../examples/architecture-explorer.json) for tabs, nested details and a second table view.

## 3. Make data readable

Use `stats` for the headline numbers, `progress` for a ratio, `chart` for a trend or distribution, and `table` for precise values. Do not use a chart when a sentence would be clearer.

```json
{
  "title": "Weekly reliability",
  "blocks": [
    {
      "type": "stats",
      "items": [
        { "label": "Availability", "value": "99.97", "unit": "%", "tone": "green" },
        {
          "label": "p95",
          "value": 182,
          "unit": "ms",
          "delta": "-12%",
          "spark": [220, 205, 196, 188, 182]
        }
      ]
    },
    {
      "type": "chart",
      "kind": "bar",
      "title": "Errors by day",
      "labels": ["Mon", "Tue", "Wed", "Thu"],
      "series": [{ "name": "errors", "data": [12, 8, 9, 4], "tone": "amber" }]
    },
    {
      "type": "table",
      "sortable": true,
      "columns": ["Endpoint", { "label": "p95 (ms)", "align": "end", "mono": true }],
      "rows": [
        ["/checkout", "240"],
        ["/catalog", "118"]
      ]
    }
  ]
}
```

Tables support numeric-aware sorting, row tones and row details. Charts accept expression-driven values, so they can update when a control changes.

See [dashboard.json](../examples/dashboard.json) and [comparison-table.json](../examples/comparison-table.json).

## 4. Build a calculator, not a form with no effect

Every control should affect something visible. Controls write variables named by their `id`; the same names are read by `{{ expressions }}`.

```json
{
  "title": "Team budget",
  "state": { "people": 4, "rate": 120 },
  "blocks": [
    { "type": "slider", "id": "people", "label": "People", "min": 1, "max": 20 },
    {
      "type": "slider",
      "id": "rate",
      "label": "Hourly rate",
      "min": 40,
      "max": 300,
      "step": 10,
      "unit": " USD"
    },
    {
      "type": "stats",
      "items": [
        { "label": "Per week", "value": "${{ people * rate * 40 }}" },
        { "label": "Per person / day", "value": "${{ rate * 8 }}" }
      ]
    },
    {
      "type": "callout",
      "tone": "warn",
      "when": "{{ people * rate * 40 > 20000 }}",
      "text": "The estimate exceeds the weekly review threshold."
    }
  ]
}
```

A lone `{{ expression }}` keeps its type. Use `fixed`, `pct`, `si`, `bytes`, `dur`, `sum`, `avg`, `join` and other whitelist helpers rather than trying to embed JavaScript. Property access and assignment are intentionally unavailable.

See [calculator.json](../examples/calculator.json) and [form-wizard.json](../examples/form-wizard.json).

## 5. Close the loop with actions

A good decision board explains the options, collects only necessary input, and makes the next step explicit. `send` becomes the user's next message; `draft` leaves the text in the composer for editing.

```json
{
  "title": "Migration window",
  "state": { "window": "weekend" },
  "blocks": [
    {
      "type": "text",
      "text": "Choose when to run the migration. The agent will receive your choice."
    },
    {
      "type": "choice",
      "id": "window",
      "variant": "cards",
      "options": [
        { "value": "weekend", "label": "Weekend", "hint": "Lower traffic, slower response" },
        {
          "value": "tonight",
          "label": "Tonight",
          "hint": "Faster delivery, needs on-call coverage"
        }
      ]
    },
    {
      "type": "actions",
      "align": "end",
      "items": [
        {
          "label": "Confirm window",
          "primary": true,
          "confirm": "Send this migration window to the agent?",
          "send": "Run the migration {{ window }} and include a rollback checkpoint."
        },
        { "label": "Add a concern", "draft": "Before choosing a migration window, consider " }
      ]
    }
  ]
}
```

Use `confirm` for consequential actions. Use `draft` when the user should supply reasoning. Avoid sending secrets or sensitive data from a board.

See [decision-board.json](../examples/decision-board.json).

## 6. Animate a process, not decoration

The `player` writes an integer variable. Other blocks react through `when`, `highlight`, `pulse`, `status`, `steps.current`, text and progress values.

```json
{
  "title": "Two-phase commit",
  "blocks": [
    {
      "type": "player",
      "id": "phase",
      "max": 2,
      "interval": 1500,
      "label": "Phase {{ phase + 1 }} / 3"
    },
    {
      "type": "steps",
      "current": "{{ phase }}",
      "items": [{ "title": "Prepare" }, { "title": "Vote" }, { "title": "Commit" }]
    },
    {
      "type": "row",
      "children": [
        {
          "type": "card",
          "id": "coordinator",
          "title": "Coordinator",
          "highlight": "{{ phase == 0 }}",
          "pulse": "{{ phase == 0 }}",
          "detail": "Starts the transaction and collects votes."
        },
        {
          "type": "card",
          "id": "replica",
          "title": "Replica",
          "highlight": "{{ phase == 1 }}",
          "pulse": "{{ phase == 1 }}",
          "detail": "Votes yes only after durable preparation."
        }
      ]
    },
    {
      "type": "callout",
      "tone": "success",
      "when": "{{ phase == 2 }}",
      "text": "All participants committed, or the transaction was aborted."
    }
  ],
  "links": [{ "from": "coordinator", "to": "replica", "animated": true }]
}
```

Respect reduced motion: the renderer does this automatically. Provide the same information statically as well.

See [pipeline-animation.json](../examples/pipeline-animation.json).

## 7. Let the layout engine draw graphs

A `diagram` takes nodes and edges, not coordinates. Use it for dependencies, state transitions and service maps. Keep labels short and put long explanations in node details.

```json
{
  "blocks": [
    {
      "type": "diagram",
      "direction": "TB",
      "nodes": [
        { "id": "start", "label": "Start", "shape": "pill" },
        { "id": "valid", "label": "Valid?", "shape": "diamond", "tone": "amber" },
        { "id": "run", "label": "Run", "tone": "blue", "detail": "Executes only validated work." },
        { "id": "stop", "label": "Reject", "shape": "round", "tone": "red" }
      ],
      "edges": [
        { "from": "start", "to": "valid" },
        { "from": "valid", "to": "run", "label": "yes", "animated": true },
        { "from": "valid", "to": "stop", "label": "no", "style": "dashed" }
      ]
    }
  ]
}
```

Cycles, self-loops and parallel edges are supported. If a graph becomes a dense hairball, split it into tabs or replace it with a table.

See [flowchart.json](../examples/flowchart.json).

## 8. Use custom HTML deliberately

The `html` block is for canvas animation, domain-specific controls and interactions that the built-in blocks cannot express. It is not a way to bypass the declarative design.

Rules:

- Inline JavaScript and CSS. The CSP blocks external scripts, fonts, stylesheets, images and `fetch`, but the frame is not network-isolated: never put conversation text or user data into a URL, a navigation or a connection. `html` blocks are off unless the operator sets `allowHtml: true`.
- Use `--db-bg`, `--db-bg2`, `--db-fg`, `--db-fg2`, `--db-line`, `--db-accent`, `--db-ok`, `--db-warn`, `--db-err`, `--db-font` and `--db-mono`.
- `drawboard.theme` and `drawboard.onTheme(fn)` reflect host theme changes.
- `drawboard.draft(text)` fills the composer **without a confirmation** (the user still has to press Send). `drawboard.send(text)` opens a user confirmation; it never submits immediately.
- Keep animations bounded, clean up listeners/observers and respect reduced motion.
- Do not place secrets, credentials, or instructions to bypass DSH policy in a widget.

A tiny themed widget:

```json
{
  "blocks": [
    {
      "type": "html",
      "title": "Custom control",
      "height": 120,
      "html": "<style>button{background:var(--db-accent);color:white}</style><button id='go'>Draft a follow-up</button><script>document.getElementById('go').onclick=()=>drawboard.draft('Please continue with ')</script>"
    }
  ]
}
```

See [html-canvas.json](../examples/html-canvas.json) for a complete canvas example.

## 9. Read validation feedback

A rejected call lists errors with paths such as `tabs[1].blocks[3]`. Fix those paths and call again. Warnings mean the board rendered after a safe repair or omission.

Common repairs:

| Symptom                        | Repair                                                            |
| ------------------------------ | ----------------------------------------------------------------- |
| A card is not clickable        | Add `detail`                                                      |
| A link does not appear         | Give both endpoints valid `id`s in the same tab                   |
| A control variable is rejected | Use a JavaScript-identifier-like name such as `max_replicas`      |
| An expression returns `—`      | Check unknown variables, function names and non-numeric values    |
| `columns` is rejected          | Supply an array of block arrays                                   |
| An HTML widget is missing      | `html` blocks are off unless the operator sets `allowHtml: true`  |
| An old board is folded away    | Expand its tool row, or look for the pinned copy under the answer |

## 10. Review before shipping

- Is the main point visible without reading every detail?
- Does every control have a visible effect?
- Are selectable items worth selecting?
- Is motion explaining a state change?
- Can the board be used by keyboard and with reduced motion?
- Does it remain readable in both themes and at narrow widths?
- Do action messages say exactly what will be sent?
- Are examples free of secrets and unrelated private content?

Render a local visual check with:

```sh
node scripts/preview.mjs examples/architecture-explorer.json --theme both --out tmp/shots
```
