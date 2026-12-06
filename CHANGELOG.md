# Changelog

All notable changes to DrawBoard are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-06

### Added

- Native `draw_board` Host tool with actionable validation errors and compact results.
- Tabbed, theme-aware boards rendered inline in the DSH conversation, with live and pinned views.
- Nestable selectable cards, bottom/side/inline detail panels, and measured links between blocks.
- Stack, row, grid and independent-column layouts.
- Text, headings, key/value grids, lists, sortable tables, code, chips, callouts and steps.
- Stats, sparklines, progress indicators, six chart kinds, and automatically laid-out diagrams.
- Sliders, toggles, choices, inputs, action buttons (with mandatory pre-send message preview and confirmation), and a play/pause/scrub animation player.
- Safe, side-effect-free expression language for reactive text and dynamic properties, clipped at every intermediate evaluation step.
- Opt-in (`allowHtml: false` by default, fail-closed) sandboxed custom HTML widgets with theme sync, validated messaging, and host-rendered send/link confirmation.
- `subagents` configuration option (boolean, default `true`; `false` hides `draw_board` and the `drawboard` skill from subagents while keeping them on the main agent).
- On-demand `drawboard` skill, board specification, authoring guide, bilingual README & DSH plugin detail docs, visual diagrams, and 13 runnable examples.
- Dependency-free headless Chromium preview/asset generator, privacy scanner, and comprehensive unit, fuzz, a11y, security, and bundle test suites.

[0.1.0]: https://github.com/chengyuchen1037/DrawBoard/releases/tag/v0.1.0
