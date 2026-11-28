# Changelog

All notable changes to DrawBoard are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- A `subagents` option (boolean, default `true`, which changes nothing). With `subagents: false` the `draw_board` tool and the `drawboard` skill are hidden from subagents (the `subagent` and `subagent_fork` tools, and the one-shot and long-lived agents an agent team plugin starts) and stay available to the main agent. The tool is registered with a `when` condition that checks the session header's `origin: "subagent"`, and only that: a conversation you fork yourself has no origin and no `parentSession`, so it counts as a main agent and keeps the tool and the skill. The skill gets a same-name, non-invocable entry on each subagent's own context, released when the agent is disposed and when the plugin scope unloads. It is cost and noise control, not a security boundary: where DSH cannot tell, the tool and the skill stay available.
- What `subagents: false` does not hide: it acts on subagents that are alive. The Web `/` menu of a stored subagent conversation with no live agent behind it may still list `drawboard`. A `subagent_fork` copies the parent's finished events, so the skill catalog text and any skill body the parent had loaded stay in the child's history; the child is no longer offered or given the skill, but the old messages cannot be erased. An agent that another plugin starts without `origin: "subagent"` in its session header counts as a main agent and keeps the tool and the skill.

## [0.1.0] - 2026-11-28

### Added

- Native `draw_board` Host tool with actionable validation errors and compact results.
- Tabbed, theme-aware boards rendered inline in the DSH conversation, with live and pinned views.
- Nestable selectable cards, bottom/side/inline detail panels, and measured links between blocks.
- Stack, row, grid and independent-column layouts.
- Text, headings, key/value grids, lists, sortable tables, code, chips, callouts and steps.
- Stats, sparklines, progress indicators, six chart kinds, and automatically laid-out diagrams.
- Sliders, toggles, choices, inputs, action buttons, and a play/pause/scrub animation player.
- A safe, side-effect-free expression language for reactive text and dynamic properties.
- Sandboxed, network-less custom HTML widgets with theme sync, validated messaging and explicit user confirmation.
- On-demand `drawboard` skill, board specification, authoring guide, bilingual README and public examples.
- Dependency-free preview/screenshot tool using the real renderer and a local Chromium-based browser.
- Unit, integration, security, hostile-input and production-bundle tests; CI for Node 20/22 on Linux and Windows.

[0.1.0]: https://github.com/hairen-org/DrawBoard/releases/tag/v0.1.0
