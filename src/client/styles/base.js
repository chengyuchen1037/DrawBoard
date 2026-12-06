// Base stylesheet: tokens, tones, board chrome, layout, cards, content blocks, links overlay,
// skeleton. Owner: renderer-core. One CSS string (default export); class prefix `dbd-`.
//
// Rules of the house (docs/ARCHITECTURE.md §4.3):
//  * host colours only through `--dsw-alias-*` tokens (with fallbacks); the only literal colours
//    are the fixed artwork tones (blue/teal/pink/purple/orange), always blended with color-mix()
//    over --dbd-bg so they sit right on light and dark surfaces;
//  * every animation lives behind `.dbd-root[data-motion="on"]`;
//  * responsive behaviour uses container queries on `.dbd-root` (name: dbd).
//
// Tone contract (for every block, including renderer-extras): an element with `data-tone="x"`
// gets `--tone` (solid), `--tone-text` (readable text), `--tone-bg` (pale surface),
// `--tone-line` (border) and `--dbd-sel` (selection colour: the tone, or the accent for
// neutral). Custom properties inherit, so consumers must apply `--tone-*` only on elements that
// carry their own `data-tone` (see `.dbd-chip` for the pattern).

/** Fixed artwork hues; blended over the board background at use. */
const ARTWORK = {
  blue: '#3b82f6',
  teal: '#14b8a6',
  pink: '#ec4899',
  purple: '#8b5cf6',
  orange: '#f97316',
}

const artworkTones = Object.entries(ARTWORK)
  .map(
    ([name, hex]) =>
      `.dbd-root [data-tone="${name}"] { --tone: color-mix(in srgb, ${hex} 88%, var(--dbd-bg)); }`,
  )
  .join('\n')

const artworkAccents = Object.entries(ARTWORK)
  .map(
    ([name, hex]) =>
      `.dbd-root[data-accent="${name}"] { --dbd-accent: color-mix(in srgb, ${hex} 88%, var(--dbd-bg)); }`,
  )
  .join('\n')

const gridColumns = [1, 2, 3, 4, 5, 6]
  .map(
    (n) => `.dbd-grid[data-cols="${n}"] { grid-template-columns: repeat(${n}, minmax(0, 1fr)); }`,
  )
  .join('\n')
const gridMedium = [3, 4, 5, 6]
  .map((n) => `  .dbd-grid[data-cols="${n}"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }`)
  .join('\n')
const kvColumns = [2, 3]
  .map((n) => `.dbd-kv[data-cols="${n}"] { grid-template-columns: repeat(${n}, minmax(0, 1fr)); }`)
  .join('\n')

