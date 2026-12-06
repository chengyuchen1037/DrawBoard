// Extras stylesheet: controls, metrics (stats / progress / steps), player, chart, diagram.
// Owner: renderer-extras. One CSS string (default export), class prefix `dbd-`.
//
// Same house rules as base.js: host colours only through the `--dbd-*` tokens, fixed artwork
// colours only via the tone contract (`data-tone` → `--tone`, `--tone-text`, `--tone-bg`,
// `--tone-line`), every animation behind `.dbd-root[data-motion="on"]`, container queries on
// the `dbd` container. Custom properties inherit, so each component derives its own colour
// (`--c`) from the tone of an element that really carries `data-tone`.

/** Native range input look, shared by the slider and the player scrubber. */
const range = (selector) => `
${selector} {
  --dbd-thumb: 16px;
  --fill: calc(var(--dbd-thumb) / 2 + (100% - var(--dbd-thumb)) * var(--p, 0));
  appearance: none; -webkit-appearance: none; display: block; width: 100%; height: 20px;
  margin: 0; padding: 0; background: transparent; cursor: pointer;
}
${selector}::-webkit-slider-runnable-track {
  height: 6px; border-radius: 999px;
  background: linear-gradient(to right, var(--dbd-accent) var(--fill), var(--dbd-line2) var(--fill));
}
${selector}::-webkit-slider-thumb {
  -webkit-appearance: none; appearance: none; width: var(--dbd-thumb); height: var(--dbd-thumb);
  margin-top: -5px; border-radius: 50%; background: var(--dbd-bg); border: 2px solid var(--dbd-accent);
  box-shadow: 0 1px 3px color-mix(in srgb, var(--dbd-fg) 25%, transparent);
}
${selector}::-moz-range-track { height: 6px; border-radius: 999px; background: var(--dbd-line2); }
${selector}::-moz-range-progress { height: 6px; border-radius: 999px; background: var(--dbd-accent); }
${selector}::-moz-range-thumb {
  box-sizing: border-box; width: var(--dbd-thumb); height: var(--dbd-thumb); border-radius: 50%;
  background: var(--dbd-bg); border: 2px solid var(--dbd-accent);
  box-shadow: 0 1px 3px color-mix(in srgb, var(--dbd-fg) 25%, transparent);
}
${selector}:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 4px color-mix(in srgb, var(--dbd-focus) 32%, transparent); }
${selector}:focus-visible::-moz-range-thumb { box-shadow: 0 0 0 4px color-mix(in srgb, var(--dbd-focus) 32%, transparent); }
${selector}:disabled { opacity: 0.5; cursor: not-allowed; }
`

