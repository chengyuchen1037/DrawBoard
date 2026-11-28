// Styles of the sandboxed html block (owner: lead). Tokens come from the board root (--dbd-*),
// with fallbacks so the block still reads correctly if a token is missing.
export default `
/* drawboard html block */
.dbd-html { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.dbd-html-title { font-size: 0.85em; font-weight: 600; color: var(--dbd-fg2, inherit); }
.dbd-html-frame {
  display: block; width: 100%; min-height: 60px; border: 1px solid var(--dbd-line, rgba(128,128,128,.3));
  border-radius: var(--dbd-radius, 10px); background: transparent;
}
.dbd-html-note {
  padding: 8px 10px; border: 1px dashed var(--dbd-line2, rgba(128,128,128,.4)); border-radius: 8px;
  color: var(--dbd-fg2, inherit); font-size: 0.9em;
}
.dbd-html-note[data-state="blocked"] { border-color: var(--dbd-err, #d4495a); color: var(--dbd-err, #d4495a); }
.dbd-html-confirm {
  display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 8px;
  border: 1px solid var(--dbd-line2, rgba(128,128,128,.4)); border-left: 3px solid var(--dbd-accent, #d97757);
  background: color-mix(in srgb, var(--dbd-accent, #d97757) 6%, var(--dbd-bg, transparent));
}
.dbd-html-confirm-label { font-size: 0.85em; font-weight: 600; color: var(--dbd-fg2, inherit); }
.dbd-html-confirm-text {
  margin: 0; padding: 8px 10px; border-radius: 6px; max-height: 160px; overflow: auto; white-space: pre-wrap; word-break: break-word;
  background: var(--dbd-bg2, rgba(128,128,128,.08)); color: var(--dbd-fg, inherit); font-size: 0.95em;
}
.dbd-html-confirm-error { color: var(--dbd-err, #d4495a); font-size: 0.9em; }
.dbd-html-confirm-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.dbd-html-btn {
  font: inherit; font-size: 0.9em; padding: 4px 12px; border-radius: 999px; cursor: pointer;
  color: var(--dbd-fg, inherit); background: var(--dbd-bg, transparent); border: 1px solid var(--dbd-line2, rgba(128,128,128,.4));
}
.dbd-html-btn:hover:not(:disabled) { border-color: var(--dbd-accent, #d97757); }
.dbd-html-btn[data-primary="true"] { color: #fff; background: var(--dbd-accent, #d97757); border-color: var(--dbd-accent, #d97757); }
.dbd-html-btn:disabled { opacity: 0.55; cursor: progress; }
.dbd-html-btn:focus-visible { outline: 2px solid var(--dbd-accent, #d97757); outline-offset: 2px; }
`
