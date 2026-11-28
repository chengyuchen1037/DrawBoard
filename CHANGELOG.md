# Changelog

All notable changes to DrawBoard are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- Markdown heading detection can no longer take seconds on a long run of whitespace: a line such as `# a`, thousands of spaces, `x` backtracked cubically (about 3.5 s at 4,800 spaces), and a board with a few dozen of them froze the tab every time it was rendered. Lines longer than 200 characters are now read as paragraph text, which bounds the cost at about 1 ms per line (the pattern itself is unchanged and still superlinear), and trailing whitespace is trimmed in linear time.
- Expression results are clipped to the 10,000-character limit at every step (each function result and each string `+`), and `replace` stops building at the limit. Only the final value was cut before, so `replace(replace(x,'a',x),'a',…)` on a 2,000-character variable built a 4×10⁸-character intermediate string on every render.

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