// ---------------------------------------------------------------------------------------------
// controls
// ---------------------------------------------------------------------------------------------
const controls = `
/* ---------- controls (slider, toggle, choice, input, actions) ---------- */
.dbd-ctl { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.dbd-ctl-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 12px; min-width: 0; }
.dbd-ctl-label { font-weight: 600; line-height: 1.4; overflow-wrap: anywhere; }
.dbd-ctl-hint { color: var(--dbd-fg2); font-size: 0.86em; line-height: 1.45; }
.dbd-ctl-hint .dbd-rt-inline { color: inherit; }

/* slider */
${range('.dbd-slider-input')}
.dbd-slider-readout {
  flex: none; margin-inline-start: auto; font-family: var(--dbd-mono); font-size: 0.9em;
  font-variant-numeric: tabular-nums; color: var(--dbd-accent-text);
}
.dbd-slider-marks { position: relative; height: 1.5em; margin: -2px 8px 0; }
.dbd-slider-mark {
  position: absolute; top: 0; left: calc(var(--p) * 100%); transform: translateX(-50%);
  color: var(--dbd-fg2); font-family: var(--dbd-mono); font-size: 0.74em; font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dbd-slider-mark::before {
  content: ""; display: block; width: 1px; height: 4px; margin: 0 auto 1px; background: var(--dbd-line2);
}

/* toggle */
.dbd-toggle-btn {
  appearance: none; display: flex; align-items: center; gap: 10px; width: 100%; margin: 0; padding: 4px 0;
  border: 0; border-radius: 8px; background: none; color: inherit; font: inherit; text-align: start; cursor: pointer;
}
.dbd-toggle-track {
  position: relative; flex: none; width: 36px; height: 20px; border-radius: 999px;
  background: var(--dbd-line2);
}
.dbd-toggle-thumb {
  position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;
  background: var(--dbd-bg); box-shadow: 0 1px 3px color-mix(in srgb, var(--dbd-fg) 30%, transparent);
}
.dbd-toggle-btn[aria-checked="true"] .dbd-toggle-track { background: var(--dbd-accent); }
.dbd-toggle-btn[aria-checked="true"] .dbd-toggle-thumb { transform: translateX(16px); }
.dbd-toggle-btn:hover .dbd-toggle-track { filter: brightness(0.96); }
.dbd-toggle-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.dbd-toggle-state {
  flex: none; color: var(--dbd-fg2); font-family: var(--dbd-mono); font-size: 0.78em; text-transform: uppercase; letter-spacing: 0.04em;
}
.dbd-toggle[data-on="true"] .dbd-toggle-state { color: var(--dbd-accent-text); }

/* choice */
.dbd-choice-options { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
.dbd-choice-opt { position: relative; display: inline-flex; min-width: 0; max-width: 100%; cursor: pointer; }
.dbd-choice-opt[data-disabled="true"] { cursor: not-allowed; opacity: 0.5; }
.dbd-choice-input {
  appearance: none; position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; margin: 0;
  opacity: 0; cursor: inherit;
}
.dbd-choice-face {
  display: inline-flex; align-items: center; gap: 7px; min-width: 0; max-width: 100%; padding: 3px 12px;
  border: 1px solid var(--dbd-line2); border-radius: 999px; background: var(--dbd-bg);
  line-height: 1.5; transition: border-color 0.12s ease, background-color 0.12s ease, box-shadow 0.12s ease;
}
.dbd-choice-opt[data-tone]:not([data-tone="neutral"]) .dbd-choice-face { border-color: var(--tone-line); color: var(--tone-text); }
.dbd-choice-opt:hover .dbd-choice-face { background: var(--dbd-hover); }
.dbd-choice-opt[data-checked="true"] .dbd-choice-face {
  border-color: var(--dbd-sel); background: color-mix(in srgb, var(--dbd-sel) 11%, var(--dbd-bg));
  box-shadow: 0 0 0 1px var(--dbd-sel);
}
.dbd-choice-input:focus-visible + .dbd-choice-face { outline: 2px solid var(--dbd-focus); outline-offset: 2px; }
.dbd-choice-text { display: flex; flex-direction: column; min-width: 0; text-align: start; }
.dbd-choice-label { overflow-wrap: anywhere; }
.dbd-choice-hint { display: none; color: var(--dbd-fg2); font-size: 0.86em; line-height: 1.4; }
.dbd-choice-max { color: var(--dbd-fg2); font-size: 0.82em; font-family: var(--dbd-mono); }
.dbd-choice-max[data-full="true"] { color: var(--dbd-warn); }
/* the mark: a radio dot (single) or a checkbox square (multiple); pills show none */
.dbd-choice-mark {
  display: none; flex: none; width: 14px; height: 14px; border: 1.5px solid var(--dbd-line2);
  border-radius: 50%; background: var(--dbd-bg);
}
.dbd-choice[data-multiple="true"] .dbd-choice-mark { border-radius: 4px; }
.dbd-choice-opt[data-checked="true"] .dbd-choice-mark {
  border-color: var(--dbd-sel); background: radial-gradient(circle, var(--dbd-sel) 0 4px, transparent 4.5px);
}
.dbd-choice[data-multiple="true"] .dbd-choice-opt[data-checked="true"] .dbd-choice-mark {
  background: linear-gradient(var(--dbd-sel), var(--dbd-sel)) center / 8px 8px no-repeat;
}

/* cards */
.dbd-choice[data-variant="cards"] .dbd-choice-options { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); }
.dbd-choice[data-variant="cards"] .dbd-choice-opt { display: flex; }
.dbd-choice[data-variant="cards"] .dbd-choice-face {
  flex: 1; align-items: flex-start; padding: 10px 12px; border-radius: var(--dbd-radius); background: var(--dbd-surface);
}
.dbd-choice[data-variant="cards"] .dbd-choice-opt[data-checked="true"] .dbd-choice-face {
  background: color-mix(in srgb, var(--dbd-sel) 8%, var(--dbd-bg));
}
.dbd-choice[data-variant="cards"] .dbd-choice-mark { display: block; margin-top: 0.22em; }
.dbd-choice[data-variant="cards"] .dbd-choice-label { font-weight: 600; }
.dbd-choice[data-variant="cards"] .dbd-choice-hint { display: block; }
.dbd-choice[data-variant="cards"] .dbd-icon { margin-top: 0.2em; }
.dbd-choice[data-variant="cards"] .dbd-choice-text { flex: 1; }

/* radio list */
.dbd-choice[data-variant="radio"] .dbd-choice-options { flex-direction: column; flex-wrap: nowrap; gap: 2px; }
.dbd-choice[data-variant="radio"] .dbd-choice-opt { display: flex; }
.dbd-choice[data-variant="radio"] .dbd-choice-face,
.dbd-choice[data-variant="radio"] .dbd-choice-opt[data-checked="true"] .dbd-choice-face {
  flex: 1; gap: 9px; padding: 4px 6px; border-color: transparent; border-radius: 8px; background: none; box-shadow: none;
}
.dbd-choice[data-variant="radio"] .dbd-choice-opt:hover .dbd-choice-face { background: var(--dbd-hover); }
.dbd-choice[data-variant="radio"] .dbd-choice-mark { display: block; }
.dbd-choice[data-variant="radio"] .dbd-choice-hint { display: block; }
.dbd-choice[data-variant="radio"] .dbd-choice-text { flex: 1; }

/* input */
.dbd-input-field {
  display: block; width: 100%; min-width: 0; margin: 0; padding: 6px 10px; border: 1px solid var(--dbd-line2);
  border-radius: 8px; background: var(--dbd-bg); color: var(--dbd-fg); font: inherit; line-height: 1.45;
  transition: border-color 0.12s ease, box-shadow 0.12s ease;
}
.dbd-input-field::placeholder { color: color-mix(in srgb, var(--dbd-fg2) 75%, transparent); }
.dbd-input-field:hover { border-color: color-mix(in srgb, var(--dbd-fg) 38%, var(--dbd-bg)); }
.dbd-input-field:focus { border-color: var(--dbd-focus); }
.dbd-input-field[aria-invalid="true"] { border-color: var(--dbd-err); }
textarea.dbd-input-field { resize: vertical; min-height: 3.2em; }
.dbd-input[data-kind="number"] .dbd-input-field { font-family: var(--dbd-mono); font-variant-numeric: tabular-nums; }
.dbd-input-counter { color: var(--dbd-fg2); font-family: var(--dbd-mono); font-size: 0.78em; font-variant-numeric: tabular-nums; }
.dbd-input-counter[data-full="true"] { color: var(--dbd-warn); }

/* actions */
.dbd-actions { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.dbd-actions-row { display: flex; flex-wrap: wrap; gap: 8px; }
.dbd-actions[data-align="center"] .dbd-actions-row { justify-content: center; }
.dbd-actions[data-align="end"] .dbd-actions-row { justify-content: flex-end; }
.dbd-actions[data-align="between"] .dbd-actions-row { justify-content: space-between; }
.dbd-actions[data-align="center"] .dbd-actions-status, .dbd-actions[data-align="center"] .dbd-actions-confirm { align-self: center; }
.dbd-actions[data-align="end"] .dbd-actions-status, .dbd-actions[data-align="end"] .dbd-actions-confirm { align-self: flex-end; }
.dbd-actions-item { display: inline-flex; }
.dbd-actions-btn {
  --c: var(--dbd-fg2);
  appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; margin: 0;
  padding: 5px 13px; border: 1px solid var(--dbd-line2); border-radius: 8px; background: var(--dbd-bg);
  color: var(--dbd-fg); font: inherit; font-weight: 600; font-size: 0.94em; line-height: 1.3; cursor: pointer;
  transition: background-color 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease, filter 0.12s ease;
}
.dbd-actions-btn:hover { background: var(--dbd-hover); }
.dbd-actions-btn:active { filter: brightness(0.96); }
.dbd-actions-btn[data-tone]:not([data-tone="neutral"]) {
  --c: var(--tone); color: var(--tone-text); background: var(--tone-bg); border-color: var(--tone-line);
}
.dbd-actions-btn[data-tone]:not([data-tone="neutral"]):hover { border-color: var(--tone); background: color-mix(in srgb, var(--tone) 15%, var(--dbd-bg)); }
.dbd-actions-btn[data-primary="true"][data-tone] {
  --c: var(--tone, var(--dbd-accent)); color: var(--dbd-bg); border-color: transparent;
  background: color-mix(in srgb, var(--tone, var(--dbd-accent)) 84%, var(--dbd-fg));
}
.dbd-actions-btn[data-primary="true"][data-tone]:hover { background: color-mix(in srgb, var(--tone, var(--dbd-accent)) 92%, var(--dbd-fg)); border-color: transparent; }
.dbd-actions-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.dbd-actions-btn[aria-disabled="true"] { opacity: 0.65; cursor: progress; }
.dbd-actions-label { min-width: 0; overflow-wrap: anywhere; }
.dbd-actions-confirm {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid var(--dbd-line2);
  border-radius: 8px; background: var(--dbd-bg2);
}
.dbd-actions-confirm-text { flex: 1 1 12em; min-width: 0; overflow-wrap: anywhere; }
.dbd-actions-confirm-text[data-kind="send"] { white-space: pre-wrap; max-height: 12em; overflow-y: auto; }
.dbd-actions-confirm-text[data-kind="confirm"] + .dbd-actions-confirm-text[data-kind="send"] { flex-basis: 100%; }
.dbd-actions-status { min-width: 0; color: var(--dbd-fg2); font-size: 0.86em; line-height: 1.4; }
.dbd-actions-status[data-status="sent"], .dbd-actions-status[data-status="drafted"] { color: var(--dbd-ok); }
.dbd-actions-status[data-status="error"] { color: var(--dbd-err); }
`

