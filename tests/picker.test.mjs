import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import test from 'node:test';

import { listThemes, loadTheme } from '../lib/library.mjs';
import { resolvePalette } from '../lib/palette.mjs';
import { pickTheme, readKeys, renderPicker } from '../lib/picker.mjs';
import { palette } from './helpers.mjs';

const context = { home: '/nowhere', env: {} };
const THEMES = listThemes(context).map(({ name }) => {
  const input = loadTheme(context, name);
  return { name, colors: input.colors, palette: resolvePalette(input) };
});
const NAMES = THEMES.map(({ name }) => name);
const APPS = ['Claude Code', 'Codex CLI'];

// What a terminal of that size would show for a frame: a small part of a real one, enough for the picker.
// `backgrounds` has the color behind each cell that was written, and undefined for the others.
function readScreen(output, columns, rows) {
  const grid = (value) => Array.from({ length: rows }, () => Array(columns).fill(value));
  const [cells, backgrounds] = [grid(' '), grid(undefined)];
  let [row, column, background] = [0, 0, undefined];
  for (const [token] of output.matchAll(/\x1b\[[?\d;]*[A-Za-z]|[\s\S]/gu)) {
    const move = /^\x1b\[(\d+);(\d+)H$/.exec(token);
    if (move) [row, column] = [move[1] - 1, move[2] - 1];
    else if (/^\x1b.*m$/.test(token)) {
      background = /48;2;(\d+;\d+;\d+)/.exec(token)?.[1] ?? (token === '\x1b[0m' ? undefined : background);
    } else if (!token.startsWith('\x1b')) {
      assert.ok(row < rows && column < columns, `"${token}" is outside the ${columns}x${rows} screen at ${column},${row}`);
      cells[row][column] = token;
      backgrounds[row][column] = background;
      column += 1;
    }
  }
  return { text: cells.map((line) => line.join('').trimEnd()).join('\n'), backgrounds };
}
const screen = (...args) => readScreen(...args).text;
const render = (options) => {
  const all = { themes: THEMES, index: 0, apps: APPS, columns: 100, rows: 30, depth: 24, ...options };
  const output = renderPicker(all);
  return { output, ...readScreen(output, all.columns, all.rows) };
};

// Stands in for a terminal, and remembers the state it is left in.
function terminal({ columns = 100, rows = 30 } = {}) {
  const stdin = Object.assign(new PassThrough(), { isTTY: true, isRaw: false });
  stdin.setRawMode = (value) => ((stdin.isRaw = value), stdin);
  const stdout = Object.assign(new PassThrough(), { isTTY: true, columns, rows, getColorDepth: () => 24 });
  let output = '';
  stdout.on('data', (data) => (output += data));
  const shown = () => {
    const frame = output.slice(output.lastIndexOf('\x1b[?2026h'));
    return screen(frame.replace(/\x1b\[\?\d+[hl]/g, ''), stdout.columns, stdout.rows);
  };
  return { stdin, stdout, output: () => output, shown };
}
const settle = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
const assertLeft = ({ stdin, output }) => {
  assert.equal(stdin.isRaw, false);
  assert.ok(output().endsWith('\x1b[0m\x1b[?25h\x1b[?1049l'), 'the screen and cursor are back');
  assert.equal(stdin.listenerCount('data'), 0);
};

test('keys are read from every way terminals send them', () => {
  assert.deepEqual(readKeys('\x1b[A\x1bOB'), ['up', 'down']);
  assert.deepEqual(readKeys('kj'), ['up', 'down']);
  assert.deepEqual(readKeys('\r'), ['enter']);
  for (const key of ['\x1b', 'q', '\x03']) assert.deepEqual(readKeys(key), ['cancel']);
  assert.deepEqual(readKeys('\x1b[H\x1b[4~'), ['first', 'last']);
  assert.deepEqual(readKeys('x\x1b[200~\x1b[M!'), []);
});

test('the picker lists every theme, marks the one in use and says what will change', () => {
  const { text } = render({ index: NAMES.indexOf('fathom'), current: 'clawd' });
  for (const { palette: { displayName } } of THEMES) assert.ok(text.includes(displayName), displayName);
  assert.match(text, /Clawd +in use/);
  assert.match(text, /› Fathom/);
  assert.match(text, /Changes Claude Code, Codex CLI/);
  assert.match(text, /enter/);
  assert.match(text, /esc/);
  assert.match(text, /Swatch\.tsx/);
});

test('the whole window is painted in the theme under the cursor', () => {
  for (const [index, { colors }] of THEMES.entries()) {
    const canvas = [1, 3, 5].map((at) => parseInt(colors.background.slice(at, at + 2), 16)).join(';');
    const { backgrounds } = render({ index });
    // Every cell is written: not all terminals fill an erased line with the background.
    assert.ok(backgrounds.flat().every(Boolean));
    for (const line of [backgrounds[0], backgrounds.at(-1), backgrounds.map((cells) => cells[0])]) {
      assert.deepEqual([...new Set(line)], [canvas]);
    }
  }
});

test('it fits in any window, and the chosen theme is always in view', () => {
  for (const columns of [20, 40, 71, 72, 80, 200]) {
    for (const rows of [4, 8, 12, 24, 60]) {
      for (const index of [0, 5, NAMES.length - 1]) {
        const { text } = render({ columns, rows, index, current: 'clawd' });
        assert.ok(text.includes(`› ${THEMES[index].palette.displayName}`), `${columns}x${rows}, theme ${index}:\n${text}`);
      }
    }
  }
});

test('a display name cannot move the cursor or break the layout', () => {
  const input = palette('odd');
  // Set after validation, which refuses such a name: the list guards itself too.
  const displayName = `Odd\x1b[2J\n\x07${'long '.repeat(40)}`;
  const odd = { name: 'odd', colors: input.colors, palette: { ...resolvePalette(input), displayName } };
  const { output, text } = render({ themes: [odd], columns: 80, rows: 24 });
  assert.doesNotMatch(output, /\x1b\[2J|\n|\x07/);
  assert.match(text, /› Odd/);
});

test('without enough colors, the list still works', () => {
  const { output, text } = render({ depth: 1 });
  assert.doesNotMatch(output, /\x1b\[[\d;]*m/);
  assert.match(text, /› Arcade/);
});

test('moving and pressing enter picks that theme', async () => {
  const term = terminal();
  const picked = pickTheme({ ...term, themes: THEMES, current: 'clawd', apps: APPS });
  assert.equal(term.stdin.isRaw, true);
  assert.match(term.shown(), /› Clawd/);
  term.stdin.write('\x1b[B');
  await settle();
  assert.match(term.shown(), /› Ember/);
  term.stdin.write('\r');
  assert.equal(await picked, 'ember');
  assertLeft(term);
});

test('the list goes round at both ends', async () => {
  const term = terminal();
  const picked = pickTheme({ ...term, themes: THEMES, current: NAMES[0], apps: APPS });
  term.stdin.write('\x1b[A');
  await settle();
  assert.match(term.shown(), new RegExp(`› ${THEMES.at(-1).palette.displayName}`));
  term.stdin.write('\x1b[B\r');
  assert.equal(await picked, NAMES[0]);
});

test('esc, q and ctrl+c pick nothing', async () => {
  for (const key of ['\x1b', 'q', '\x03']) {
    const term = terminal();
    const picked = pickTheme({ ...term, themes: THEMES, apps: APPS });
    term.stdin.write(`j${key}`);
    assert.equal(await picked, undefined);
    assertLeft(term);
  }
});

// On Windows, leaving raw mode in the middle of a read makes the console drop what is printed next.
test('it stops reading before it leaves raw mode', async () => {
  const term = terminal();
  const events = [];
  const setRawMode = term.stdin.setRawMode;
  term.stdin.setRawMode = (value) => {
    events.push(value ? 'raw' : 'normal');
    return setRawMode(value);
  };
  term.stdin.on('pause', () => process.nextTick(() => events.push('stopped reading')));
  const picked = pickTheme({ ...term, themes: THEMES, apps: APPS });
  term.stdin.write('\r');
  await picked;
  assert.deepEqual(events, ['raw', 'stopped reading', 'normal']);
});

test('an arrow key that arrives in two pieces is not taken for esc', async () => {
  const term = terminal();
  const picked = pickTheme({ ...term, themes: THEMES, current: 'clawd', apps: APPS });
  term.stdin.write('\x1b');
  await settle();
  term.stdin.write('[B');
  await settle();
  term.stdin.write('\r');
  assert.equal(await picked, 'ember');
});

test('a resized window is drawn again', async () => {
  const term = terminal();
  const picked = pickTheme({ ...term, themes: THEMES, current: 'fathom', apps: APPS });
  Object.assign(term.stdout, { columns: 40, rows: 10 });
  term.stdout.emit('resize');
  await settle();
  assert.match(term.shown(), /› Fathom/);
  term.stdin.write('q');
  await picked;
  assert.equal(term.stdout.listenerCount('resize'), 0);
});

test('input that ends counts as cancelling', async () => {
  const term = terminal();
  const picked = pickTheme({ ...term, themes: THEMES, apps: APPS });
  term.stdin.end();
  assert.equal(await picked, undefined);
  assert.equal(term.stdin.isRaw, false);
});

test('pasted text does not pick a theme', () => {
  assert.deepEqual(readKeys('just a pasted line\r'), []);
  assert.deepEqual(readKeys('\x1b[200~jq\r\x1b[201~'), []);
});

test('home and end that arrive in pieces are not taken for esc', async () => {
  const term = terminal();
  const picked = pickTheme({ ...term, themes: THEMES, apps: APPS });
  term.stdin.write('\x1b[4');
  await settle();
  term.stdin.write('~\r');
  assert.equal(await picked, NAMES.at(-1));
});

test('wide letters in a name take the two cells they need', () => {
  const input = { ...palette('wide'), displayName: '夜の海のとても長いテーマ名前です' };
  const wide = { name: 'wide', colors: input.colors, palette: resolvePalette(input) };
  const line = (themes) => render({ themes, columns: 40, rows: 24 }).text.split('\n').find((text) => text.includes('›'));
  const cells = [...line([wide])].reduce((sum, letter) => sum + (/[\u3000-\u9fff]/.test(letter) ? 2 : 1), 0);
  assert.ok(cells <= 40, `${cells} cells`);
});
