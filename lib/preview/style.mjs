/* The page's styles: one set for the preview, one for the error pages. */
export const PLAIN_STYLE = `
:root{color-scheme:dark}
body{margin:0;background:#161616;color:#e6e6e6;font:15px/1.6 system-ui,-apple-system,'Segoe UI',sans-serif}
main{max-width:640px;margin:0 auto;padding:64px 20px}
h1{font-size:22px;line-height:1.3;margin:0 0 16px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 16px;padding:14px 16px;background:#1f1f1f;border:1px solid #333;border-radius:6px;font:13px/1.6 ui-monospace,'Cascadia Mono',Consolas,Menlo,monospace}
p{margin:0;color:#a8a8a8}
a{color:#9dc8f7}
a:focus-visible{outline:2px solid #9dc8f7;outline-offset:2px}
`;

export const STYLE = `
*{box-sizing:border-box}
body{margin:0;background:var(--core-canvas);color:var(--core-text);font:14px/1.55 var(--sans)}
:root{color-scheme:dark;--sans:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;--mono:ui-monospace,'Cascadia Mono','SF Mono',Menlo,Consolas,monospace}
::selection{background:var(--selection)}
a{color:var(--ui-link)}
:focus-visible{outline:2px solid var(--core-accent);outline-offset:2px}
code,pre{font-family:var(--mono);font-size:inherit}
h1,h2,p,ol,ul,dl,dd,pre{margin:0;padding:0}
ul,ol{list-style:none}
h2{font-size:13px;font-weight:600;margin-bottom:12px}
.page{max-width:1180px;margin:0 auto;padding:32px 32px 48px}
header{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:12px 32px;padding-bottom:20px;margin-bottom:28px;border-bottom:1px solid var(--core-border)}
.title{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;min-width:0;overflow-wrap:anywhere}
h1{font-size:24px;line-height:1.25;font-weight:650;letter-spacing:-.01em}
.slug{color:var(--core-textMuted);font-size:13px}
nav ul{display:flex;flex-wrap:wrap;gap:4px 20px}
nav a{display:inline-block;padding:2px 0;color:var(--core-textSecondary);text-decoration:none;border-bottom:2px solid transparent;overflow-wrap:anywhere}
nav a:hover{color:var(--core-text)}
nav a[aria-current]{color:var(--core-text);border-bottom-color:var(--core-accent)}
.broken{color:var(--core-textSecondary);font-size:12px;font-style:italic}
.notice{color:var(--core-text);margin:-12px 0 20px;overflow-wrap:anywhere}
.layout{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:40px;align-items:start}
.side{display:grid;gap:28px;min-width:0}
.side section+section{padding-top:24px;border-top:1px solid var(--core-border)}

.term{min-width:0;border:1px solid var(--core-border);border-radius:10px;overflow:hidden;font:13px/1.65 var(--mono)}
.bar{display:flex;justify-content:space-between;gap:16px;padding:9px 16px;background:var(--core-surface);border-bottom:1px solid var(--core-border);color:var(--core-textSecondary);font-size:12px}
.session{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;padding:18px 16px 16px}
.user{display:flex;gap:10px;padding:10px 12px;background:var(--core-raised);border-radius:6px}
.user b{color:var(--core-textSecondary);font-weight:400}
.say,.tool{display:grid;grid-template-columns:14px minmax(0,1fr);column-gap:8px}
.say::before,.tool::before{content:'';width:7px;height:7px;margin-top:7px;border-radius:50%;background:var(--core-accent)}
.tool::before{background:var(--ui-success)}
.tool b{font-weight:600}
.tool span{color:var(--core-textSecondary)}
.tool small{grid-column:2;font-size:inherit;color:var(--core-textMuted)}
.indent{margin-left:22px;min-width:0}
.block{border:1px solid var(--core-border);border-radius:6px;overflow:hidden}
.file{display:flex;justify-content:space-between;gap:12px;padding:6px 12px;background:var(--core-surface);border-bottom:1px solid var(--core-border);color:var(--core-textSecondary);font-size:12px}
.scroll{overflow-x:auto}
.code{background:var(--core-surface);padding:8px 0;width:max-content;min-width:100%}
.line{display:block;white-space:pre;padding-right:16px;min-height:1.65em}
.num{display:inline-block;width:5ch;padding-right:2ch;margin-right:0;text-align:right;color:var(--core-lineNumber);-webkit-user-select:none;user-select:none}
.code .num{margin-right:1ch}
.diff{width:max-content;min-width:100%}
.row{display:block;white-space:pre;padding-right:16px}
.row .num{margin-right:1ch;padding-right:1ch}
.sign{display:inline-block;width:2ch}
.d-contextBg{background:var(--diff-contextBg);color:var(--diff-context)}
.d-context{color:var(--diff-context)}
.d-addedBg{background:var(--diff-addedBg)}
.d-removedBg{background:var(--diff-removedBg)}
.d-addedLineNumberBg{background:var(--diff-addedLineNumberBg)}
.d-removedLineNumberBg{background:var(--diff-removedLineNumberBg)}
.d-added{color:var(--diff-added)}
.d-removed{color:var(--diff-removed)}
.word-added,.word-removed{color:var(--core-text);border-radius:2px}
.word-added{background:var(--word-added)}
.word-removed{background:var(--word-removed)}
.status{display:grid;gap:2px}
.status p{display:grid;grid-template-columns:9ch minmax(0,1fr)}
.success b{color:var(--ui-success)}
.warning b{color:var(--ui-warning)}
.error b{color:var(--ui-error)}
.info b{color:var(--ui-info)}
.status b{font-weight:600}
.link{color:var(--ui-link);text-decoration:underline;text-underline-offset:3px}
.muted{color:var(--core-textMuted)}
.choices li{display:grid;grid-template-columns:3ch minmax(0,1fr);padding:1px 8px;border-radius:4px}
.choices li.selected{background:var(--core-accent);color:var(--core-canvas);font-weight:600}
.prompt{display:flex;align-items:center;gap:10px;margin-top:4px;padding:9px 12px;border:1px solid var(--core-lineNumber);border-radius:6px}
.cursor{display:inline-block;width:1ch;height:1.25em;background:var(--core-accent)}

.colors{display:grid;gap:8px}
.colors li{display:grid;grid-template-columns:22px minmax(0,1fr) auto;align-items:center;gap:12px}
.side .chip{width:22px;height:22px;border-radius:4px;border:1px solid var(--alpha-cardBorderStrong)}
.colors code,.side .fix code{font-size:12px;color:var(--core-textSecondary)}
.side .note:only-child{margin-top:0}
.side .note{margin-top:12px;font-size:13px;color:var(--core-textSecondary)}
.side .fix{display:grid;gap:16px}
.side .sample{display:block;padding:8px 12px;border:1px solid var(--core-border);border-radius:6px;font:13px/1.5 var(--mono)}
.side .fix p{margin-top:4px;font-size:13px;color:var(--core-textSecondary)}
.side .fix code{color:var(--core-text);overflow-wrap:anywhere}
.side .command{display:block;padding:10px 12px;background:var(--core-surface);border:1px solid var(--core-border);border-radius:6px;font-size:12px;line-height:1.6;overflow-wrap:anywhere;-webkit-user-select:all;user-select:all}
footer{margin-top:40px;padding-top:16px;border-top:1px solid var(--core-border);color:var(--core-textSecondary);font-size:13px}
footer p{max-width:70ch}

/* Keeps the colors beside the session while it scrolls. */
@media (min-width:901px) and (min-height:700px){
  .side{position:sticky;top:24px;max-height:calc(100vh - 48px);overflow-y:auto}
}
@media (max-width:900px){
  .layout{grid-template-columns:minmax(0,1fr);gap:32px}
}
@media (max-width:520px){
  .page{padding:20px 14px 32px}
  .term{font-size:12px}
  .session{padding:14px 10px 12px}
  .indent{margin-left:0}
  .num{width:3.5ch;padding-right:1ch}
  .row .num{padding-right:.5ch}
}
`;
