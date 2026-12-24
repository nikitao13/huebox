/*
 * The list `huebox` opens to pick a theme from. It paints its own full screen in the theme under the
 * cursor and gives the window back when it closes, so looking around changes nothing.
 * Writing each theme to the apps would leave one nobody chose after a crash, and recoloring the terminal
 * with escape sequences does not work everywhere and has to be undone.
 */
import { start } from './style.mjs';

const KEY_RE = /\x1b\[[\d;?<]*[ -/]*[@-~]|\x1bO[A-Za-z]|\x1b|[\s\S]/gu;
const KEYS = {
  '\x1b[A': 'up', '\x1bOA': 'up', k: 'up',
  '\x1b[B': 'down', '\x1bOB': 'down', j: 'down',
  '\x1b[H': 'first', '\x1bOH': 'first', '\x1b[1~': 'first',
  '\x1b[F': 'last', '\x1bOF': 'last', '\x1b[4~': 'last',
  '\r': 'enter', '\n': 'enter',
  '\x1b': 'cancel', q: 'cancel', '\x03': 'cancel',
};
// How long the rest of an arrow key may take to follow its first byte, as over a slow connection.
const ESCAPE_MS = 50;

const OPEN = '\x1b[?1049h\x1b[?25l';
const CLOSE = '\x1b[0m\x1b[?25h\x1b[?1049l';
// Terminals that know these show a frame all at once.
const [FRAME_START, FRAME_END] = ['\x1b[?2026h', '\x1b[?2026l'];

const PREVIEW_MIN_COLUMNS = 72;
const NAME_MAX = 18;
const IN_USE = 'in use';

/** The picker's keys in a chunk of terminal input. Unknown letters mean it was pasted, so all of it is left out. */
export function readKeys(chunk) {
  const keys = [...chunk.matchAll(KEY_RE)].map(([key]) => key);
  const isPasted = keys.some((key) => key.startsWith('\x1b[200') || (!key.startsWith('\x1b') && !KEYS[key]));
  return isPasted ? [] : keys.map((key) => KEYS[key]).filter(Boolean);
}

const letters = (text) => [...text.replace(/[\u0000-\u001f\u007f-\u009f]/g, '')];

// Chinese, Japanese, Korean and emoji take two cells; accents and joiners go on top of the letter before.
const WIDE_RE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}]|\p{Emoji_Presentation}/u;
const widthOf = (text) =>
  letters(text).reduce((sum, letter) => sum + (/[\p{Mn}\p{Me}\p{Cf}]/u.test(letter) ? 0 : WIDE_RE.test(letter) ? 2 : 1), 0);

function clip(text, width) {
  if (widthOf(text) <= width) return letters(text).join('');
  let shown = '';
  for (const letter of letters(text)) {
    if (widthOf(shown + letter) > width - 1) break;
    shown += letter;
  }
  return width > 0 ? `${shown}…` : '';
}

