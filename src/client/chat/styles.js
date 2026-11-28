// Stylesheet for the chat integration: the tool row, its streaming skeleton, the pinned turn-tail
// wrapper and the toolbar copy button. Board internals are styled in ../styles/base.js + extras.js.
// Host theme tokens only (`--dsw-alias-*`), with fallbacks; sizes follow the host's content scale.
export default `
/* drawboard chat: tool row */
.dbd-toolrow { display: flex; flex-direction: column; min-width: 0; }
.dbd-toolrow-head {
  display: flex; align-items: center; width: 100%; min-width: 0; min-height: 24px; margin: 0; padding: 0;
  border: 0; background: none; color: var(--dsw-alias-label-secondary, inherit);
  font: inherit; font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: calc(24px + var(--dsh-content-font-delta, 0px)); text-align: left; cursor: pointer;
}
div.dbd-toolrow-head { cursor: default; }
.dbd-toolrow-head:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #d97757); outline-offset: 2px; border-radius: 6px; }
.dbd-toolrow-glyph { flex: none; display: inline-flex; width: 16px; margin-right: 6px; align-items: center; justify-content: center; }
.dbd-toolrow-title { flex: none; color: var(--dsw-alias-label-primary, inherit); font-weight: 400; }
.dbd-toolrow-sep { flex: none; width: 2px; height: 2px; margin: 0 8px; border-radius: 1px;
  background: var(--dsw-alias-label-caption, var(--dsw-alias-label-secondary, currentColor)); }
.dbd-toolrow-summary { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dbd-toolrow[data-state="error"] .dbd-toolrow-summary { color: var(--dsw-alias-state-error-primary, #d4495a); }
.dbd-toolrow[data-state="stopped"] .dbd-toolrow-summary { color: var(--dsw-alias-state-warn-primary, #d99a2b); }
.dbd-toolrow-meta { flex: none; margin-left: 10px; font-size: 12px; opacity: 0.8; white-space: nowrap; }
.dbd-toolrow-chevron { flex: none; display: inline-flex; margin-left: 6px; opacity: 0; transform: rotate(-90deg); transition: transform 0.15s ease, opacity 0.12s ease; }
.dbd-toolrow-head:hover .dbd-toolrow-chevron, .dbd-toolrow-head:focus-visible .dbd-toolrow-chevron, .dbd-toolrow-chevron[data-open] { opacity: 1; }
.dbd-toolrow-chevron[data-open] { transform: none; }
.dbd-toolrow-body { margin: 6px 0 4px; min-width: 0; }
.dbd-toolrow-inspect {
  margin: 6px 0 0 2px; padding: 2px 8px; border: 0.5px solid var(--dsw-alias-border-l2, currentColor); border-radius: 999px;
  background: transparent; color: var(--dsw-alias-label-secondary, inherit); font: inherit; font-size: 11px; line-height: 16px; cursor: pointer; opacity: 0.8;
}
.dbd-toolrow-inspect:hover { opacity: 1; }
.dbd-toolrow-error {
  margin: 6px 0 4px; padding: 8px 10px; max-height: 240px; overflow: auto; white-space: pre-wrap; word-break: break-word;
  border: 0.5px solid var(--dsw-alias-border-l1, currentColor); border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, transparent); color: var(--dsw-alias-label-secondary, inherit);
  font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

/* streaming skeleton */
.dbd-toolrow-skeleton {
  display: flex; flex-direction: column; gap: 8px; margin: 6px 0 4px; padding: 12px 14px; max-width: 520px;
  border: 1px solid var(--dsw-alias-border-l1, currentColor); border-radius: 10px; background: var(--dsw-alias-bg-layer-1, transparent);
}
.dbd-toolrow-skeleton-bar {
  position: relative; display: block; height: 10px; overflow: hidden; border-radius: 5px;
  background: color-mix(in srgb, var(--dsw-alias-label-secondary, #888) 18%, transparent);
}
@media (prefers-reduced-motion: no-preference) {
  .dbd-toolrow-skeleton-bar::after {
    content: ""; position: absolute; inset: 0; transform: translateX(-100%);
    background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--dsw-alias-label-primary, #fff) 14%, transparent), transparent);
    animation: dbd-chat-shimmer 1.3s ease-in-out infinite;
  }
  .dbd-toolrow-summary[data-shimmer="on"] { animation: dbd-chat-pulse 1.6s ease-in-out infinite; }
}
@keyframes dbd-chat-shimmer { to { transform: translateX(100%); } }
@keyframes dbd-chat-pulse { 50% { opacity: 0.45; } }

/* pinned boards under the answer */
.dbd-chat-tail { display: flex; flex-direction: column; gap: 12px; margin: 10px 0 6px; min-width: 0; }
.dbd-chat-pinned { min-width: 0; }

/* toolbar copy button */
.dbd-chat-iconbtn {
  display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; padding: 0;
  border: 0; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary, inherit); cursor: pointer;
}
.dbd-chat-iconbtn:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary, #888) 9%, transparent); color: var(--dsw-alias-label-primary, inherit); }
.dbd-chat-iconbtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #d97757); outline-offset: 1px; }
.dbd-chat-iconbtn[data-state="failed"] { color: var(--dsw-alias-state-error-primary, #d4495a); }
.dbd-chat-iconbtn[data-state="done"] { color: var(--dsw-alias-state-success-primary, #2f9e62); }
`
