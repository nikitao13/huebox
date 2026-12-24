import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { getGhostty, readLines, removeGhostty, setGhostty } from '../lib/ghostty-edit.mjs';
import { configFiles } from '../lib/ghostty.mjs';
import { applyTheme, getStatus, installThemes, revertTheme } from '../lib/themes.mjs';
import { generateThemeFiles } from '../scripts/build-theme.mjs';
import { cliEnv, palette, sandbox } from './helpers.mjs';

const THEME = ['theme'];

test('the last theme line counts, and only that one is changed', () => {
  const text = 'theme = Nord\nfont-size = 13\n  theme="Rose Pine"\n';
  assert.equal(getGhostty(text, THEME), 'Rose Pine');
  assert.equal(setGhostty(text, THEME, 'huebox'), 'theme = Nord\nfont-size = 13\n  theme=huebox\n');
});

test('comments and other keys are not the theme', () => {
  const text = '# theme = Nord\nwindow-theme = dark\ntheme\n';
  assert.equal(getGhostty(text, THEME), undefined);
  assert.equal(setGhostty(text, THEME, 'huebox'), `${text}theme = huebox\n`);
});

test('an empty theme is a value, as it resets the one before', () => {
  assert.equal(getGhostty('theme = Nord\ntheme =\n', THEME), '');
});

test('a hash after a value belongs to the value', () => {
  assert.equal(getGhostty('theme = a # b\n', THEME), 'a # b');
});

test('line endings, a byte order mark and a missing last line break are kept', () => {
  assert.equal(setGhostty('\uFEFFtheme = a\r\nx = 1\r\n', THEME, 'huebox'), '\uFEFFtheme = huebox\r\nx = 1\r\n');
  assert.equal(setGhostty('x = 1\r\ny = 2', THEME, 'huebox'), 'x = 1\r\ny = 2\r\ntheme = huebox\r\n');
  assert.equal(setGhostty('', THEME, 'huebox'), 'theme = huebox\n');
});

test('removing undoes adding', () => {
  for (const text of ['', 'x = 1\n', 'x = 1\r\n']) {
    assert.equal(removeGhostty(setGhostty(text, THEME, 'huebox'), THEME), text);
  }
});

test('a value that needs quotes gets them', () => {
  for (const value of [' a ', '"a"']) assert.equal(getGhostty(setGhostty('', THEME, value), THEME), value);
});

test('every option is read in order, with only the spaces Ghostty trims taken off', () => {
  assert.deepEqual(readLines('a = 1\n\n\t# b = 2\n\tc\t=\t"x=y" \r\nd = \u00A0e\nf = "\n'), [
    { key: 'a', value: '1' },
    { key: 'c', value: 'x=y' },
    { key: 'd', value: '\u00A0e' },
    { key: 'f', value: '"' },
  ]);
});

const XDG = '.config/ghostty/config';
const MAC = 'Library/Application Support/com.mitchellh.ghostty/config.ghostty';
const THEME_FILE = '.config/ghostty/themes/huebox';
const RELOAD = 'Press Cmd+Shift+, in Ghostty to load the new colors.';
const LIGHT = 'Light mode keeps Foo.';

const applyTo = (box, id, theme = palette()) => applyTheme(box.context, { palette: theme, apps: [id] })[0];
const revertFrom = (box, id) => revertTheme(box.context, { apps: [id] })[0];

function mac(t, options) {
  const box = sandbox(t, options);
  box.context.platform = 'darwin';
  return box;
}