/** What a session looks like in the theme. Each line is a list of [text, color, bold], with a background or none. */
function sampleLines({ core, ui, syntax, diff }, colors) {
  const code = (number, mark, parts, kind) => ({
    bg: kind ? diff[`${kind}Bg`] : diff.contextBg,
    parts: [[` ${number} `, core.lineNumber], [`${mark} `, kind ? diff[kind] : core.lineNumber], ...parts],
  });
  const size = (value) => [
    ['const', syntax.keyword], [' size ', syntax.variable], ['= ', syntax.operator], [value, syntax.number], [';', syntax.punctuation],
  ];
  return [
    { bg: core.raised, parts: [[' > ', core.textMuted], ['Make the color chip a bit taller.', core.text]] },
    { parts: [] },
    { parts: [['● ', core.accent], ["I'll raise the size and run the tests.", core.text]] },
    { parts: [] },
    { parts: [['● ', ui.success], ['Update ', core.text, true], ['src/Swatch.tsx', core.textMuted]] },
    code(4, ' ', [
      ['function ', syntax.keyword], ['Swatch', syntax.function], ['({ ', syntax.punctuation], ['color', syntax.variable],
      [' }) {', syntax.punctuation],
    ]),
    code(5, '-', size('40'), 'removed'),
    code(5, '+', size('48'), 'added'),
    code(6, ' ', [
      ['return ', syntax.keyword], ['<', syntax.punctuation], ['Chip ', syntax.tag], ['kind', syntax.attrName],
      ['=', syntax.operator], ['"round"', syntax.string], [' />', syntax.punctuation],
    ]),
    code(7, ' ', [['}', syntax.punctuation], [' // one color, one chip', syntax.comment]]),
    { parts: [] },
    { parts: [['✓ 12 passed  ', ui.success], ['! 1 warning  ', ui.warning], ['✗ 0 errors  ', ui.error], ['details', ui.link]] },
    { parts: [] },
    { parts: Object.values(colors).map((color) => ['██ ', color]) },
  ];
}

function changesLine(apps, width) {
  const all = `Changes ${apps.join(', ')}`;
  return widthOf(all) <= width ? all : `Changes ${apps.length} apps: ${apps.join(', ')}`;
}

/** One full screen, as text for the terminal. */
export function renderPicker({ themes, index, current, apps, columns, rows, depth }) {
  const { palette, colors } = themes[index];
  const { core } = palette;
  const isColored = depth >= 8;
  const isRoomy = rows >= 12;
  const margin = columns >= 40 ? 2 : 0;
  const out = [FRAME_START];

  const reset = isColored ? '\x1b[0m' : '';
  // Spaces, because not every terminal gives an erased line the background color.
  const blank = `${reset}${start({ bg: core.canvas }, depth)}${' '.repeat(columns)}`;
  for (let row = 1; row <= rows; row += 1) out.push(`\x1b[${row};1H${blank}`);

  // Writes parts from a column on, cut off at `end`; with a background, filled up to it.
  const write = (row, column, end, { parts, bg }) => {
    if (row < 1 || row > rows || column > end) return;
    let left = end - column + 1;
    out.push(`\x1b[${row};${column}H`);
    for (const [text, fg, bold] of parts) {
      const shown = clip(text, left);
      left -= widthOf(shown);
      out.push(`${reset}${start({ fg, bg: bg ?? core.canvas, bold }, depth)}${shown}`);
    }
    if (bg && isColored) out.push(`${reset}${start({ bg }, depth)}${' '.repeat(left)}`);
  };
  const last = columns - margin;

  const top = isRoomy ? 3 : rows >= 6 ? 1 : 0;
  const bottom = isRoomy ? 4 : rows >= 6 ? 1 : 0;
  if (top) write(isRoomy ? 2 : 1, margin + 1, last, { parts: [['huebox', core.accent, true], ['  pick a theme', core.textMuted]] });
  const keys = [['↑↓', core.text], [' move   ', core.textMuted], ['enter', core.text], [' use it   ', core.textMuted], ['esc', core.text], [' leave as it is', core.textMuted]];
  if (isRoomy) write(rows - 2, margin + 1, last, { parts: [[changesLine(apps, last - margin), core.textSecondary]] });
  if (bottom) write(isRoomy ? rows - 1 : rows, margin + 1, last, { parts: keys });

  const nameWidth = Math.min(NAME_MAX, Math.max(...themes.map(({ palette: { displayName } }) => widthOf(displayName))));
  const hasPreview = isColored && isRoomy && columns >= PREVIEW_MIN_COLUMNS;
  // The marker, the name and whether it is in use, then the swatches where there is room for them.
  const plainWidth = 2 + nameWidth + 2 + IN_USE.length + 1;
  const hasSwatches = isColored && (!hasPreview || columns >= 96);
  const listEnd = Math.min(last, margin + plainWidth + (hasSwatches ? Object.keys(colors).length + 2 : 0));

  const height = Math.min(themes.length, rows - top - bottom);
  const first = Math.max(0, Math.min(index - Math.floor(height / 2), themes.length - height));
  for (const [offset, theme] of themes.slice(first, first + height).entries()) {
    const isChosen = first + offset === index;
    const name = clip(theme.palette.displayName, nameWidth);
    const padding = ' '.repeat(nameWidth - widthOf(name) + 2);
    const swatches = hasSwatches ? Object.values(theme.colors).map((color) => ['■', color]) : [];
    write(top + 1 + offset, margin + 1, listEnd, {
      bg: isChosen ? core.raised : undefined,
      parts: [
        [isChosen ? '› ' : '  ', core.accent, true],
        [name + padding, isChosen ? core.text : core.textSecondary, isChosen],
        [(theme.name === current ? IN_USE : '').padEnd(IN_USE.length + 1), core.textMuted],
        ...swatches,
      ],
    });
  }

  if (hasPreview) {
    const lines = sampleLines(palette, colors).slice(0, rows - top - bottom);
    for (const [offset, line] of lines.entries()) write(top + 1 + offset, listEnd + 4, Math.min(last, listEnd + 63), line);
  }
  out.push(reset, FRAME_END);
  return out.join('');
}

