/*
 * A local, read-only page that shows a theme before it is applied. Nothing is cached: every request
 * loads the theme again, and the open page reloads itself when what it would be sent has changed.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import http from 'node:http';

import { findContrastWarnings, resolvePalette } from './palette.mjs';

const COMMAND = 'npx @nokeeffe/huebox apply';
const COLOR_NAMES = ['background', 'text', 'accent', 'red', 'yellow', 'green', 'blue', 'purple', 'cyan'];

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ESCAPES[char]);
const messageOf = (error) => String(error?.message ?? error);
const hrefFor = (name) => escapeHtml(`/${encodeURIComponent(name)}`);

/* The page script. It stays constant so the CSP can name it by hash. */
const SCRIPT = `
(() => {
  const key = 'huebox-scroll:' + location.pathname;
  const saved = sessionStorage.getItem(key);
  if (saved !== null) {
    sessionStorage.removeItem(key);
    scrollTo(0, Number(saved));
  }
  const url = '/_version?path=' + encodeURIComponent(location.pathname);
  let timer;
  let busy = false;
  const poll = async () => {
    clearTimeout(timer);
    if (document.hidden || busy) return;
    busy = true;
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (response.ok && (await response.text()) !== document.body.dataset.version) {
        sessionStorage.setItem(key, String(scrollY));
        location.reload();
        return;
      }
    } catch {
      // The preview was stopped; keep the page as it is.
    }
    busy = false;
    timer = setTimeout(poll, 1000);
  };
  document.addEventListener('visibilitychange', poll);
  timer = setTimeout(poll, 1000);
})();
`;

