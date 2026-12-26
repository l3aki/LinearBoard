// Sizes, colors and radii follow the Figma "Experiments" page (Kiro Crew Design
// System), whose variables mirror the host tokens in website/src/styles/design-tokens.css.
export const CSS = `
.lk-root { display:flex; flex-direction:column; flex:1; min-height:0; }
.lk-body { display:flex; flex-direction:column; gap:12px; padding:0 24px 16px; flex:1; min-height:0; }
.lk-filters { display:flex; align-items:center; gap:8px; }
.lk-spacer { flex:1; }
.lk-board { display:flex; gap:12px; align-items:flex-start; overflow-x:auto; overflow-y:hidden; flex:1; min-height:0; padding-bottom:8px; }
.lk-col { flex:0 0 356px; width:356px; max-height:100%; display:flex; flex-direction:column; gap:8px; padding:8px; border-radius:var(--radius-lg); background:var(--panel); box-sizing:border-box; }
.lk-col.is-drop { background:var(--accent-subtle); box-shadow:inset 0 0 0 1px var(--accent); }
.lk-col-head { display:flex; align-items:center; gap:8px; padding:4px; }
.lk-col-name { font-size:13px; line-height:20px; font-weight:500; color:var(--text); }
.lk-col-count { font-size:12px; line-height:16px; color:var(--muted); }
.lk-col-hide { width:24px; height:24px; display:inline-flex; align-items:center; justify-content:center; padding:0; border:0; border-radius:var(--radius-lg); background:none; color:var(--muted); cursor:pointer; opacity:0; }
.lk-col-hide:hover { background:var(--bg-hover); color:var(--text); }
.lk-col-hide:focus-visible { outline:2px solid var(--ring); outline-offset:2px; }
.lk-col-head:hover .lk-col-hide, .lk-col-hide:focus-visible { opacity:1; }
.lk-hidden-list { display:flex; flex-direction:column; gap:4px; }
.lk-hidden-row { display:flex; align-items:center; gap:8px; padding:8px; border:0; border-radius:var(--radius-lg); background:none; color:var(--muted); cursor:pointer; text-align:left; font:inherit; }
.lk-hidden-row:hover { background:var(--bg-hover); color:var(--text); }
.lk-hidden-row:focus-visible { outline:2px solid var(--ring); outline-offset:2px; }
.lk-cards { display:flex; flex-direction:column; gap:8px; overflow-y:auto; overflow-x:hidden; min-height:40px; }
.lk-card { width:100%; max-width:340px; flex-shrink:0; box-sizing:border-box; display:flex; flex-direction:column; gap:8px; padding:12px; border-radius:var(--radius-lg); background:var(--card); border:1px solid var(--border); cursor:pointer; text-align:left; }
.lk-card:hover { border-color:var(--border-hover); }
.lk-card:focus-visible { outline:2px solid var(--ring); outline-offset:2px; }
.lk-card.is-dragging { border-color:var(--accent); box-shadow:var(--shadow-lg); }
.lk-card.is-ghost { opacity:.4; }
.lk-card-top { display:flex; align-items:center; justify-content:space-between; min-height:24px; }
.lk-id { font-family:var(--mono); font-size:11px; line-height:16px; color:var(--muted); }
.lk-title-row { display:flex; align-items:flex-start; gap:8px; }
.lk-title { font-size:13px; line-height:20px; font-weight:500; color:var(--text); flex:1; min-width:0; overflow-wrap:anywhere; }
.lk-props { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.lk-chip { display:inline-flex; align-items:center; gap:4px; padding:2px 6px; border-radius:999px; background:var(--bg-elevated); border:1px solid var(--border); font-size:11px; line-height:16px; font-weight:700; color:var(--muted); white-space:nowrap; }
.lk-chip.is-danger { border-color:var(--danger); color:var(--danger-text); }
.lk-dot { width:8px; height:8px; border-radius:999px; flex:0 0 8px; }
.lk-dates { display:flex; gap:12px; font-size:11px; line-height:16px; color:var(--muted); }
.lk-avatar { width:24px; height:24px; flex:0 0 24px; border-radius:999px; background:var(--accent-subtle); color:var(--accent); font-size:11px; line-height:16px; font-weight:700; display:inline-flex; align-items:center; justify-content:center; }
.lk-avatar.is-sm { width:20px; height:20px; flex-basis:20px; }
.lk-avatar.is-none { background:transparent; border:1px dashed var(--border-strong); color:var(--muted); }
.lk-center { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:16px; }
.lk-toast { position:fixed; left:50%; bottom:32px; transform:translateX(-50%); width:384px; z-index:50; }
.lk-skel { height:128px; width:100%; flex-shrink:0; border-radius:var(--radius-lg); }
.lk-icon-btn { width:24px; height:24px; display:inline-flex; align-items:center; justify-content:center; padding:0; border:0; border-radius:var(--radius-lg); background:none; color:var(--muted); cursor:pointer; }
.lk-icon-btn:hover { background:var(--bg-hover); color:var(--text); }
.lk-icon-btn:focus-visible { outline:2px solid var(--ring); outline-offset:2px; }
.lk-sync { background:none; border:0; padding:0; cursor:pointer; }

/* Issue view */
.lk-issue-bar { display:flex; align-items:center; gap:12px; padding:16px 24px 0; }
.lk-crumb { font-size:13px; line-height:20px; color:var(--muted); }
.lk-issue { display:flex; gap:24px; align-items:flex-start; padding:12px 24px 24px; flex:1; min-height:0; }
.lk-issue-main { flex:1; min-width:0; display:flex; flex-direction:column; gap:16px; overflow-y:auto; max-height:100%; padding-right:4px; }
.lk-img { display:block; max-width:100%; height:auto; border-radius:var(--radius-lg); }
.lk-img-skel { height:160px; width:100%; border-radius:var(--radius-lg); }
.lk-img-link { font-size:13px; line-height:20px; color:var(--accent); }
.lk-issue-title { font-size:24px; line-height:32px; font-weight:700; color:var(--text-strong); margin:0; }
.lk-section { display:flex; flex-direction:column; gap:8px; }
.lk-section-head { display:flex; align-items:center; gap:8px; }
.lk-section-title { font-size:13px; line-height:20px; font-weight:500; color:var(--text-strong); }
.lk-section-count { font-size:12px; line-height:16px; color:var(--muted); }
.lk-list { display:flex; flex-direction:column; border:1px solid var(--border); border-radius:var(--radius-lg); overflow:hidden; }
.lk-list > * + * { border-top:1px solid var(--border); }
.lk-row { display:flex; align-items:center; gap:8px; padding:8px 12px; color:inherit; text-decoration:none; }
a.lk-row:hover { background:var(--bg-hover); }
.lk-row.is-att { gap:12px; }
.lk-row-title { font-size:13px; line-height:20px; color:var(--text); flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.lk-row-meta { font-size:12px; line-height:16px; color:var(--muted); }
.lk-texts { display:flex; flex-direction:column; flex:1; min-width:0; }
.lk-sep { height:1px; background:var(--border); flex:0 0 1px; }
.lk-activity { display:flex; flex-direction:column; gap:8px; }
.lk-act { display:flex; align-items:center; gap:8px; font-size:12px; line-height:16px; color:var(--muted); }
.lk-comment { display:flex; flex-direction:column; gap:12px; padding:16px; border-radius:var(--radius-lg); background:var(--card); border:1px solid var(--border); }
.lk-comment-head { display:flex; align-items:center; gap:8px; }
.lk-author { font-size:13px; line-height:20px; font-weight:500; color:var(--text-strong); }
.lk-time { font-size:12px; line-height:16px; color:var(--muted); }
.lk-side { flex:0 0 320px; width:320px; box-sizing:border-box; display:flex; flex-direction:column; gap:12px; padding:16px; border-radius:var(--radius-lg); background:var(--panel); }
.lk-side-head { font-size:12px; line-height:16px; font-weight:500; color:var(--muted); }
.lk-prop { display:flex; align-items:flex-start; gap:8px; min-height:24px; }
.lk-prop-label { flex:0 0 80px; font-size:12px; line-height:20px; color:var(--muted); }
.lk-prop-value { flex:1; min-width:0; display:flex; flex-wrap:wrap; align-items:center; gap:6px; font-size:13px; line-height:20px; color:var(--text); }

/* Dialogs */
.lk-dialog-body { display:flex; flex-direction:column; gap:16px; }
.lk-intro { font-size:13px; line-height:20px; color:var(--muted); margin:0; }
.lk-field { display:flex; flex-direction:column; gap:6px; }
.lk-field-label { font-size:14px; line-height:20px; font-weight:500; color:var(--text); }
.lk-field-help { font-size:12px; line-height:16px; color:var(--muted); }
.lk-field.is-error .lk-field-help { color:var(--danger-text); }
.lk-projects { display:flex; flex-direction:column; gap:4px; }
.lk-workspace { display:flex; flex-direction:column; gap:8px; }
.lk-workspace + .lk-workspace { border-top:1px solid var(--border); padding-top:16px; }
.lk-workspace-head { display:flex; align-items:center; gap:8px; }
.lk-notices { display:flex; flex-direction:column; gap:8px; }
.lk-check { display:flex; align-items:center; gap:8px; padding:8px 0; font-size:13px; line-height:20px; color:var(--text); cursor:pointer; }
.lk-check input { width:16px; height:16px; accent-color:var(--accent); margin:0; }
.lk-error-text { font-size:13px; line-height:20px; color:var(--danger-text); margin:0; }
.lk-footer { display:flex; align-items:center; gap:8px; justify-content:flex-end; width:100%; }
.lk-progress { height:4px; border-radius:999px; background:var(--border); overflow:hidden; position:relative; }
.lk-progress::after { content:''; position:absolute; inset:0 auto 0 0; width:25%; border-radius:999px; background:var(--accent); animation:lk-slide 1.2s ease-in-out infinite; }
@keyframes lk-slide { from { left:-25%; } to { left:100%; } }
@media (prefers-reduced-motion: reduce) { .lk-progress::after { animation:none; } }
`