// ---------------------------------------------------------------------------------------------
// metrics: stats, progress, steps
// ---------------------------------------------------------------------------------------------

/** Vertical stepper layout; used for orientation="vertical" and for narrow boards. */
const stepsVertical = (scope) => `
${scope} { flex-direction: column; gap: 0; }
${scope} .dbd-step { flex: none; padding-bottom: 14px; }
${scope} .dbd-step[data-last="true"] { padding-bottom: 0; }
${scope} .dbd-step-item { flex-direction: row; align-items: flex-start; gap: 12px; }
${scope} .dbd-step:not([data-last="true"])::after { top: 34px; bottom: 2px; left: 17px; right: auto; width: 2px; height: auto; }
`

const metrics = `
/* ---------- stats ---------- */
.dbd-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: var(--dbd-gap-md); margin: 0; padding: 0; min-width: 0; }
.dbd-stat {
  --c: var(--dbd-accent);
  display: flex; flex-direction: column; gap: 3px; min-width: 0; padding: 12px 14px;
  border: 1px solid var(--dbd-line); border-radius: var(--dbd-radius); background: var(--dbd-surface);
}
.dbd-stat[data-tone]:not([data-tone="neutral"]) {
  --c: var(--tone); background: var(--tone-bg); border-color: var(--tone-line); border-inline-start: 3px solid var(--tone);
}
.dbd-stat[data-tone="neutral"] { --c: var(--dbd-fg2); }
.dbd-stat-label {
  display: flex; align-items: center; gap: 5px; margin: 0; color: var(--dbd-fg2); font-size: 0.86em; line-height: 1.35;
}
.dbd-stat-label > span { min-width: 0; overflow-wrap: anywhere; }
.dbd-stat[data-tone]:not([data-tone="neutral"]) .dbd-stat-label .dbd-icon { color: var(--tone-text); }
.dbd-stat-main { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 5px; margin: 0; min-width: 0; }
.dbd-stat-value { font-size: 1.7em; font-weight: 700; line-height: 1.2; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.dbd-stat-unit { color: var(--dbd-fg2); font-size: 0.9em; }
.dbd-stat-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; margin: 2px 0 0; min-width: 0; font-size: 0.84em; }
.dbd-stat-delta { display: inline-flex; align-items: center; gap: 3px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--dbd-fg2); }
.dbd-stat[data-sign="up"] .dbd-stat-delta { color: var(--dbd-ok); }
.dbd-stat[data-sign="down"] .dbd-stat-delta { color: var(--dbd-err); }
.dbd-stat[data-sign="tone"] .dbd-stat-delta { color: var(--tone-text); }
.dbd-stat-arrow { font-size: 0.72em; line-height: 1; }
.dbd-stat-hint { min-width: 0; color: var(--dbd-fg2); }
.dbd-stat-hint .dbd-rt-inline { color: inherit; }
.dbd-stat-spark { flex: none; margin-inline-start: auto; color: var(--c); overflow: visible; }

/* ---------- progress ---------- */
.dbd-progress { --c: var(--tone, var(--dbd-accent)); display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.dbd-progress-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; min-width: 0; }
.dbd-progress-label { font-weight: 600; min-width: 0; overflow-wrap: anywhere; }
.dbd-progress-readout { flex: none; margin-inline-start: auto; font-family: var(--dbd-mono); font-size: 0.9em; font-variant-numeric: tabular-nums; color: var(--dbd-fg2); }
.dbd-progress-hint { color: var(--dbd-fg2); font-size: 0.86em; line-height: 1.45; }
.dbd-progress-hint .dbd-rt-inline { color: inherit; }
.dbd-progress-track { height: 8px; overflow: hidden; border-radius: 999px; background: var(--dbd-bg2); box-shadow: inset 0 0 0 1px var(--dbd-line); }
.dbd-progress-fill { height: 100%; min-width: 0; border-radius: inherit; background: var(--c); }
.dbd-progress-fill[data-animated="true"] { background-size: 16px 16px; }
.dbd-progress-segments { display: flex; gap: 3px; }
.dbd-progress-segment { flex: 1; height: 8px; border-radius: 3px; background: var(--dbd-bg2); box-shadow: inset 0 0 0 1px var(--dbd-line); }
.dbd-progress-segment[data-on="true"] { background: var(--c); box-shadow: none; }
.dbd-progress[data-variant="ring"] { flex-direction: row; align-items: center; gap: 14px; }
.dbd-progress[data-variant="ring"] .dbd-progress-bar { flex: none; width: 76px; height: 76px; }
.dbd-progress-ring { display: block; width: 100%; height: 100%; overflow: visible; }
.dbd-progress-ring-track { stroke: var(--dbd-bg2); box-shadow: none; }
.dbd-progress-ring-fill { stroke: var(--c); }
.dbd-progress-ring-text { fill: var(--dbd-fg); font-size: 10.5px; font-weight: 700; font-variant-numeric: tabular-nums; }
.dbd-progress-side { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.dbd-progress[data-known="false"] .dbd-progress-fill { opacity: 0.35; }

/* ---------- steps ---------- */
.dbd-steps { display: flex; gap: 8px; margin: 0; padding: 0; list-style: none; min-width: 0; }
.dbd-step {
  --m: var(--dbd-line2);
  position: relative; flex: 1 1 0; min-width: 0;
}
.dbd-step[data-status="done"] { --m: var(--dbd-ok); }
.dbd-step[data-status="active"] { --m: var(--dbd-accent); }
.dbd-step[data-status="error"] { --m: var(--dbd-err); }
.dbd-step-item {
  display: flex; flex-direction: column; align-items: flex-start; gap: 8px; min-width: 0; padding: 4px 6px;
  border: 1px solid transparent; border-radius: 8px; text-align: start;
}
.dbd-step-item[data-selectable="true"] { cursor: pointer; }
.dbd-step-item[data-selectable="true"]:hover { background: var(--dbd-hover); border-color: var(--dbd-line); }
.dbd-step-item[data-selected="true"], .dbd-step-item[data-selected="true"]:hover {
  border-color: var(--dbd-sel); box-shadow: 0 0 0 1px var(--dbd-sel); background: var(--dbd-bg);
}
.dbd-step-marker {
  position: relative; z-index: 1; flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 24px; height: 24px; border-radius: 50%; border: 2px solid var(--m); background: var(--dbd-bg);
  color: var(--dbd-fg2); font-size: 0.74em; font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums;
}
.dbd-step[data-status="done"] .dbd-step-marker, .dbd-step[data-status="error"] .dbd-step-marker { background: var(--m); color: var(--dbd-bg); }
.dbd-step[data-status="active"] .dbd-step-marker { color: var(--m); background: color-mix(in srgb, var(--m) 12%, var(--dbd-bg)); }
.dbd-step-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--m); }
.dbd-step-body { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.dbd-step-title { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
.dbd-step[data-status="todo"] .dbd-step-title { color: var(--dbd-fg2); font-weight: 500; }
.dbd-step-badge {
  padding: 0 6px; border-radius: 999px; border: 1px solid var(--dbd-line2); color: var(--dbd-fg2);
  font-family: var(--dbd-mono); font-size: 0.74em; font-weight: 500; line-height: 1.6; white-space: nowrap;
}
.dbd-step-text { color: var(--dbd-fg2); font-size: 0.86em; line-height: 1.45; }
.dbd-step-text .dbd-rt-inline { color: inherit; }
/* horizontal connector: from the marker to the next step */
.dbd-steps[data-orientation="horizontal"] .dbd-step:not([data-last="true"])::after {
  content: ""; position: absolute; top: 15px; left: 36px; right: -8px; height: 2px; border-radius: 2px;
  background: var(--dbd-line2);
}
.dbd-steps[data-orientation="horizontal"] .dbd-step[data-status="done"]:not([data-last="true"])::after { background: var(--dbd-ok); }
${stepsVertical('.dbd-steps[data-orientation="vertical"]')}
.dbd-steps[data-orientation="vertical"] .dbd-step:not([data-last="true"])::after {
  content: ""; position: absolute; border-radius: 2px; background: var(--dbd-line2);
}
.dbd-steps[data-orientation="vertical"] .dbd-step[data-status="done"]:not([data-last="true"])::after { background: var(--dbd-ok); }
@container dbd (max-width: 520px) {
  ${stepsVertical('.dbd-steps[data-orientation="horizontal"]')}
}
`