test('apply, switch and revert', (t) => {
  const box = mac(t);
  box.write(MAC, 'font-size = 13\ntheme = light:Foo,dark:Bar\n');
  const before = box.snapshot();

  const first = applyTo(box, 'ghostty', palette('first', 'First'));
  assert.equal(first.state, 'done');
  assert.deepEqual(first.notes, [RELOAD, LIGHT]);
  assert.equal(box.read(MAC), 'font-size = 13\ntheme = light:Foo,dark:huebox\n');
  const status = getStatus(box.context).find(({ id }) => id === 'ghostty');
  assert.deepEqual([status.theme, status.active], ['first', true]);

  const second = applyTo(box, 'ghostty', { ...palette('second', 'Second'), colors: { ...palette().colors, background: '#101010' } });
  assert.deepEqual(second.changes, [{ action: 'update', path: box.at(THEME_FILE) }]);
  assert.deepEqual(second.notes, [RELOAD, LIGHT]);
  assert.match(box.read(THEME_FILE), /^background = #101010$/m);

  // The line that is about to go back is not one left behind.
  assert.deepEqual(revertTheme(box.context, { apps: ['ghostty'], dryRun: true })[0].notes, []);
  assert.deepEqual(revertFrom(box, 'ghostty').notes, []);
  assert.deepEqual(box.snapshot(), before);
});

test('the file whose theme line counts is the one that changes', (t) => {
  for (const [files, changed] of [
    [{ [XDG]: 'theme = a\n', [MAC]: 'x = 1\n' }, XDG],
    [{ [XDG]: 'theme = a\n', [MAC]: 'theme = b\n' }, MAC],
    [{ [XDG]: 'x = 1\n', [MAC]: '# template\n' }, MAC],
    [{ [XDG]: 'config-file = ?"more/colors"\ntheme = a\n', '.config/ghostty/more/colors': 'theme = b\n' }, '.config/ghostty/more/colors'],
    // Read again as an included file, after the one that would otherwise win.
    [{ [XDG]: 'theme = a\n', [MAC]: 'config-file = ~/.config/ghostty/config\ntheme = b\n' }, XDG],
    [{}, XDG],
  ]) {
    const box = mac(t);
    fs.mkdirSync(box.at('.config/ghostty'), { recursive: true });
    for (const [file, text] of Object.entries(files)) box.write(file, text);
    const before = box.snapshot();
    applyTo(box, 'ghostty');
    const after = box.snapshot();
    const different = Object.keys(after).filter((file) => after[file] !== before[file] && file !== THEME_FILE);
    assert.deepEqual(different, [changed]);
    revertFrom(box, 'ghostty');
    assert.deepEqual(box.snapshot(), before);
  }
});

test('on Linux, only the config in the XDG folder is read', (t) => {
  const box = mac(t);
  box.context.platform = 'linux';
  box.write(MAC, 'theme = b\n');
  assert.deepEqual(applyTheme(box.context, { palette: palette() }), []);
  box.write(XDG, 'x = 1\n');
  const result = applyTo(box, 'ghostty');
  assert.deepEqual(result.notes, ['Press Ctrl+Shift+, in Ghostty to load the new colors.']);
  assert.equal(box.read(XDG), 'x = 1\ntheme = huebox\n');
  assert.equal(box.read(MAC), 'theme = b\n');
});

const pathsOf = (box) => configFiles(box.context).map((file) => path.relative(box.context.home, file.path).replaceAll('\\', '/'));

test('files that include each other are each read once', (t) => {
  const box = mac(t);
  box.write(XDG, 'config-file = a\n');
  box.write('.config/ghostty/a', 'config-file = b\ntheme = x\n');
  box.write('.config/ghostty/b', 'config-file = a\nconfig-file = missing\n');
  assert.deepEqual(pathsOf(box), [XDG, '.config/ghostty/a', '.config/ghostty/b']);
  assert.equal(applyTo(box, 'ghostty').state, 'done');
  assert.match(box.read('.config/ghostty/a'), /^theme = huebox$/m);
});

test('included files come after every other, in the order they were named', (t) => {
  const box = mac(t);
  box.write(XDG, 'config-file = sub/a\nconfig-file = b\n');
  box.write(MAC, `config-file = "${box.at('c')}"\n`);
  box.write('.config/ghostty/sub/a', 'config-file = d\n');
  box.write('.config/ghostty/sub/d', '');
  box.write('.config/ghostty/b', '');
  box.write('c', '');
  assert.deepEqual(pathsOf(box), [XDG, MAC, '.config/ghostty/sub/a', '.config/ghostty/b', 'c', '.config/ghostty/sub/d']);
});

test('an empty config-file clears the ones before, but an empty optional one does not', (t) => {
  const box = mac(t);
  box.write('.config/ghostty/a', 'theme = x\n');
  box.write(XDG, 'config-file = a\nconfig-file =\n');
  assert.deepEqual(pathsOf(box), [XDG]);
  box.write(XDG, 'config-file = a\nconfig-file = ?\n');
  assert.deepEqual(pathsOf(box), [XDG, '.config/ghostty/a']);
  // Clearing inside an included file still reads files named after the reset.
  box.write('.config/ghostty/a', 'config-file =\nconfig-file = c\n');
  box.write('.config/ghostty/b', '');
  box.write('.config/ghostty/c', 'theme = z\n');
  box.write(XDG, 'config-file = a\nconfig-file = b\n');
  assert.deepEqual(pathsOf(box), [XDG, '.config/ghostty/a', '.config/ghostty/c']);
});

test('colors of the user\'s own are named, once each', (t) => {
  const box = mac(t);
  box.write(XDG, 'palette = 0=#000000\nbackground = #111111\npalette = 1=#222222\n');
  assert.deepEqual(applyTo(box, 'ghostty').notes, [
    RELOAD,
    'Your Ghostty config sets colors of its own, which win over the theme: palette, background.',
  ]);
  // Every option the theme sets is one to look for.
  const options = readLines(generateThemeFiles(palette())['ghostty/fixture']);
  const own = [...new Set(options.map(({ key }) => key))];
  box.write(XDG, own.map((key) => `${key} = x\n`).join(''));
  revertFrom(box, 'ghostty');
  assert.ok(applyTo(box, 'ghostty').notes[1].endsWith(`: ${own.join(', ')}.`));
});

test('a pair naming a theme that revert removes is kept and reported', (t) => {
  const box = mac(t);
  box.write(XDG, 'theme = Nord\n');
  applyTo(box, 'ghostty');
  box.write(XDG, 'theme = light:Foo, dark:huebox\n');
  const left = `The theme line in ${box.at(XDG)} still names a theme that was removed. Choose another there.`;
  const { state, notes } = revertFrom(box, 'ghostty');
  assert.equal(state, 'done');
  assert.ok(notes.includes(left), notes.join('\n'));
  assert.equal(box.read(XDG), 'theme = light:Foo, dark:huebox\n');
});

test('a config that cannot be read does not stop revert', (t) => {
  const box = mac(t);
  box.write(XDG, 'theme = Nord\n');
  applyTo(box, 'ghostty');
  fs.mkdirSync(path.dirname(box.at(MAC)), { recursive: true });
  fs.writeFileSync(box.at(MAC), Buffer.from([0xff, 0xfe, 0x00]));
  assert.equal(revertFrom(box, 'ghostty').state, 'done');
  assert.equal(box.read(XDG), 'theme = Nord\n');
  assert.match(applyTo(box, 'ghostty').error, /is not a UTF-8 text file/);
});

test('a linked config stays a link, and the file it leads to changes', (t) => {
  const box = mac(t);
  box.write('dotfiles/ghostty', 'x = 1\n');
  fs.mkdirSync(box.at('.config/ghostty'), { recursive: true });
  try {
    fs.symlinkSync(box.at('dotfiles/ghostty'), box.at(XDG));
  } catch (error) {
    if (error.code === 'EPERM') return t.skip('creating file links needs extra rights on Windows');
    throw error;
  }
  applyTo(box, 'ghostty');
  assert.ok(fs.lstatSync(box.at(XDG)).isSymbolicLink());
  assert.equal(box.read('dotfiles/ghostty'), 'x = 1\ntheme = huebox\n');
  revertFrom(box, 'ghostty');
  assert.ok(fs.lstatSync(box.at(XDG)).isSymbolicLink());
  assert.equal(box.read('dotfiles/ghostty'), 'x = 1\n');
});

// Under some Windows processes, such as the shell of a Claude Code session in the desktop app, a folder under
// AppData cannot be made through a directory link, even with plain `fs.mkdirSync`.
function canMakeFolderThrough(link) {
  if (process.platform !== 'win32') return true;
  const probe = path.join(link, 'probe');
  try {
    fs.mkdirSync(probe, { recursive: true });
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
  fs.rmdirSync(probe);
  return true;
}

test('a file included through a link has its own includes looked for where it really is', async (t) => {
  for (const [name, link, target, extra, files] of [
    ['a linked file', '.config/ghostty/colors', 'dot/colors', 'dot/extra', { 'dot/colors': 'config-file = extra\n', [XDG]: 'config-file = colors\n' }],
    ['a linked folder', '.config/ghostty', 'dot', 'extra', { 'dot/config': 'config-file = ../extra\n' }],
  ]) {
    await t.test(name, (t) => {
      const box = mac(t);
      box.write(extra, 'theme = Nord\n');
      fs.mkdirSync(box.at('dot'), { recursive: true });
      fs.mkdirSync(path.dirname(box.at(link)), { recursive: true });
      for (const [file, text] of Object.entries(files)) box.write(file, text);
      try {
        fs.symlinkSync(box.at(target), box.at(link));
      } catch (error) {
        if (error.code === 'EPERM') return t.skip('creating links needs extra rights on Windows');
        throw error;
      }
      // apply has to add the themes folder inside the linked one.
      if (fs.statSync(box.at(link)).isDirectory() && !canMakeFolderThrough(box.at(link))) {
        return t.skip('this Windows process cannot make folders through a directory link');
      }
      const { state, error } = applyTo(box, 'ghostty');
      assert.equal(state, 'done', error);
      assert.equal(box.read(extra), 'theme = huebox\n');
      revertFrom(box, 'ghostty');
      assert.equal(box.read(extra), 'theme = Nord\n');
    });
  }
});

test('the theme from before huebox is not forgotten for a pair of installed ones', (t) => {
  const install = (box, name) => installThemes(box.context, { palettes: [palette(name, name)], apps: ['ghostty'] });
  for (const next of [
    (box) => (install(box, 'three'), box.write(XDG, 'theme = three\n')),
    (box) => applyTo(box, 'ghostty'),
  ]) {
    const box = mac(t);
    box.write(XDG, 'theme = Nord\n');
    install(box, 'one');
    install(box, 'two');
    box.write(XDG, 'theme = light:one,dark:two\n');
    next(box);
    assert.deepEqual(revertFrom(box, 'ghostty').notes, []);
    assert.equal(box.read(XDG), 'theme = Nord\n');
  }
});

test('XDG_CONFIG_HOME moves both the theme and the config', (t) => {
  const box = mac(t);
  box.context.env.XDG_CONFIG_HOME = box.at('xdg');
  fs.mkdirSync(box.at('xdg/ghostty'), { recursive: true });
  applyTo(box, 'ghostty');
  assert.deepEqual(Object.keys(box.snapshot()), ['xdg/ghostty/config', 'xdg/ghostty/themes/huebox']);
});

test('install adds themes without touching the config', (t) => {
  const box = mac(t);
  box.write(XDG, 'theme = Nord\n');
  const before = box.snapshot();
  const [result] = installThemes(box.context, { palettes: [palette('one', 'One'), palette('two', 'Two')], apps: ['ghostty'] });
  assert.equal(result.state, 'done');
  assert.deepEqual(result.notes, [
    'Set theme = <name> in your Ghostty config, then reload it with Cmd+Shift+, (Ctrl+Shift+, on Linux).',
  ]);
  assert.deepEqual(Object.keys(box.snapshot()), [XDG, '.config/ghostty/themes/one', '.config/ghostty/themes/two']);
  assert.equal(box.read(XDG), 'theme = Nord\n');
  revertFrom(box, 'ghostty');
  assert.deepEqual(box.snapshot(), before);
});

test('Ghostty is not offered on Windows', (t) => {
  const box = sandbox(t);
  box.context.platform = 'win32';
  box.write(XDG, 'theme = Nord\n');
  assert.equal(applyTo(box, 'ghostty').error, 'Ghostty is only for macOS and Linux.');
  assert.ok(!applyTheme(box.context, { palette: palette() }).some(({ id }) => id === 'ghostty'));
});

/*
 * Runs only when asked, with the path of the program: on macOS, Ghostty finds the config in Library/Application
 * Support without looking at HOME, so it may read the real one. It only prints what it has read.
 */
const PROGRAM = process.env.HUEBOX_TEST_GHOSTTY;
test('Ghostty itself takes the theme', { skip: !PROGRAM && 'set HUEBOX_TEST_GHOSTTY to the path of Ghostty' }, (t) => {
  const box = sandbox(t);
  box.context.env.XDG_CONFIG_HOME = box.at('.config');
  box.write(XDG, 'font-size = 13\n');
  assert.equal(applyTo(box, 'ghostty').state, 'done');

  const { error, status, stdout, stderr } = spawnSync(PROGRAM, ['+show-config'], {
    env: cliEnv(box),
    encoding: 'utf8',
    timeout: 60_000,
  });
  assert.equal(error, undefined);
  assert.equal(status, 0, stderr);
  const themeKeys = new Set([
    'background', 'foreground', 'cursor-color', 'cursor-text', 'selection-background', 'selection-foreground', 'palette',
  ]);
  const colors = (text) =>
    readLines(text)
      .filter(({ key }) => themeKeys.has(key))
      .map(({ key, value }) => `${key} ${value.toLowerCase()}`);
  const expected = colors(box.read(THEME_FILE));
  assert.equal(expected.length, 22);
  const shown = colors(stdout);
  assert.deepEqual(expected.filter((color) => !shown.includes(color)), [], stderr);
});
