/* The sample coding session the preview draws with a theme's colors. */
import { escapeHtml } from './html.mjs';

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

export function session(title) {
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