// ---------------------------------------------------------------------------------------------
// player
// ---------------------------------------------------------------------------------------------
const player = `
/* ---------- player ---------- */
${range('.dbd-player-scrub')}
.dbd-player {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; min-width: 0; padding: 8px 10px;
  border: 1px solid var(--dbd-line); border-radius: var(--dbd-radius); background: var(--dbd-surface);
}
.dbd-player-buttons { display: inline-flex; flex: none; align-items: center; gap: 4px; }
.dbd-player-btn {
  appearance: none; display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px;
  margin: 0; padding: 0; border: 1px solid var(--dbd-line2); border-radius: 8px; background: var(--dbd-bg);
  color: var(--dbd-fg); font: inherit; cursor: pointer;
  transition: background-color 0.12s ease, border-color 0.12s ease, opacity 0.12s ease;
}
.dbd-player-btn:hover { background: var(--dbd-hover); }
.dbd-player-btn[aria-disabled="true"] { opacity: 0.38; cursor: default; }
.dbd-player-btn[aria-disabled="true"]:hover { background: var(--dbd-bg); }
.dbd-player-play { border-color: transparent; background: color-mix(in srgb, var(--dbd-accent) 84%, var(--dbd-fg)); color: var(--dbd-bg); }
.dbd-player-play:hover { background: color-mix(in srgb, var(--dbd-accent) 92%, var(--dbd-fg)); }
.dbd-player-glyph { display: block; }
.dbd-player-scrub { flex: 1 1 140px; width: auto; min-width: 100px; }
.dbd-player-label {
  flex: none; min-width: 4.5em; margin-inline-start: auto; text-align: end; color: var(--dbd-fg2);
  font-family: var(--dbd-mono); font-size: 0.88em; font-variant-numeric: tabular-nums;
}
`

