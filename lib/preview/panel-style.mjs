/*
 * The studio's layout and controls. The colors here are fixed, never the theme's, so that a theme with
 * unreadable colors can still be repaired.
 */
export const PANEL_STYLE = `
.studio{display:grid;grid-template-columns:minmax(0,1fr) 340px;grid-template-rows:auto 1fr;grid-template-areas:'head panel' 'sample panel';column-gap:32px;max-width:1240px;padding-top:24px;padding-bottom:0}
.studio>.head{grid-area:head;min-width:0}
.studio>.panel{grid-area:panel}
.studio>.sample-area{grid-area:sample;min-width:0}
.studio+footer{max-width:1240px;margin:0 auto;padding:16px 32px 32px}

.panel{align-self:start;min-width:0;padding:16px 16px 0;background:#1c1c1c;color:#ececec;border:1px solid #333;border-radius:6px;font:13px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
.panel ::selection{background:#8ab4f8;color:#111}
.panel :focus-visible{outline:2px solid #8ab4f8;outline-offset:2px}
.panel h2{margin:0 0 8px;font-size:13px}
.panel summary{cursor:pointer;padding:8px 0;font-weight:600}
.panel .count{margin-left:8px;color:#a8a8a8;font-weight:400}
.panel .fine{margin-top:16px;border-top:1px solid #333;padding-top:8px}
.panel .section{margin-left:12px}
.all-auto{display:grid;justify-items:start;gap:8px;padding:0 0 8px;color:#a8a8a8;font-size:12px}
.panel .section>summary{font-weight:400}
.panel .picks{display:grid;gap:4px}
.pick{display:grid;grid-template-columns:28px minmax(0,1fr) auto 86px;align-items:center;column-gap:8px}
.pick[data-set] .hex{color:#a8a8a8}
.pick[data-set="true"] .hex{color:#ececec}
.pick .hex{grid-column:4}
.pick .key{overflow-wrap:anywhere;line-height:1.3}
.state{grid-column:3;justify-self:end}
.auto{color:#a8a8a8;font-size:12px}
.pick .bad{grid-column:2/-1}
.panel input[type=color]{width:28px;height:28px;margin:0;padding:0;background:none;border:1px solid #6a6a6a;border-radius:6px;cursor:pointer}
.panel input[type=color]::-webkit-color-swatch-wrapper{padding:2px}
.panel input[type=color]::-webkit-color-swatch{border:0;border-radius:3px}
.panel input[type=color]::-moz-color-swatch{border:0;border-radius:3px}
.panel input[type=text]{width:100%;min-width:0;padding:4px 8px;background:#141414;color:#ececec;border:1px solid #6a6a6a;border-radius:6px;font:12px/1.5 ui-monospace,'Cascadia Mono','SF Mono',Menlo,Consolas,monospace}
.panel input[aria-invalid=true]{border-color:#ff9d94;outline:1px solid #ff9d94}
.panel button{padding:6px 12px;background:#2a2a2a;color:#ececec;border:1px solid #6a6a6a;border-radius:6px;font:inherit;cursor:pointer}
.panel button:hover:enabled{background:#353535}
.panel button.primary{background:#8ab4f8;border-color:#8ab4f8;color:#111;font-weight:600}
.panel button.primary:hover:enabled{background:#a6c6fa}
.panel button.quiet{background:none;border-color:transparent;color:#a8a8a8;text-decoration:underline;text-underline-offset:3px}
.panel button:disabled{background:#222;border-color:#3a3a3a;color:#8a8a8a;cursor:default}
.panel button.quiet:disabled{background:none;border-color:transparent}
.panel button.reset{padding:0 6px;font-size:12px}
.panel [hidden]{display:none}
.panel .bad{color:#ff9d94;font-size:12px}
.panel .bad:empty,.panel .hint:empty,.panel [role=status]:empty,.outcome:empty{display:none}
.panel .hint,.panel .note{color:#a8a8a8;font-size:12px}

.panel #warnings{margin-top:16px;border-top:1px solid #333;padding:16px 0}
.panel .fix{display:grid;gap:12px}
.panel .sample{display:block;padding:8px 12px;border:1px solid #333;border-radius:6px;font:13px/1.5 ui-monospace,'Cascadia Mono','SF Mono',Menlo,Consolas,monospace}
.panel .fix p{margin-top:4px;color:#a8a8a8;font-size:12px}
.panel .fix code{color:#ececec;overflow-wrap:anywhere}

.actions{position:sticky;bottom:0;z-index:1;display:grid;gap:8px;margin:0 -16px;padding:12px 16px;background:#1c1c1c;border-top:1px solid #333}
.panel .buttons{display:flex;flex-wrap:wrap;gap:8px}
.actions .buttons button{flex:1 1 auto}
.actions .buttons button.primary{flex-basis:100%}
.actions .buttons button.quiet{flex:0 0 auto;margin-left:auto;padding:2px 0}
.ask{display:grid;gap:8px;padding:12px;border:1px solid #8ab4f8;border-radius:6px}
.outcome{max-height:30vh;overflow-y:auto;padding-bottom:8px;border-bottom:1px solid #333;overflow-wrap:anywhere}
.outcome .results{display:grid;gap:8px}
.outcome .results ul{padding-left:12px;color:#a8a8a8;font-size:12px}
.outcome .failed>p{color:#ff9d94}
.panel .run{padding:12px 0;border-top:1px solid #333;color:#a8a8a8;font-size:12px;overflow-wrap:anywhere}
.panel .run code{color:#ececec;-webkit-user-select:all;user-select:all}

.panel dialog{width:min(360px,calc(100vw - 32px));padding:16px;background:#1c1c1c;color:#ececec;border:1px solid #333;border-radius:6px;box-shadow:0 16px 48px #000a}
.panel dialog::backdrop{background:#0009}
.panel dialog label{display:block;margin-bottom:4px}
.panel dialog p{margin-top:8px}
.panel dialog .buttons{justify-content:flex-end;margin-top:16px}

/* Beside the sample while it scrolls, with its own scrolling; the buttons stay at its bottom. */
@media (min-width:901px) and (min-height:560px){
  .panel{position:sticky;top:24px;max-height:calc(100vh - 48px);overflow-y:auto;overscroll-behavior:contain}
}
@media (max-width:900px){
  .studio{grid-template-columns:minmax(0,1fr);grid-template-rows:auto;grid-template-areas:'head' 'panel' 'sample';row-gap:24px}
  .studio>.head>header{margin-bottom:0}
}
@media (max-width:520px){
  .studio{padding:20px 14px 0}
  .studio+footer{padding:16px 14px 32px}
  .outcome{max-height:22vh}
}
`;
