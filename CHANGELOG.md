# Changelog

All notable changes to DrawBoard are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Security

- **Default change:** `html` blocks are now off unless the operator sets `allowHtml: true` (Host default, browser initial state and the `cordis.patch.yml` example row). The frame CSP blocks `fetch`, images, CSS links, forms and subframes, but a script inside the frame can still navigate the frame, open a WebRTC connection or trigger `dns-prefetch`. The Block gallery and Canvas widget examples need `allowHtml: true`.
- The switch fails closed: an unrecognised Host value (`off`, `no`, `0`) and a slow, failed or malformed `/drawboard/config.json` answer leave `html` off, as does a board provider or normalizer that is not told `allowHtml: true`. The README, SECURITY.md, docs, skill, source comments and example text no longer call the frame network-less; `test/security-claims.test.js` guards the wording.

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