// ---------------------------------------------------------------------------------------------
// chart
// ---------------------------------------------------------------------------------------------
const chart = `
/* ---------- chart ---------- */
.dbd-chart { display: flex; flex-direction: column; gap: 6px; min-width: 0; margin: 0; }
.dbd-chart-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; min-width: 0; }
.dbd-chart-title { font-weight: 700; min-width: 0; overflow-wrap: anywhere; }
.dbd-chart-unit { color: var(--dbd-fg2); font-family: var(--dbd-mono); font-size: 0.8em; }
.dbd-chart-plot { min-width: 0; }
.dbd-chart-svg { display: block; width: 100%; height: auto; overflow: visible; }
.dbd-chart-grid { stroke: var(--dbd-line); stroke-width: 1; shape-rendering: crispEdges; }
.dbd-chart-grid[data-zero="true"] { stroke: var(--dbd-line2); }
.dbd-chart-tick { fill: var(--dbd-fg2); font-size: 11px; font-family: inherit; font-variant-numeric: tabular-nums; }
.dbd-chart-bar { fill: var(--tone, var(--dbd-accent)); }
.dbd-chart-bar:hover { filter: brightness(1.07); }
.dbd-chart-line { stroke: var(--tone, var(--dbd-accent)); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.dbd-chart-area { fill: color-mix(in srgb, var(--tone, var(--dbd-accent)) 18%, transparent); stroke: none; }
.dbd-chart-area[data-stacked="true"] { fill: color-mix(in srgb, var(--tone, var(--dbd-accent)) 30%, var(--dbd-bg)); }
.dbd-chart-dot { fill: var(--dbd-bg); stroke: var(--tone, var(--dbd-accent)); stroke-width: 2; cursor: default; }
.dbd-chart-dot[data-active="true"] { fill: var(--tone, var(--dbd-accent)); }
.dbd-chart-slice { fill: var(--tone, var(--dbd-accent)); stroke: var(--dbd-bg); stroke-width: 2; stroke-linejoin: round; }
.dbd-chart-slice:hover { filter: brightness(1.07); }
.dbd-chart [data-dim="true"] { opacity: 0.32; }
.dbd-chart-total-value { fill: var(--dbd-fg); font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; }
.dbd-chart-total-label { fill: var(--dbd-fg2); font-size: 11px; }
.dbd-chart-legend { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0; padding: 0; list-style: none; font-size: 0.86em; }
.dbd-chart-legend-item { display: inline-flex; align-items: center; gap: 6px; min-width: 0; cursor: default; }
.dbd-chart-swatch { flex: none; width: 10px; height: 10px; border-radius: 3px; background: var(--tone, var(--dbd-accent)); }
.dbd-chart-legend-text { min-width: 0; overflow-wrap: anywhere; }
.dbd-chart-legend-meta { color: var(--dbd-fg2); font-family: var(--dbd-mono); font-size: 0.9em; font-variant-numeric: tabular-nums; }
.dbd-chart-empty {
  display: flex; align-items: center; justify-content: center; min-height: 60px; border: 1px dashed var(--dbd-line2);
  border-radius: var(--dbd-radius); color: var(--dbd-fg2); font-size: 0.9em;
}
`

