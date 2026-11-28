# Changelog

All notable changes to DrawBoard are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Security

- A declarative action button no longer sends model-written text as the user's next message on a single click. An action with `send` now always opens the inline confirmation step first, which shows the exact text that will be sent ("Sends: …", in full and scrollable when long); Cancel and Escape send nothing. The text used to appear only in the button tooltip, which touch screens do not show, although SECURITY.md said it was visible before submission.
- A `confirm` message written by the model is shown above that text, never instead of it, and an empty `confirm` no longer skips the step. Actions without `send` (`draft`, `set`, `select`) behave as before.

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