/**
 * Lets the user pick one of `themes`, each { name, colors, palette } with the palette resolved.
 * Resolves to its name, or to undefined when they leave without picking.
 */
export function pickTheme({ stdin, stdout, themes, current, start: startAt, apps, depth = stdout.getColorDepth() }) {
  return new Promise((resolve, reject) => {
    let index = Math.max(0, themes.findIndex(({ name }) => name === (current ?? startAt)));
    let held = '';
    let timer;
    let isOpen = true;

    const restore = () => {
      process.off('exit', restore);
      stdin.setRawMode(false);
      stdout.write(CLOSE);
    };
    // Reading has to have stopped before raw mode ends. Otherwise the Windows console is left with half
    // a read, and cancelling that wipes whatever is printed next.
    const close = (then) => {
      if (!isOpen) return;
      isOpen = false;
      clearTimeout(timer);
      stdin.off('data', onData).off('end', onEnd);
      stdout.off('resize', draw);
      process.off('SIGTERM', onEnd).off('SIGHUP', onEnd);
      stdin.pause();
      setImmediate(() => {
        restore();
        then();
      });
    };
    const finish = (name) => close(() => resolve(name));
    const onEnd = () => finish(undefined);

    function draw() {
      try {
        const { columns = 80, rows = 24 } = stdout;
        stdout.write(renderPicker({ themes, index, current, apps, columns, rows, depth }));
      } catch (error) {
        // Never leave someone in a blank window with their cursor gone.
        close(() => reject(error));
      }
    }

    function press(text) {
      for (const key of readKeys(text)) {
        if (key === 'enter') return finish(themes[index].name);
        if (key === 'cancel') return finish(undefined);
        if (key === 'first') index = 0;
        else if (key === 'last') index = themes.length - 1;
        else index = (index + (key === 'up' ? -1 : 1) + themes.length) % themes.length;
      }
      draw();
    }

    function onData(data) {
      clearTimeout(timer);
      const text = held + data;
      held = '';
      // A lone escape byte at the end is the esc key, or the start of another key still on its way.
      if (/\x1b(\[[\d;]*|O)?$/.test(text)) {
        held = text;
        timer = setTimeout(() => {
          held = '';
          press(text);
        }, ESCAPE_MS);
      } else {
        press(text);
      }
    }

    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    process.on('exit', restore).on('SIGTERM', onEnd).on('SIGHUP', onEnd);
    stdin.on('data', onData).on('end', onEnd);
    stdout.on('resize', draw);
    stdout.write(OPEN);
    draw();
  });
}