// ---------------------------------------------------------------------------------------------
// diagram (filled in with diagram.jsx)
// ---------------------------------------------------------------------------------------------
const diagram = `
/* ---------- diagram ---------- */
.dbd-dg { min-width: 0; }
.dbd-dg-scroll { overflow-x: auto; overflow-y: hidden; scrollbar-width: thin; }
.dbd-dg-svg { display: block; width: 100%; height: auto; margin: 0 auto; overflow: visible; }
.dbd-dg-empty {
  padding: 14px; border: 1px dashed var(--dbd-line2); border-radius: var(--dbd-radius);
  color: var(--dbd-fg2); font-size: 0.9em; text-align: center;
}

/* nodes */
.dbd-dg-node { --c: var(--dbd-fg2); outline: none; }
.dbd-dg-node[data-tone]:not([data-tone="neutral"]) { --c: var(--tone); }
.dbd-dg-node:focus, .dbd-dg-node:focus-visible { outline: none; }
.dbd-dg-node[data-selectable="true"] { cursor: pointer; }
.dbd-dg-shape, .dbd-dg-cap { stroke: var(--dbd-line2); stroke-width: 1.4; }
.dbd-dg-shape { fill: var(--dbd-surface); }
.dbd-dg-cap { fill: none; }
.dbd-dg-node[data-tone]:not([data-tone="neutral"]) .dbd-dg-shape { fill: var(--tone-bg); stroke: var(--tone-line); }
.dbd-dg-node[data-tone]:not([data-tone="neutral"]) .dbd-dg-cap { stroke: var(--tone-line); }
.dbd-dg-node[data-selectable="true"]:hover .dbd-dg-shape, .dbd-dg-node[data-hover="true"] .dbd-dg-shape { stroke: var(--dbd-sel); }
.dbd-dg-node[data-selected="true"] .dbd-dg-shape { stroke: var(--dbd-sel); stroke-width: 2; }
.dbd-dg-ring { stroke: var(--dbd-sel); stroke-width: 2; opacity: 0; pointer-events: none; }
.dbd-dg-node[data-selected="true"] .dbd-dg-ring { opacity: 0.35; }
.dbd-dg-node[data-highlight="true"] .dbd-dg-ring { opacity: 1; }
.dbd-dg-node:focus-visible .dbd-dg-ring { stroke: var(--dbd-focus); stroke-dasharray: 5 3; opacity: 1; }
.dbd-dg-label { fill: var(--dbd-fg); font-size: 13px; font-weight: 700; font-family: inherit; }
.dbd-dg-sub { fill: var(--dbd-fg2); font-size: 11px; font-family: inherit; }
.dbd-dg-node[data-tone]:not([data-tone="neutral"]) .dbd-dg-label { fill: var(--tone-text); }
.dbd-dg-icon { color: var(--dbd-fg2); fill: currentColor; }
.dbd-dg-node[data-tone]:not([data-tone="neutral"]) .dbd-dg-icon { color: var(--tone-text); }
.dbd-dg-icon .dbd-icon { overflow: visible; }
.dbd-dg-status { fill: var(--dbd-fg2); stroke: var(--dbd-bg); stroke-width: 1.5; transform-box: fill-box; transform-origin: center; }
.dbd-dg-node[data-status="ok"] .dbd-dg-status { fill: var(--dbd-ok); }
.dbd-dg-node[data-status="warn"] .dbd-dg-status { fill: var(--dbd-warn); }
.dbd-dg-node[data-status="error"] .dbd-dg-status { fill: var(--dbd-err); }
.dbd-dg-node[data-status="running"] .dbd-dg-status { fill: var(--dbd-accent); }
.dbd-dg-badge rect { fill: color-mix(in srgb, var(--dbd-accent) 14%, var(--dbd-bg)); stroke: color-mix(in srgb, var(--dbd-accent) 40%, var(--dbd-line)); stroke-width: 1; }
.dbd-dg-badge text { fill: var(--dbd-accent-text); font-family: var(--dbd-mono); font-size: 10px; }
.dbd-dg-node[data-tone]:not([data-tone="neutral"]) .dbd-dg-badge rect { fill: var(--tone-bg); stroke: var(--tone-line); }
.dbd-dg-node[data-tone]:not([data-tone="neutral"]) .dbd-dg-badge text { fill: var(--tone-text); }

/* edges */
.dbd-dg-edge { --c: var(--dbd-fg2); }
.dbd-dg-edge[data-tone]:not([data-tone="neutral"]) { --c: var(--tone); }
.dbd-dg-edge-line { stroke: var(--c); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; opacity: 0.88; }
.dbd-dg-edge[data-style="dashed"] .dbd-dg-edge-line { stroke-dasharray: 6 5; }
.dbd-dg-edge[data-style="dotted"] .dbd-dg-edge-line { stroke-dasharray: 1.5 4.5; }
.dbd-dg-edge-head { fill: var(--c); stroke: none; opacity: 0.95; }
.dbd-dg-edge-label rect { fill: var(--dbd-bg); stroke: var(--dbd-line); stroke-width: 1; }
.dbd-dg-edge-label text { fill: var(--dbd-fg2); font-size: 11px; font-family: inherit; }
.dbd-dg [data-dim="true"] { opacity: 0.16; }
`