const CSP = [
  "default-src 'none'",
  `script-src 'sha256-${createHash('sha256').update(SCRIPT).digest('base64')}'`,
  "style-src 'unsafe-inline'",
  'img-src data:',
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

function htmlPage(title, style, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="icon" href="data:,">
<style>${style}</style>
</head>
<body data-version="">
${body}
<script>${SCRIPT}</script>
</body>
</html>
`;
}

const PLAIN_STYLE = `
:root{color-scheme:dark}
body{margin:0;background:#161616;color:#e6e6e6;font:15px/1.6 system-ui,-apple-system,'Segoe UI',sans-serif}
main{max-width:640px;margin:0 auto;padding:64px 20px}
h1{font-size:22px;line-height:1.3;margin:0 0 16px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 16px;padding:14px 16px;background:#1f1f1f;border:1px solid #333;border-radius:6px;font:13px/1.6 ui-monospace,'Cascadia Mono',Consolas,Menlo,monospace}
p{margin:0;color:#a8a8a8}
a{color:#9dc8f7}
a:focus-visible{outline:2px solid #9dc8f7;outline-offset:2px}
`;

function errorPage(title, message, note) {
  return htmlPage(
    title,
    PLAIN_STYLE,
    `<main><h1>${escapeHtml(title)}</h1>
<pre>${escapeHtml(message)}</pre>
<p>${note}</p></main>`,
  );
}

const notFoundPage = () =>
  errorPage('Nothing here', 'There is no page or saved theme by that name.', '<a href="/">Go to the preview</a>');

const loadErrorPage = (message) =>
  errorPage('This theme needs a fix', message, 'Fix the file and save it. This page reloads by itself.');

const STYLE = `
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
aside{display:grid;gap:28px;min-width:0}
aside section+section{padding-top:24px;border-top:1px solid var(--core-border)}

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
.chip{width:22px;height:22px;border-radius:4px;border:1px solid var(--alpha-cardBorderStrong)}
.colors code,.fix code{font-size:12px;color:var(--core-textSecondary)}
.note:only-child{margin-top:0}
.note{margin-top:12px;font-size:13px;color:var(--core-textSecondary)}
.fix{display:grid;gap:16px}
.sample{display:block;padding:8px 12px;border:1px solid var(--core-border);border-radius:6px;font:13px/1.5 var(--mono)}
.fix p{margin-top:4px;font-size:13px;color:var(--core-textSecondary)}
.fix code{color:var(--core-text);overflow-wrap:anywhere}
.command{display:block;padding:10px 12px;background:var(--core-surface);border:1px solid var(--core-border);border-radius:6px;font-size:12px;line-height:1.6;overflow-wrap:anywhere;-webkit-user-select:all;user-select:all}
footer{margin-top:40px;padding-top:16px;border-top:1px solid var(--core-border);color:var(--core-textSecondary);font-size:13px}
footer p{max-width:70ch}

/* Keeps the colors beside the session while it scrolls. */
@media (min-width:901px) and (min-height:700px){
  aside{position:sticky;top:24px;max-height:calc(100vh - 48px);overflow-y:auto}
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

/* Sample code as [role, text] pairs; a bare string is unstyled. */
const kw = (text) => ['keyword', text];
const fn = (text) => ['function', text];
const va = (text) => ['variable', text];
const str = (text) => ['string', text];
const num = (text) => ['number', text];
const ty = (text) => ['type', text];
const op = (text) => ['operator', text];
const pn = (text) => ['punctuation', text];
const tag = (text) => ['tag', text];
const attr = (text) => ['attrName', text];

const COMMENT = [['comment', '// One color chip, with its hex value underneath.']];
const HEX_CHECK = [
  kw('const'), ' ', va('HEX'), ' ', op('='), ' ', ['regex', '/^#[0-9a-f]{6}$/i'], pn(';'),
];
const SIGNATURE = [
  kw('export'), ' ', kw('function'), ' ', fn('Swatch'), pn('({ '), va('color'), pn(' }: { '), va('color'),
  pn(': '), ty('string'), pn(' }) {'),
];
const GUARD = [
  '  ', kw('if'), ' ', pn('('), op('!'), va('HEX'), pn('.'), fn('test'), pn('('), va('color'), pn('))'), ' ',
  kw('return'), ' ', kw('null'), pn(';'),
];
const sizeLine = (value) => ['  ', kw('const'), ' ', va('size'), ' ', op('='), ' ', value, pn(';')];
const captionLine = (content) => [
  '      ', pn('<'), tag('figcaption'), pn('>{'), ...content, pn('}</'), tag('figcaption'), pn('>'),
];
const UPPER_CALL = [pn('.'), fn('toUpperCase'), pn('()')];

const CODE_LINES = [
  COMMENT,
  HEX_CHECK,
  [],
  SIGNATURE,
  GUARD,
  sizeLine(num('48')),
  [],
  ['  ', kw('return'), ' ', pn('(')],
  ['    ', pn('<'), tag('figure'), ' ', attr('className'), op('='), str('"swatch"'), pn('>')],
  [
    '      ', pn('<'), tag('div'), ' ', attr('style'), op('='), pn('{{ '), va('background'), pn(': '), va('color'),
    pn(', '), va('height'), pn(': '), va('size'), pn(' }} />'),
  ],
  captionLine([va('color'), ...UPPER_CALL]),
  ['    ', pn('</'), tag('figure'), pn('>')],
  ['  ', pn(');')],
  [pn('}')],
];

const added = (tokens) => ({ word: 'added', tokens });
const removed = (tokens) => ({ word: 'removed', tokens });
const DIFF_HUNKS = [
  [
    [4, 4, SIGNATURE],
    [null, 5, added(GUARD)],
    [5, null, removed(sizeLine(['word', num('40')]))],
    [null, 6, added(sizeLine(['word', num('48')]))],
    [6, 7, []],
  ],
  [
    [9, 10, ['      ', pn('<'), tag('div'), ' ', attr('style'), op('='), pn('{…} />')]],
    [10, null, removed(captionLine([va('color')]))],
    [null, 11, added(captionLine([va('color'), ['word', ...UPPER_CALL]]))],
    [11, 12, ['    ', pn('</'), tag('figure'), pn('>')]],
  ],
];

const token = (part) => {
  if (typeof part === 'string') return escapeHtml(part);
  const [role, text] = part;
  return `<span class="s-${role}">${escapeHtml(text)}</span>`;
};

function codeBlock() {
  const lines = CODE_LINES.map(
    (tokens, i) => `<span class="line"><span class="num">${i + 1}</span>${tokens.map(token).join('')}</span>`,
  );
  return `<div class="block indent">
<div class="file"><span>src/Swatch.tsx</span><span>tsx</span></div>
<div class="scroll" tabindex="0" role="region" aria-label="src/Swatch.tsx"><pre class="code">${lines.join('')}</pre></div>
</div>`;
}

// A ['word', ...tokens] part marks the text that changed within an added or removed line.
const diffToken = (part, kind) =>
  Array.isArray(part) && part[0] === 'word'
    ? `<span class="word-${kind}">${part.slice(1).map((t) => escapeHtml(t[1])).join('')}</span>`
    : token(part);

function diffRow([oldLine, newLine, content]) {
  const kind = content.word;
  const tokens = content.tokens ?? content;
  if (!kind) {
    const text = tokens.map((part) => escapeHtml(typeof part === 'string' ? part : part[1])).join('');
    return `<span class="row d-contextBg"><span class="num">${newLine}</span><span class="sign"> </span><span class="d-context">${text}</span></span>`;
  }
  const sign = kind === 'added' ? '+' : '-';
  return `<span class="row d-${kind}Bg"><span class="num d-${kind}LineNumberBg">${newLine ?? oldLine}</span><span class="sign d-${kind}">${sign}</span>${tokens.map((part) => diffToken(part, kind)).join('')}</span>`;
}

function diffBlock() {
  const gap = '<span class="row d-contextBg"><span class="num">⋮</span></span>';
  const rows = DIFF_HUNKS.map((hunk) => hunk.map(diffRow).join('')).join(gap);
  return `<div class="block indent">
<div class="file"><span>src/Swatch.tsx</span><span><span class="d-added">+3</span> <span class="d-removed">-2</span></span></div>
<div class="scroll" tabindex="0" role="region" aria-label="Changes to src/Swatch.tsx"><pre class="diff">${rows}</pre></div>
</div>`;
}

const say = (html) => `<div class="say"><p>${html}</p></div>`;
const tool = (name, detail, result) =>
  `<div class="tool"><p><b>${name}</b> <span>${detail}</span></p><small>${result}</small></div>`;
const status = (kind, label, text) => `<p class="${kind}"><b>${label}</b><span>${text}</span></p>`;

function session(title) {
  return `<section class="term" aria-label="Sample coding session in ${escapeHtml(title)}">
<div class="bar"><span>~/swatches</span><span>main</span></div>
<div class="session">
<div class="user"><b aria-hidden="true">&gt;</b><p>The swatch prints whatever I pass it. Uppercase the hex, skip bad values, and make the chip a bit taller.</p></div>
${say('I’ll look at how the component renders its color now.')}
${tool('Read', 'src/Swatch.tsx', 'Read 13 lines')}
${say('It prints the raw string. I’ll add a hex check, uppercase the label and raise the size to 48.')}
${tool('Update', 'src/Swatch.tsx', 'Added 3 lines, removed 2 lines')}
${diffBlock()}
${say('Here is the whole component after the change:')}
${codeBlock()}
<div class="status indent">
${status('success', 'success', '12 tests passed')}
${status('warning', 'warning', 'Short values such as #fff now render nothing')}
${status('error', 'error', 'Lint: unused import in src/Palette.tsx (not from this change)')}
${status('info', 'info', 'Dev server reloaded the page')}
</div>
${say('Done. Background on the format: <span class="link">MDN, hex color notation</span>. <span class="muted">(14s)</span>')}
<div class="indent">
<p>What next?</p>
<ol class="choices">
<li class="selected" aria-current="true"><span>&gt;</span><span>Accept three-digit values too</span></li>
<li><span>2</span><span>Add a test for a bad value</span></li>
<li><span>3</span><span class="muted">Stop here</span></li>
</ol>
</div>
<div class="prompt"><span aria-hidden="true">&gt;</span><span class="cursor" aria-hidden="true"></span><span class="muted">Ask for a change</span></div>
</div>
</section>`;
}

function variables(palette) {
  const sections = ['core', 'ui', 'alpha', 'syntax', 'diff'];
  const declared = sections.flatMap((section) =>
    Object.entries(palette[section]).map(([role, color]) => `--${section}-${role}:${color}`),
  );
  declared.push(
    `--word-added:${palette.shades.green500}`,
    `--word-removed:${palette.shades.red500}`,
    `--selection:${palette.shades.accent600}`,
  );
  const syntaxRules = Object.keys(palette.syntax).map((role) => `.s-${role}{color:var(--syntax-${role})}`);
  return `:root{${declared.join(';')}}\n${syntaxRules.join('\n')}`;
}

function colorList(input) {
  const items = COLOR_NAMES.map((name) => {
    const hex = escapeHtml(input.colors[name]);
    return `<li><span class="chip" style="background:${hex}"></span><span>${name}</span> <code>${hex}</code></li>`;
  });
  const count = Object.values(input.overrides ?? {}).reduce((sum, section) => sum + Object.keys(section).length, 0);
  const note =
    count === 0 ? '' : `<p class="note">${count} ${count === 1 ? 'color is' : 'colors are'} set by hand with overrides.</p>`;
  return `<section aria-labelledby="colors-heading"><h2 id="colors-heading">Nine colors</h2>
<ul class="colors">${items.join('')}</ul>${note}</section>`;
}

function warningList(warnings) {
  if (warnings.length === 0) {
    return '<section><p class="note">All text colors you typed are readable.</p></section>';
  }
  const items = warnings.map(({ key, color, background, backgroundColor, ratio, target }) => {
    // Rounded down, as the commands print it, so a color just short of its target does not look there.
    const shown = (Math.floor(ratio * 10) / 10).toFixed(1);
    return `<li><span class="sample" style="color:${color};background:${backgroundColor}">The quick brown fox, 0123</span>
<p><code>${escapeHtml(key)}</code><br>${shown}:1 on ${background}, aim for ${target}:1</p></li>`;
  });
  return `<section aria-labelledby="hard-heading"><h2 id="hard-heading">Hard to read</h2>
<ul class="fix">${items.join('')}</ul></section>`;
}

// Theme names come from file names, so one that a shell could misread is not put in a command.
const commandName = (name) => (/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) ? name : '<name>');

function commandFor({ input, themes, isRequested, name, applyCommand }) {
  if (!isRequested) return `${COMMAND} --theme ${commandName(name)}`;
  if (applyCommand) return applyCommand;
  if (themes.some((theme) => theme.name === input.name)) return `${COMMAND} --theme ${commandName(input.name)}`;
  return `${COMMAND} --palette <your file>`;
}

function themeNav({ themes, current, isRequested, applyCommand }) {
  const links = themes.map((theme) => {
    const marker = theme.name === current ? ' aria-current="page"' : '';
    const broken = theme.error ? ' <span class="broken">needs a fix</span>' : '';
    return `<li><a href="${hrefFor(theme.name)}"${marker}>${escapeHtml(theme.displayName || theme.name)}${broken}</a></li>`;
  });
  // A palette file is not among the saved themes, so it needs its own way back.
  if (!isRequested && applyCommand) links.unshift('<li><a href="/">Your palette file</a></li>');
  const hasOthers = links.length > 1 || themes.some((theme) => theme.name !== current);
  return hasOthers ? `<nav aria-label="Themes"><ul>${links.join('')}</ul></nav>` : '';
}

/**
 * The preview of one theme. `name` is the saved theme being shown when it is not the requested one;
 * `applyCommand` replaces the command shown for the requested theme. Throws on a bad palette.
 */
export function renderPreview({ input, themes, isRequested, name, applyCommand, notice }) {
  const palette = resolvePalette(input);
  // A theme opened from a file of its own may share its name with a saved one that differs.
  const current = isRequested ? (applyCommand ? undefined : palette.name) : name;
  const command = commandFor({ input, themes, isRequested, name, applyCommand });

  const body = `<div class="page">
<header>
<div class="title"><h1>${escapeHtml(palette.displayName)}</h1><code class="slug">${escapeHtml(palette.name)}</code></div>
${themeNav({ themes, current, isRequested, applyCommand })}
</header>
${notice ? `<p class="notice">${escapeHtml(notice)}</p>` : ''}
<main class="layout">
${session(palette.displayName)}
<aside>
${colorList(input)}
${warningList(findContrastWarnings(input))}
<section aria-labelledby="apply-heading"><h2 id="apply-heading">Apply it</h2>
<code class="command">${escapeHtml(command)}</code>
<p class="note">Run this in a terminal. The page itself changes nothing.</p></section>
</aside>
</main>
<footer><p>This is a sketch drawn with the theme’s colors. Each app lays things out in its own way, and some use only part of the theme: Claude Code and Codex CLI keep your terminal’s background, unless you theme the terminal too.</p></footer>
</div>`;

  return htmlPage(`${palette.displayName} preview`, `${variables(palette)}\n${STYLE}`, body);
}

function themeNameFrom(path) {
  try {
    return decodeURIComponent(path.slice(1));
  } catch {
    return null;
  }
}

function pageFor(path, { list, load, applyCommand }) {
  const name = path === '/' ? undefined : themeNameFrom(path);
  if (name === null || !path.startsWith('/') || (name !== undefined && path.slice(1).includes('/'))) {
    return { status: 404, html: notFoundPage() };
  }

  try {
    let themes = [];
    let notice;
    try {
      themes = list();
    } catch (error) {
      // The requested theme does not depend on the library, so it can still be shown.
      if (name !== undefined) throw error;
      notice = `The saved themes could not be listed: ${messageOf(error)}`;
    }
    if (name !== undefined && !themes.some((theme) => theme.name === name)) {
      return { status: 404, html: notFoundPage() };
    }
    const input = load(name);
    const isRequested = name === undefined;
    return { status: 200, html: renderPreview({ input, themes, isRequested, name, applyCommand, notice }) };
  } catch (error) {
    return { status: 500, html: loadErrorPage(messageOf(error)) };
  }
}

// Puts the page's own hash into it, for the script to compare against.
function versioned(page) {
  const version = createHash('sha256').update(page.html).digest('hex').slice(0, 16);
  return { ...page, version, html: page.html.replace('data-version=""', `data-version="${version}"`) };
}

function respond(request, response, status, type, body, extra = {}) {
  response.writeHead(status, {
    'Content-Type': `${type}; charset=utf-8`,
    'Content-Length': Buffer.byteLength(body),
    'Content-Security-Policy': CSP,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extra,
  });
  response.end(request.method === 'HEAD' ? undefined : body);
}

function handle(request, response, source) {
  // A web page elsewhere can point its own host name at 127.0.0.1 and read what is served here.
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(request.headers.host ?? '')) {
    return respond(request, response, 403, 'text/plain', 'Forbidden');
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return respond(request, response, 405, 'text/plain', 'Method not allowed', { Allow: 'GET, HEAD' });
  }

  const [path, query = ''] = request.url.split('?', 2);
  if (path === '/_version') {
    const target = new URLSearchParams(query).get('path') ?? '/';
    return respond(request, response, 200, 'text/plain', versioned(pageFor(target, source)).version);
  }
  const page = versioned(pageFor(path, source));
  return respond(request, response, page.status, 'text/html', page.html);
}

/** Serves the preview on 127.0.0.1 and resolves to { url, close() }. */
export function startPreview({ list, load, port = 0, applyCommand }) {
  const sockets = new Set();
  const server = http.createServer((request, response) => {
    try {
      handle(request, response, { list, load, applyCommand });
    } catch {
      response.destroy();
    }
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });

  const close = () =>
    new Promise((resolve) => {
      server.close(() => resolve());
      for (const socket of sockets) socket.destroy();
    });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve({ url: `http://127.0.0.1:${server.address().port}/`, close });
    });
  });
}

/** Opens the preview in the default browser, if there is a way to. Never throws or waits. */
export function openInBrowser(url, platform = process.platform) {
  const [command, args] =
    platform === 'win32'
      ? // The empty argument is the window title; cmd would otherwise read a quoted URL as one.
        [process.env.ComSpec || 'cmd', ['/c', 'start', '', url.replace(/[&|<>^]/g, '^$&')]]
      : [platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
  } catch {
    // The address is printed too, so it can be opened by hand.
  }
}