export default `/* drawboard base */

/* ---------- tokens ---------- */
.dbd-root {
  --dbd-bg: var(--dsw-alias-bg-layer-1, Canvas);
  --dbd-bg2: var(--dsw-alias-bg-layer-2, color-mix(in srgb, CanvasText 4%, Canvas));
  --dbd-fg: var(--dsw-alias-label-primary, CanvasText);
  --dbd-fg2: var(--dsw-alias-label-secondary, color-mix(in srgb, CanvasText 60%, Canvas));
  --dbd-line: var(--dsw-alias-border-l1, color-mix(in srgb, CanvasText 12%, Canvas));
  --dbd-line2: var(--dsw-alias-border-l2, color-mix(in srgb, CanvasText 22%, Canvas));
  --dbd-accent: var(--dsw-alias-brand-primary, #d97757);
  --dbd-ok: var(--dsw-alias-state-success-primary, #2f9e62);
  --dbd-warn: var(--dsw-alias-state-warn-primary, #d99a2b);
  --dbd-err: var(--dsw-alias-state-error-primary, #d4495a);
  --dbd-radius: 10px;
  --dbd-gap-sm: 6px;
  --dbd-gap-md: 12px;
  --dbd-gap-lg: 20px;
  --dbd-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  /* derived (no extra host tokens) */
  --dbd-surface: color-mix(in srgb, var(--dbd-fg) 3%, var(--dbd-bg));
  --dbd-hover: color-mix(in srgb, var(--dbd-fg) 5.5%, var(--dbd-bg));
  --dbd-accent-text: color-mix(in srgb, var(--dbd-accent) 78%, var(--dbd-fg));
  --dbd-sel: var(--dbd-accent);
  --dbd-sel-text: var(--dbd-accent-text);
  --dbd-focus: var(--dbd-accent);
}
${artworkAccents}
.dbd-root[data-accent="green"] { --dbd-accent: var(--dbd-ok); }
.dbd-root[data-accent="amber"] { --dbd-accent: var(--dbd-warn); }
.dbd-root[data-accent="red"] { --dbd-accent: var(--dbd-err); }
.dbd-root[data-accent="neutral"] { --dbd-accent: var(--dbd-fg2); }

/* ---------- tones ---------- */
.dbd-root [data-tone="neutral"] { --tone: var(--dbd-fg2); }
.dbd-root [data-tone="brand"] { --tone: var(--dbd-accent); }
.dbd-root [data-tone="green"] { --tone: var(--dbd-ok); }
.dbd-root [data-tone="amber"] { --tone: var(--dbd-warn); }
.dbd-root [data-tone="red"] { --tone: var(--dbd-err); }
${artworkTones}
.dbd-root [data-tone] {
  --tone-text: color-mix(in srgb, var(--tone) 76%, var(--dbd-fg));
  --tone-bg: color-mix(in srgb, var(--tone) 9%, var(--dbd-bg));
  --tone-line: color-mix(in srgb, var(--tone) 34%, var(--dbd-line));
  --dbd-sel: var(--dbd-accent);
  --dbd-sel-text: var(--dbd-accent-text);
}
.dbd-root [data-tone]:not([data-tone="neutral"]) {
  --dbd-sel: var(--tone);
  --dbd-sel-text: var(--tone-text);
}

/* ---------- root ---------- */
.dbd-root {
  container-type: inline-size;
  container-name: dbd;
  box-sizing: border-box;
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  overflow: hidden;
  font: inherit;
  font-size: 0.93em;
  line-height: 1.5;
  color: var(--dbd-fg);
  background: var(--dbd-bg);
  border: 1px solid var(--dbd-line);
  border-radius: var(--dbd-radius);
  text-align: start;
}
.dbd-root *, .dbd-root *::before, .dbd-root *::after { box-sizing: border-box; }
.dbd-root :where(button, [role="button"], [role="tab"], a, input, select, textarea, summary, [tabindex]):focus-visible {
  outline: 2px solid var(--dbd-focus);
  outline-offset: 2px;
}
.dbd-sr {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}

/* ---------- shared bits ---------- */
.dbd-iconbtn {
  appearance: none; flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; padding: 0; margin: 0; border: 0; border-radius: 6px;
  background: transparent; color: var(--dbd-fg2); font: inherit; cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}
.dbd-iconbtn:hover { background: var(--dbd-hover); color: var(--dbd-fg); }
.dbd-btn {
  appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  padding: 5px 11px; margin: 0; border: 1px solid var(--dbd-line2); border-radius: 7px;
  background: var(--dbd-bg); color: var(--dbd-fg); font: inherit; font-size: 0.92em; line-height: 1.25;
  cursor: pointer; transition: background-color 0.12s ease, border-color 0.12s ease;
}
.dbd-btn:hover { background: var(--dbd-hover); }
.dbd-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.dbd-badge {
  --tone: var(--dbd-accent);
  --tone-text: var(--dbd-accent-text);
  flex: none; margin-left: auto; align-self: flex-start;
  padding: 0 7px; border-radius: 999px; white-space: nowrap;
  font-family: var(--dbd-mono); font-size: 0.76em; line-height: 1.65;
  color: var(--dbd-accent-text);
  background: color-mix(in srgb, var(--dbd-accent) 11%, var(--dbd-bg));
  border: 1px solid color-mix(in srgb, var(--dbd-accent) 28%, var(--dbd-line));
}
.dbd-badge[data-tone]:not([data-tone="neutral"]) {
  color: var(--tone-text);
  background: var(--tone-bg);
  border-color: var(--tone-line);
}
.dbd-icon { flex: none; }
.dbd-icon-text { display: inline-flex; align-items: center; justify-content: center; line-height: 1; }

/* ---------- header, tabs ---------- */
.dbd-head {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 6px 16px; padding: 11px 14px; border-bottom: 1px solid var(--dbd-line);
}
.dbd-head-main { display: flex; align-items: center; gap: 8px; min-width: 0; }
.dbd-head-icon { display: inline-flex; flex: none; color: var(--dbd-accent-text); }
.dbd-title { min-width: 0; font-weight: 700; font-size: 1.08em; line-height: 1.3; overflow-wrap: anywhere; }
.dbd-head-side { display: flex; align-items: center; gap: 10px; margin-left: auto; min-width: 0; }
.dbd-subtitle {
  min-width: 0; font-family: var(--dbd-mono); font-size: 0.8em; color: var(--dbd-fg2);
  text-align: end; overflow-wrap: anywhere;
}
.dbd-toolbar { display: flex; align-items: center; gap: 2px; flex: none; }

.dbd-tabs {
  position: relative; display: flex; gap: 2px; padding: 0 10px; overflow-x: auto; scrollbar-width: none;
  box-shadow: inset 0 -1px 0 var(--dbd-line);
}
.dbd-tabs::-webkit-scrollbar { display: none; }
.dbd-tab {
  appearance: none; flex: none; display: inline-flex; align-items: center; gap: 6px;
  margin: 0; padding: 9px 12px 8px; border: 0; border-bottom: 2px solid transparent;
  background: none; color: var(--dbd-fg2); font: inherit; font-size: 0.95em; white-space: nowrap;
  cursor: pointer; transition: color 0.12s ease, border-color 0.12s ease;
}
.dbd-tab:hover { color: var(--dbd-fg); }
.dbd-tab[aria-selected="true"] { color: var(--dbd-fg); font-weight: 600; border-bottom-color: var(--dbd-accent); }
.dbd-tab:focus-visible { outline-offset: -2px; border-radius: 6px; }

/* ---------- body & detail ---------- */
.dbd-main { display: flex; flex-direction: column; min-width: 0; }
.dbd-body { flex: 1 1 auto; min-width: 0; padding: 14px; }
.dbd-body[data-scroll="true"] { overflow: auto; scrollbar-width: thin; }
.dbd-body-inner { position: relative; display: flex; flex-direction: column; gap: var(--dbd-gap-md); min-width: 0; }
.dbd-detail {
  position: relative; min-width: 0; padding: 12px 14px;
  background: var(--dbd-bg2); border-top: 1px solid var(--dbd-line);
}
.dbd-detail:not([data-empty]) .dbd-detail-head { padding-inline-end: 30px; }
.dbd-detail-close { position: absolute; top: 8px; inset-inline-end: 8px; }
.dbd-detail-hint { padding: 4px 0; color: var(--dbd-fg2); font-size: 0.9em; text-align: center; }
.dbd-detail-view { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.dbd-detail-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 14px; }
.dbd-detail-title {
  min-width: 0; font-family: var(--dbd-mono); font-weight: 600; font-size: 0.95em;
  color: var(--dbd-sel-text); overflow-wrap: anywhere;
}
.dbd-detail-meta { margin-inline-start: auto; font-family: var(--dbd-mono); font-size: 0.8em; color: var(--dbd-fg2); text-align: end; }
.dbd-detail-text { font-size: 0.95em; }
.dbd-detail-blocks { display: flex; flex-direction: column; gap: var(--dbd-gap-md); min-width: 0; }
.dbd-foot { padding: 8px 14px; border-top: 1px solid var(--dbd-line); color: var(--dbd-fg2); font-size: 0.84em; }

@container dbd (min-width: 720px) {
  .dbd-main[data-detail="side"] { flex-direction: row; align-items: stretch; }
  .dbd-main[data-detail="side"] > .dbd-body { flex: 1 1 0; }
  .dbd-main[data-detail="side"] > .dbd-detail {
    flex: 0 0 min(36%, 340px); border-top: 0; border-inline-start: 1px solid var(--dbd-line);
  }
}
@container dbd (max-width: 420px) {
  .dbd-head-side { width: 100%; justify-content: space-between; }
  .dbd-subtitle { text-align: start; }
}

/* ---------- block wrapper & layout ---------- */
.dbd-block { min-width: 0; }
.dbd-block-error {
  display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 8px;
  border: 1px dashed var(--dbd-line2); background: var(--dbd-bg2); color: var(--dbd-fg2); font-size: 0.88em;
}
.dbd-block-error-icon {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 16px; height: 16px; border-radius: 50%; background: var(--dbd-warn); color: var(--dbd-bg);
  font-size: 11px; font-weight: 700; line-height: 1;
}

.dbd-stack, .dbd-hstack, .dbd-grid, .dbd-columns, .dbd-column { gap: var(--dbd-gap-md); }
.dbd-stack[data-gap="sm"], .dbd-hstack[data-gap="sm"], .dbd-grid[data-gap="sm"], .dbd-columns[data-gap="sm"],
.dbd-columns[data-gap="sm"] > .dbd-column { gap: var(--dbd-gap-sm); }
.dbd-stack[data-gap="lg"], .dbd-hstack[data-gap="lg"], .dbd-grid[data-gap="lg"], .dbd-columns[data-gap="lg"],
.dbd-columns[data-gap="lg"] > .dbd-column { gap: var(--dbd-gap-lg); }

/* columns host architecture flows: leave room between them for link arrows */
.dbd-columns { column-gap: calc(var(--dbd-gap-md) * 2.2); }
.dbd-columns[data-gap="sm"] { column-gap: calc(var(--dbd-gap-sm) * 2.5); }
.dbd-columns[data-gap="lg"] { column-gap: calc(var(--dbd-gap-lg) * 1.8); }

.dbd-stack { display: flex; flex-direction: column; min-width: 0; }
.dbd-stack[data-align="start"] { align-items: flex-start; }
.dbd-stack[data-align="center"] { align-items: center; }
.dbd-stack[data-align="end"] { align-items: flex-end; }

.dbd-hstack { display: flex; flex-wrap: wrap; min-width: 0; align-items: stretch; }
.dbd-hstack[data-wrap="false"] { flex-wrap: nowrap; }
.dbd-hstack[data-align="start"] { align-items: flex-start; }
.dbd-hstack[data-align="center"] { align-items: center; }
.dbd-hstack[data-align="end"] { align-items: flex-end; }
.dbd-hstack[data-justify="center"] { justify-content: center; }
.dbd-hstack[data-justify="end"] { justify-content: flex-end; }
.dbd-hstack[data-justify="between"] { justify-content: space-between; }
.dbd-hstack > .dbd-block {
  flex: var(--dbd-grow, 1) 1 var(--dbd-basis, 0%);
  min-width: var(--dbd-minw, min(160px, 100%));
}
.dbd-hstack[data-wrap="false"] > .dbd-block { min-width: 0; }
.dbd-hstack > .dbd-block, .dbd-grid > .dbd-block { display: flex; flex-direction: column; }
.dbd-hstack > .dbd-block > *, .dbd-grid > .dbd-block > * { flex: 1 1 auto; }

.dbd-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(var(--dbd-min, 200px), 100%), 1fr)); min-width: 0; }
${gridColumns}
.dbd-grid > .dbd-block { grid-column: span var(--dbd-span, 1); }

.dbd-columns { display: grid; grid-template-columns: var(--dbd-cols, minmax(0, 1fr)); align-items: start; min-width: 0; }
.dbd-column { display: flex; flex-direction: column; min-width: 0; }

@container dbd (max-width: 559px) {
${gridMedium}
  .dbd-grid > .dbd-block { grid-column: auto; }
  .dbd-columns { grid-template-columns: minmax(0, 1fr); }
  .dbd-kv[data-cols] { grid-template-columns: minmax(0, 1fr); }
}
@container dbd (max-width: 379px) {
  .dbd-grid[data-cols]:not([data-cols="auto"]) { grid-template-columns: minmax(0, 1fr); }
}

/* ---------- card ---------- */
.dbd-card {
  position: relative; display: flex; flex-direction: column; gap: 8px; min-width: 0;
  padding: 12px 14px; border-radius: var(--dbd-radius);
  background: var(--dbd-surface); border: 1px solid var(--dbd-line);
  transition: border-color 0.14s ease, box-shadow 0.14s ease, background-color 0.14s ease;
}
.dbd-card .dbd-card { background: var(--dbd-bg); }
.dbd-card[data-compact="true"] { padding: 8px 10px; gap: 6px; }
.dbd-card[data-tone]:not([data-tone="neutral"]) { background: var(--tone-bg); border-color: var(--tone-line); }
.dbd-card[data-selectable="true"] { cursor: pointer; }
.dbd-card[data-selectable="true"]:hover { border-color: var(--dbd-line2); background: var(--dbd-hover); }
.dbd-card[data-selectable="true"][data-tone]:not([data-tone="neutral"]):hover { border-color: var(--tone); }
.dbd-card[data-selected="true"],
.dbd-card[data-selected="true"]:hover { border-color: var(--dbd-sel); box-shadow: 0 0 0 1px var(--dbd-sel); }
.dbd-card[data-highlight="true"] { border-color: var(--dbd-sel); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dbd-sel) 55%, transparent); }
.dbd-card[data-selected="true"][data-highlight="true"] { box-shadow: 0 0 0 1px var(--dbd-sel), 0 0 0 4px color-mix(in srgb, var(--dbd-sel) 30%, transparent); }
.dbd-card:focus-visible { outline: 2px solid var(--dbd-focus); outline-offset: 2px; }
.dbd-card::after {
  content: ""; position: absolute; inset: -1px; border-radius: inherit; pointer-events: none; box-shadow: 0 0 0 0 transparent;
}

.dbd-card-head { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 4px 8px; width: 100%; min-width: 0; text-align: start; }
button.dbd-card-head {
  appearance: none; margin: 0; padding: 0; border: 0; border-radius: 6px; background: none;
  color: inherit; font: inherit; cursor: pointer;
}
.dbd-card-icon { flex: none; display: inline-flex; margin-top: 0.14em; color: var(--dbd-fg2); }
.dbd-card[data-tone]:not([data-tone="neutral"]) > .dbd-card-head .dbd-card-icon { color: var(--tone-text); }
/* a small flex-basis lets the badge drop to its own line before a title word has to break */
.dbd-card-titles { flex: 1 1 4em; min-width: min-content; display: flex; flex-direction: column; gap: 1px; }
.dbd-card-title { font-weight: 700; line-height: 1.35; overflow-wrap: break-word; }
.dbd-card-title[data-mono="true"] { font-family: var(--dbd-mono); font-size: 0.94em; }
.dbd-card-sub { color: var(--dbd-fg2); font-size: 0.88em; line-height: 1.4; overflow-wrap: break-word; }
.dbd-card-text { color: var(--dbd-fg2); font-size: 0.9em; }
.dbd-card-children { display: flex; flex-direction: column; gap: var(--dbd-gap-sm); min-width: 0; }
.dbd-card-detail { margin-top: 2px; padding-top: 10px; border-top: 1px dashed var(--dbd-line2); cursor: auto; }
.dbd-chevron { flex: none; margin-top: 0.32em; color: var(--dbd-fg2); transition: transform 0.15s ease; }
.dbd-card[data-open="false"] > .dbd-card-head .dbd-chevron { transform: rotate(-90deg); }

/* status dot: shape + colour (never colour only) */
.dbd-dot {
  --dot: var(--dbd-fg2);
  flex: none; display: inline-block; width: 10px; height: 10px; margin-top: 0.42em;
  border-radius: 50%; background: var(--dot);
}
.dbd-dot[data-status="ok"] { --dot: var(--dbd-ok); }
.dbd-dot[data-status="warn"] { --dot: var(--dbd-warn); border-radius: 0; clip-path: polygon(50% 6%, 100% 94%, 0 94%); }
.dbd-dot[data-status="error"] { --dot: var(--dbd-err); border-radius: 2px; }
.dbd-dot[data-status="running"] {
  --dot: var(--dbd-accent); background: radial-gradient(circle, var(--dot) 0 34%, transparent 38%);
  border: 1.5px solid var(--dot);
}
.dbd-dot[data-status="idle"] { --dot: var(--dbd-fg2); background: transparent; border: 1.5px solid var(--dot); }

/* ---------- text, heading, rich text ---------- */
.dbd-text { line-height: 1.55; min-width: 0; overflow-wrap: anywhere; }
.dbd-text[data-size="sm"] { font-size: 0.88em; }
.dbd-text[data-size="lg"] { font-size: 1.15em; line-height: 1.45; }
.dbd-text[data-align="center"] { text-align: center; }
.dbd-text[data-align="end"] { text-align: end; }
.dbd-text[data-muted="true"] { color: var(--dbd-fg2); }
.dbd-text[data-mono="true"] { font-family: var(--dbd-mono); font-size: 0.92em; }
.dbd-text[data-tone]:not([data-tone="neutral"]) { color: var(--tone-text); }

.dbd-heading { display: flex; align-items: center; gap: 8px; font-weight: 700; line-height: 1.3; min-width: 0; }
.dbd-heading[data-level="1"] { font-size: 1.4em; letter-spacing: -0.01em; }
.dbd-heading[data-level="2"] { font-size: 1.12em; }
.dbd-heading[data-level="3"] { font-size: 0.95em; color: var(--dbd-fg2); }
.dbd-heading-icon { display: inline-flex; color: var(--dbd-accent-text); }
.dbd-heading-text { min-width: 0; overflow-wrap: anywhere; }

.dbd-rt > :first-child { margin-top: 0; }
.dbd-rt > :last-child { margin-bottom: 0; }
.dbd-rt-p { margin: 0 0 0.6em; }
.dbd-rt-h { margin: 0.8em 0 0.35em; font-weight: 700; line-height: 1.3; }
.dbd-rt-h[data-level="1"] { font-size: 1.25em; }
.dbd-rt-h[data-level="2"] { font-size: 1.12em; }
.dbd-rt-h[data-level="3"] { font-size: 1em; }
.dbd-rt-list { margin: 0 0 0.6em; padding-inline-start: 1.3em; }
.dbd-rt-list li { margin: 0.12em 0; }
.dbd-rt-code {
  padding: 0.08em 0.38em; border-radius: 5px; font-family: var(--dbd-mono); font-size: 0.9em;
  background: var(--dbd-bg2); border: 1px solid var(--dbd-line); overflow-wrap: anywhere;
}
.dbd-rt-pre {
  margin: 0.5em 0; padding: 10px 12px; border-radius: 8px; overflow: auto;
  font-family: var(--dbd-mono); font-size: 0.86em; line-height: 1.55;
  background: var(--dbd-bg2); border: 1px solid var(--dbd-line);
}
.dbd-rt-quote { margin: 0.5em 0; padding: 0.05em 0 0.05em 12px; border-inline-start: 3px solid var(--dbd-line2); color: var(--dbd-fg2); }
.dbd-rt-hr { margin: 0.8em 0; border: 0; border-top: 1px solid var(--dbd-line); }
.dbd-rt-a { color: var(--dbd-accent-text); text-decoration: underline; text-underline-offset: 2px; }
.dbd-rt-a:hover { text-decoration-thickness: 2px; }

.dbd-divider { margin: 2px 0; border-top: 1px solid var(--dbd-line); }
.dbd-divider[data-labeled="true"] {
  display: flex; align-items: center; gap: 10px; border-top: 0;
  color: var(--dbd-fg2); font-size: 0.8em; letter-spacing: 0.06em; text-transform: uppercase;
}
.dbd-divider[data-labeled="true"]::before, .dbd-divider[data-labeled="true"]::after {
  content: ""; flex: 1 1 0; border-top: 1px solid var(--dbd-line);
}

/* ---------- kv ---------- */
.dbd-kv { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0 var(--dbd-gap-lg); margin: 0; min-width: 0; }
${kvColumns}
.dbd-kv-row {
  display: flex; align-items: baseline; justify-content: space-between; gap: 12px;
  padding: 6px 0; border-bottom: 1px solid var(--dbd-line); min-width: 0;
}
.dbd-kv[data-cols="1"] > .dbd-kv-row:last-child { border-bottom: 0; }
.dbd-kv-k { margin: 0; color: var(--dbd-fg2); font-size: 0.92em; overflow-wrap: anywhere; }
.dbd-kv-v { margin: 0; min-width: 0; font-weight: 500; text-align: end; overflow-wrap: anywhere; }
.dbd-kv-v[data-mono="true"] { font-family: var(--dbd-mono); font-size: 0.92em; }
.dbd-kv-v[data-tone]:not([data-tone="neutral"]) { color: var(--tone-text); }

/* ---------- list ---------- */
.dbd-list { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none; counter-reset: dbd-li; min-width: 0; }
.dbd-li { min-width: 0; counter-increment: dbd-li; }
.dbd-item {
  display: flex; align-items: flex-start; gap: 8px; min-width: 0; padding: 5px 8px;
  border: 1px solid transparent; border-radius: 8px;
  transition: border-color 0.14s ease, box-shadow 0.14s ease, background-color 0.14s ease;
}
.dbd-item::before {
  content: ""; flex: none; width: 5px; height: 5px; margin-top: 0.68em; border-radius: 50%;
  background: var(--dbd-fg2);
}
ol.dbd-list > .dbd-li > .dbd-item::before {
  content: counter(dbd-li) "."; width: auto; min-width: 1.5em; height: auto; margin-top: 0; border-radius: 0;
  background: none; color: var(--dbd-fg2); font-variant-numeric: tabular-nums;
}
.dbd-item[data-has-icon="true"]::before { display: none; }
.dbd-item-icon { flex: none; display: inline-flex; margin-top: 0.22em; color: var(--dbd-fg2); }
.dbd-item-text { min-width: 0; overflow-wrap: anywhere; }
.dbd-list[data-dense="true"] .dbd-item { padding: 2px 6px; }
.dbd-item[data-tone]:not([data-tone="neutral"]) .dbd-item-text,
.dbd-item[data-tone]:not([data-tone="neutral"]) .dbd-item-icon { color: var(--tone-text); }
.dbd-item[data-tone]:not([data-tone="neutral"])::before { background: var(--tone); }
.dbd-item[data-selectable="true"] { cursor: pointer; border-color: var(--dbd-line); background: var(--dbd-surface); }
.dbd-item[data-selectable="true"]:hover { border-color: var(--dbd-line2); background: var(--dbd-hover); }
.dbd-item[data-selected="true"],
.dbd-item[data-selected="true"]:hover { border-color: var(--dbd-sel); box-shadow: 0 0 0 1px var(--dbd-sel); }

/* ---------- table ---------- */
.dbd-table-wrap { overflow-x: auto; scrollbar-width: thin; border: 1px solid var(--dbd-line); border-radius: 8px; background: var(--dbd-bg); }
.dbd-table { width: 100%; border-collapse: collapse; font-size: 0.94em; }
.dbd-table-caption { padding: 8px 12px; color: var(--dbd-fg2); font-size: 0.88em; text-align: start; caption-side: top; }
.dbd-th {
  padding: 8px 12px; background: var(--dbd-bg2); border-bottom: 1px solid var(--dbd-line);
  color: var(--dbd-fg2); font-size: 0.84em; font-weight: 600; letter-spacing: 0.02em; text-align: start; white-space: nowrap;
}
.dbd-td { padding: 8px 12px; border-bottom: 1px solid var(--dbd-line); vertical-align: top; overflow-wrap: anywhere; }
.dbd-tr:last-child > .dbd-td { border-bottom: 0; }
.dbd-table[data-dense="true"] .dbd-th, .dbd-table[data-dense="true"] .dbd-td { padding: 4px 10px; }
.dbd-table[data-striped="true"] > tbody > .dbd-tr:nth-child(even) { background: color-mix(in srgb, var(--dbd-fg) 2.6%, var(--dbd-bg)); }
.dbd-th[data-align="center"], .dbd-td[data-align="center"] { text-align: center; }
.dbd-th[data-align="end"], .dbd-td[data-align="end"] { text-align: end; }
.dbd-td[data-mono="true"] { font-family: var(--dbd-mono); font-size: 0.92em; }
.dbd-td[data-tone]:not([data-tone="neutral"]) { color: var(--tone-text); }
/* (prefixed so they outrank the striping rule above) */
.dbd-table > tbody > .dbd-tr[data-tone]:not([data-tone="neutral"]) { background: var(--tone-bg); }
.dbd-table > tbody > .dbd-tr[data-selectable="true"] { cursor: pointer; }
.dbd-table > tbody > .dbd-tr[data-selectable="true"]:hover { background: var(--dbd-hover); }
.dbd-table > tbody > .dbd-tr[data-selected="true"], .dbd-table > tbody > .dbd-tr[data-selected="true"]:hover {
  background: color-mix(in srgb, var(--dbd-sel) 9%, var(--dbd-bg));
  outline: 2px solid var(--dbd-sel); outline-offset: -2px;
}
.dbd-tr:focus-visible { outline: 2px solid var(--dbd-focus); outline-offset: -2px; }
.dbd-th-btn {
  appearance: none; display: inline-flex; align-items: center; gap: 6px; margin: 0; padding: 0;
  border: 0; background: none; color: inherit; font: inherit; letter-spacing: inherit; cursor: pointer;
}
.dbd-th-btn:hover { color: var(--dbd-fg); }
.dbd-sort::after { content: "\\2195"; font-size: 0.95em; opacity: 0.4; }
.dbd-sort[data-dir="asc"]::after { content: "\\2191"; opacity: 1; color: var(--dbd-accent-text); }
.dbd-sort[data-dir="desc"]::after { content: "\\2193"; opacity: 1; color: var(--dbd-accent-text); }

/* ---------- code ---------- */
.dbd-code { margin: 0; min-width: 0; overflow: hidden; border: 1px solid var(--dbd-line); border-radius: 8px; background: var(--dbd-bg2); }
.dbd-code-head {
  display: flex; align-items: center; gap: 8px; padding: 4px 6px 4px 12px;
  border-bottom: 1px solid var(--dbd-line); color: var(--dbd-fg2); font-family: var(--dbd-mono); font-size: 0.78em;
}
.dbd-code-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dbd-code-lang { flex: none; opacity: 0.8; }
.dbd-code-copy {
  appearance: none; flex: none; margin: 0; padding: 2px 8px; border: 1px solid transparent; border-radius: 6px;
  background: none; color: var(--dbd-fg2); font: inherit; cursor: pointer;
}
.dbd-code-copy:hover { background: var(--dbd-hover); color: var(--dbd-fg); }
.dbd-code-copy[data-state="copied"] { color: var(--dbd-ok); }
.dbd-code-copy[data-state="failed"] { color: var(--dbd-err); }
.dbd-code-pre {
  margin: 0; padding: 10px 14px; overflow: auto; scrollbar-width: thin;
  font-family: var(--dbd-mono); font-size: 0.84em; line-height: 1.55; tab-size: 2; white-space: pre;
}
.dbd-code[data-wrap="true"] .dbd-code-pre { white-space: pre-wrap; overflow-wrap: anywhere; }
/* host stylesheets often style \`pre code\`; the block itself already provides the chrome */
.dbd-code-pre > code, .dbd-rt-pre > code {
  display: block; padding: 0; border: 0; border-radius: 0; background: none; color: inherit; font: inherit; white-space: inherit;
}

/* ---------- chips ---------- */
.dbd-chips { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
.dbd-chip {
  --c-bg: var(--dbd-surface); --c-line: var(--dbd-line); --c-fg: var(--dbd-fg);
  display: inline-flex; align-items: center; gap: 5px; max-width: 100%; padding: 2px 10px;
  border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-bg); color: var(--c-fg);
  font-size: 0.86em; line-height: 1.5;
  transition: border-color 0.12s ease, box-shadow 0.12s ease, background-color 0.12s ease;
}
.dbd-chip[data-tone]:not([data-tone="neutral"]) { --c-bg: var(--tone-bg); --c-line: var(--tone-line); --c-fg: var(--tone-text); }
.dbd-chip-label { min-width: 0; overflow-wrap: anywhere; }
.dbd-chip[data-interactive="true"] { cursor: pointer; user-select: none; }
.dbd-chip[data-interactive="true"]:hover { border-color: var(--dbd-sel); }
.dbd-chip[aria-pressed="true"] { border-color: var(--dbd-sel); box-shadow: 0 0 0 1px var(--dbd-sel); }

/* ---------- callout ---------- */
.dbd-callout {
  display: flex; gap: 10px; min-width: 0; padding: 10px 12px; border-radius: 8px;
  background: var(--tone-bg); border: 1px solid var(--tone-line); border-inline-start: 3px solid var(--tone);
}
.dbd-callout-icon { flex: none; display: inline-flex; margin-top: 0.14em; color: var(--tone-text); }
.dbd-callout-body { min-width: 0; }
.dbd-callout-title { margin-bottom: 2px; font-weight: 700; }
.dbd-callout-text { font-size: 0.95em; }

/* ---------- links overlay ---------- */
.dbd-links { position: absolute; left: 0; top: 0; z-index: 2; overflow: visible; pointer-events: none; }
.dbd-link { --c: var(--dbd-fg2); }
.dbd-link[data-tone]:not([data-tone="neutral"]) { --c: var(--tone); }
.dbd-link-line { stroke: var(--c); stroke-width: 1.6; opacity: 0.9; }
.dbd-link[data-style="dashed"] .dbd-link-line { stroke-dasharray: 6 5; }
.dbd-link[data-style="dotted"] .dbd-link-line { stroke-dasharray: 1.5 4.5; stroke-linecap: round; }
.dbd-link-head { fill: var(--c); stroke: none; opacity: 0.95; }
.dbd-link-label {
  fill: var(--dbd-fg2); font-family: inherit; font-size: 11px;
  stroke: var(--dbd-bg); stroke-width: 4px; stroke-linejoin: round; paint-order: stroke;
}

/* ---------- skeleton ---------- */
.dbd-sk { gap: 14px; padding: 14px; }
.dbd-sk-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.dbd-sk-body { display: flex; flex-direction: column; gap: 10px; }
.dbd-sk-bar { display: block; height: 12px; max-width: 100%; border-radius: 6px; background-color: var(--dbd-bg2); }
.dbd-sk-cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 4px; }
.dbd-sk-card { display: block; height: 64px; border-radius: var(--dbd-radius); background-color: var(--dbd-bg2); border: 1px solid var(--dbd-line); }
@container dbd (max-width: 420px) { .dbd-sk-cards { grid-template-columns: minmax(0, 1fr); } }

/* ---------- motion (everything animated lives behind data-motion="on") ---------- */
@keyframes dbd-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes dbd-glow {
  0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--dbd-sel) 0%, transparent); }
  50% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--dbd-sel) 26%, transparent); }
}
@keyframes dbd-ping {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--dot) 50%, transparent); }
  100% { box-shadow: 0 0 0 7px transparent; }
}
@keyframes dbd-flow { to { stroke-dashoffset: -13; } }
@keyframes dbd-shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }

.dbd-root[data-motion="on"] .dbd-block {
  animation: dbd-in 0.34s cubic-bezier(0.2, 0.7, 0.2, 1) backwards;
  animation-delay: calc(var(--dbd-i, 0) * 38ms);
}
.dbd-root[data-motion="on"] .dbd-detail-view { animation: dbd-in 0.22s ease-out backwards; }
.dbd-root[data-motion="on"] .dbd-card[data-pulse="true"]::after { animation: dbd-glow 2.4s ease-in-out infinite; }
.dbd-root[data-motion="on"] .dbd-dot[data-status="running"] { animation: dbd-ping 1.5s ease-out infinite; }
.dbd-root[data-motion="on"] .dbd-link[data-animated="true"] .dbd-link-line { stroke-dasharray: 7 6; animation: dbd-flow 0.9s linear infinite; }
.dbd-root[data-motion="on"] .dbd-sk-bar, .dbd-root[data-motion="on"] .dbd-sk-card {
  background-image: linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--dbd-fg) 9%, transparent) 50%, transparent 100%);
  background-size: 200% 100%; animation: dbd-shimmer 1.5s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .dbd-root *, .dbd-root *::before, .dbd-root *::after { animation: none !important; transition: none !important; }
}
`