// ---------------------------------------------------------------------------------------------
// motion: everything animated lives behind data-motion="on"
// ---------------------------------------------------------------------------------------------
const motion = `
/* ---------- extras motion ---------- */
@keyframes dbd-x-pulse {
  0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--m) 0%, transparent); }
  50% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--m) 28%, transparent); }
}
@keyframes dbd-x-stripes { from { background-position: 0 0; } to { background-position: 16px 0; } }
@keyframes dbd-x-grow-v { from { transform: scaleY(0); } to { transform: scaleY(1); } }
@keyframes dbd-x-grow-h { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@keyframes dbd-x-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@keyframes dbd-x-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes dbd-x-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

.dbd-root[data-motion="on"] .dbd-toggle-track { transition: background-color 0.15s ease; }
.dbd-root[data-motion="on"] .dbd-toggle-thumb { transition: transform 0.15s ease; }
.dbd-root[data-motion="on"] .dbd-progress-fill { transition: width 0.45s cubic-bezier(0.2, 0.7, 0.2, 1); }
.dbd-root[data-motion="on"] .dbd-progress-ring-fill { transition: stroke-dasharray 0.5s cubic-bezier(0.2, 0.7, 0.2, 1); }
.dbd-root[data-motion="on"] .dbd-progress-segment { transition: background-color 0.2s ease; }
.dbd-root[data-motion="on"] .dbd-progress-fill[data-animated="true"] {
  background-image: linear-gradient(45deg, color-mix(in srgb, var(--dbd-bg) 38%, transparent) 25%, transparent 25%, transparent 50%, color-mix(in srgb, var(--dbd-bg) 38%, transparent) 50%, color-mix(in srgb, var(--dbd-bg) 38%, transparent) 75%, transparent 75%);
  animation: dbd-x-stripes 0.8s linear infinite;
}
.dbd-root[data-motion="on"] .dbd-step[data-status="active"] .dbd-step-marker { animation: dbd-x-pulse 2s ease-in-out infinite; }
.dbd-root[data-motion="on"] .dbd-step-marker { transition: background-color 0.2s ease, border-color 0.2s ease; }
.dbd-root[data-motion="on"] .dbd-chart-bar {
  transform-box: fill-box; transition: height 0.3s ease, y 0.3s ease, width 0.3s ease, x 0.3s ease, opacity 0.15s ease;
}
.dbd-root[data-motion="on"] .dbd-chart-bar[data-orient="v"] { transform-origin: 50% 100%; animation: dbd-x-grow-v 0.5s cubic-bezier(0.2, 0.7, 0.2, 1) backwards; }
.dbd-root[data-motion="on"] .dbd-chart-bar[data-orient="h"] { transform-origin: 0 50%; animation: dbd-x-grow-h 0.5s cubic-bezier(0.2, 0.7, 0.2, 1) backwards; }
.dbd-root[data-motion="on"] .dbd-chart-line { stroke-dasharray: 1; animation: dbd-x-draw 0.9s ease-out backwards; }
.dbd-root[data-motion="on"] .dbd-chart-area, .dbd-root[data-motion="on"] .dbd-chart-slice { animation: dbd-x-fade 0.5s ease-out backwards; }
.dbd-root[data-motion="on"] .dbd-chart-dot { animation: dbd-x-fade 0.4s ease-out 0.55s backwards; }
.dbd-root[data-motion="on"] .dbd-chart [data-dim] { transition: opacity 0.15s ease; }
.dbd-root[data-motion="on"] .dbd-actions-btn[data-busy="true"]::after {
  content: ""; width: 11px; height: 11px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%;
  animation: dbd-x-spin 0.7s linear infinite;
}
.dbd-root[data-motion="on"] .dbd-actions-confirm { animation: dbd-in 0.18s ease-out backwards; }
@keyframes dbd-x-flow { to { stroke-dashoffset: -13; } }
@keyframes dbd-x-ring { 0%, 100% { opacity: 0.1; } 50% { opacity: 1; } }
@keyframes dbd-x-beat { 0% { transform: scale(1); } 60% { transform: scale(1.7); } 100% { transform: scale(1); } }
.dbd-root[data-motion="on"] .dbd-dg-edge[data-animated="true"] .dbd-dg-edge-line { stroke-dasharray: 7 6; animation: dbd-x-flow 0.9s linear infinite; }
.dbd-root[data-motion="on"] .dbd-dg-node[data-pulse="true"] .dbd-dg-ring { animation: dbd-x-ring 2.2s ease-in-out infinite; }
.dbd-root[data-motion="on"] .dbd-dg-node[data-status="running"] .dbd-dg-status { animation: dbd-x-beat 1.4s ease-in-out infinite; }
.dbd-root[data-motion="on"] .dbd-dg-edge, .dbd-root[data-motion="on"] .dbd-dg-edge-label { transition: opacity 0.18s ease; }
.dbd-root[data-motion="on"] .dbd-dg-shape, .dbd-root[data-motion="on"] .dbd-dg-ring { transition: stroke 0.12s ease, fill 0.12s ease, opacity 0.15s ease; }
`

export default `/* drawboard extras */
${controls}
${metrics}
${player}
${chart}
${diagram}
${motion}
`
