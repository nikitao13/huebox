import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { findContrastWarnings, resolvePalette } from '../lib/palette.mjs';
import { generateThemeFiles } from '../scripts/build-theme.mjs';
import { sandboxAppData } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COLOR_NAMES = ['background', 'text', 'accent', 'red', 'yellow', 'green', 'blue', 'purple', 'cyan'];

const palette = (name, hexes) => ({
  name,
  colors: Object.fromEntries(hexes.split(' ').map((hex, index) => [COLOR_NAMES[index], `#${hex}`])),
});

const PALETTES = [
  palette('mocha', '1e1e2e cdd6f4 89b4fa f38ba8 f9e2af a6e3a1 89b4fa cba6f7 94e2d5'),
  palette('nordic', '2e3440 d8dee9 88c0d0 bf616a ebcb8b a3be8c 81a1c1 b48ead 88c0d0'),
  palette('gruvbox', '282828 ebdbb2 83a598 fb4934 fabd2f b8bb26 83a598 d3869b 8ec07c'),
  palette('tokyo', '1a1b26 c0caf5 7aa2f7 f7768e e0af68 9ece6a 7aa2f7 9d7cd8 7dcfff'),
  palette('dracula', '282a36 f8f8f2 bd93f9 ff5555 f1fa8c 50fa7b bd93f9 bd93f9 8be9fd'),
  palette('rose-pine', '191724 e0def4 9ccfd8 eb6f92 f6c177 31748f 9ccfd8 c4a7e7 9ccfd8'),
  palette('black', '000000 ffffff 7aa2f7 f7768e e0af68 9ece6a 7aa2f7 9d7cd8 7dcfff'),
];
const nord = () => structuredClone(PALETTES[1]);
const readable = () => palette('readable', '101010 ffffff ffd0b0 ffc0c0 ffe9a0 c0f0c0 c0d8ff e8c8ff b0f0f0');

// WCAG contrast, written out here so a mistake in lib/color.mjs cannot hide itself.
function contrast(a, b) {
  const luminance = (hex) => {
    const [r, g, blue] = [1, 3, 5]
      .map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// OKLab lightness, for checking that shades run from light to dark.
function lightness(hex) {
  const [r, g, b] = [1, 3, 5]
    .map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return (
    0.2104542553 * Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) +
    0.793617785 * Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) -
    0.0040720468 * Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  );
}

function assertReadable(label, color, backgrounds, target) {
  for (const background of backgrounds) {
    const ratio = contrast(color, background);
    assert.ok(ratio >= target, `${label} ${color} is ${ratio.toFixed(3)}:1 on ${background}, wants ${target}:1`);
  }
}

test('a name and nine colors are enough to build every file', () => {
  const files = generateThemeFiles(nord());
  assert.deepEqual(Object.keys(files), [
    'antigravity/app/plugin.json',
    'antigravity/app/themes/nordic-dark.json',
    'antigravity/cli/nordic.json',
    'assets/palette.svg',
    'assets/syntax.svg',
    'claude/desktop/hooks.json',
    'claude/desktop/nordic.js',
    'claude/desktop/plugin.json',
    'claude/nordic.json',
    'codex/nordic-theme.txt',
    'codex/nordic.tmTheme',
    'ghostty/nordic',
    'iterm2/nordic.json',
    'opencode/nordic.json',
    'pi/nordic.json',
    'powershell/nordic.ps1',
    'vscode/nordic-color-theme.json',
    'vscode/package.json',
    'windows-terminal/nordic.json',
  ]);
  for (const [file, content] of Object.entries(files)) {
    assert.doesNotMatch(content, /undefined|NaN|null<|#NAN/, file);
    if (file.endsWith('.json')) JSON.parse(content);
  }
  const plugin = JSON.parse(files['antigravity/app/plugin.json']);
  assert.equal(plugin.version, '1.0.0');
  assert.deepEqual(plugin.keywords, ['theme', 'nordic', 'dark']);
  for (const key of ['author', 'homepage', 'repository', 'license']) assert.equal(key in plugin, false, key);
});

test('the nine colors reach their roles exactly as typed', () => {
  const input = nord();
  const { background, text, accent, red, yellow, green, blue, purple, cyan } = input.colors;
  const { core, ui, syntax, shades } = resolvePalette(input);

  assert.deepEqual([core.canvas, core.text, core.accent], [background, text, accent]);
  assert.deepEqual([ui.error, ui.warning, ui.success, ui.info], [red, yellow, green, blue]);
  assert.deepEqual(syntax, {
    comment: syntax.comment,
    keyword: purple,
    function: blue,
    variable: text,
    string: green,
    number: cyan,
    type: yellow,
    operator: text,
    punctuation: syntax.punctuation,
    tag: red,
    attrName: yellow,
    regex: cyan,
  });
  assert.deepEqual([shades.cyan300, shades.purple300], [cyan, purple]);
});

test('shades and alpha borders have the expected keys', () => {
  const { alpha, shades } = resolvePalette(nord());
  const steps = {
    accent: [100, 600, 700, 800, 900],
    red: [100, 200, 500, 600, 700, 800, 900],
    yellow: [100, 200, 400, 500, 600, 700, 800, 900],
    green: [100, 200, 400, 500, 600, 700, 800, 900],
    cyan: [100, 200, 300, 400, 500, 600, 700, 800, 900],
    blue: [100, 400, 500, 600, 700, 800, 900],
    purple: [100, 200, 300, 400, 500, 600, 700, 800, 900],
  };
  const expected = ['gray500', ...Object.entries(steps).flatMap(([hue, list]) => list.map((step) => `${hue}${step}`))];
  assert.deepEqual(Object.keys(shades).sort(), expected.sort());
  assert.deepEqual(alpha, {
    border: '#ffffff0a',
    cardBorder: '#ffffff14',
    borderStrong: '#ffffff1a',
    cardBorderStrong: '#ffffff26',
  });
});

test('a missing display name, description and plugin get defaults', () => {
  const resolved = resolvePalette({ ...nord(), name: 'midnight-owl' });
  assert.equal(resolved.displayName, 'Midnight Owl');
  assert.equal(resolved.description, 'A dark theme made with huebox.');
  assert.deepEqual(resolved.plugin, { version: '1.0.0', tags: [] });

  const given = resolvePalette({ ...nord(), displayName: 'Mine', description: 'Mine.', plugin: { license: 'MIT' } });
  assert.deepEqual([given.displayName, given.description], ['Mine', 'Mine.']);
  assert.deepEqual(given.plugin, { version: '1.0.0', tags: [], license: 'MIT' });
});

// Every color huebox works out, against what it has to be readable on.
function assertWorkedOutColorsReadable(resolved) {
  const { core: c, ui: u, syntax: s, diff: d, shades: x } = resolved;
  const flat = [c.canvas, c.surface];
  const diffs = [d.addedBg, d.removedBg];

  assertReadable('core.border', c.border, [c.canvas], 1.3);
  assertReadable('core.lineNumber', c.lineNumber,
    [c.canvas, d.contextBg, ...diffs, d.addedLineNumberBg, d.removedLineNumberBg], 3);
  assertReadable('core.textMuted', c.textMuted, flat, 4.5);
  assertReadable('core.textSecondary', c.textSecondary, [...flat, c.raised, u.searchActive], 4.5);
  assertReadable('syntax.comment', s.comment, flat, 4.5);
  assertReadable('syntax.comment', s.comment, diffs, 3);
  assertReadable('syntax.punctuation', s.punctuation, flat, 4.5);
  assertReadable('syntax.punctuation', s.punctuation, diffs, 3);
  assertReadable('diff.context', d.context, [d.contextBg], 4.5);
  assertReadable('ui.link', u.link, flat, 4.5);
  assertReadable('ui.destructive', u.destructive, flat, 4.5);
  assertReadable('diff.added', d.added, [...flat, d.addedBg], 4.5);
  assertReadable('diff.removed', d.removed, [...flat, d.removedBg], 4.5);
  assertReadable('text on green500', c.text, [x.green500], 4.5);
  assertReadable('text on red500', c.text, [x.red500], 4.5);

  // Panels and highlights have to stand out from the background, even a black one.
  const neutrals = [
    ['diff.contextBg', d.contextBg, 1.02],
    ['core.surface', c.surface, 1.05],
    ['core.card', c.card, 1.1],
    ['core.hover', c.hover, 1.14],
    ['core.raised', c.raised, 1.2],
    ['ui.search', u.search, 1.2],
    ['ui.searchActive', u.searchActive, 1.3],
    ['shades.gray500', x.gray500, 1.4],
  ];
  for (const [label, color, minimum] of neutrals) assertReadable(label, color, [c.canvas], minimum);

  assertReadable('diff.addedBg', d.addedBg, [c.canvas], 1.45);
  assertReadable('diff.removedBg', d.removedBg, [c.canvas], 1.2);
  assertReadable('diff.addedLineNumberBg', d.addedLineNumberBg, [c.canvas], 1.22);
  assertReadable('diff.removedLineNumberBg', d.removedLineNumberBg, [c.canvas], 1.1);
}

for (const input of PALETTES) {
  test(`worked-out colors are readable for ${input.name}`, () => {
    assertWorkedOutColorsReadable(resolvePalette(input));
  });

  test(`diff backgrounds keep their green and red for ${input.name}`, () => {
    const { diff } = resolvePalette(input);
    const redAndGreen = (hex) => [1, 3].map((index) => parseInt(hex.slice(index, index + 2), 16));
    for (const key of ['addedBg', 'addedLineNumberBg']) {
      const [red, green] = redAndGreen(diff[key]);
      assert.ok(green > red, `${key} ${diff[key]}`);
    }
    for (const key of ['removedBg', 'removedLineNumberBg']) {
      const [red, green] = redAndGreen(diff[key]);
      assert.ok(red > green, `${key} ${diff[key]}`);
    }
  });

  test(`shades run from light to dark for ${input.name}`, () => {
    const { core: c, ui: u, shades } = resolvePalette(input);
    const { red, yellow, green, blue } = input.colors;
    const bases = {
      accent: { 200: c.accentTint, 300: c.accentSoft, 400: c.accent, 500: c.accentHover },
      red: { 300: red },
      yellow: { 300: yellow },
      green: { 300: green },
      cyan: {},
      blue: { 200: u.link, 300: blue },
      purple: {},
    };
    for (const [hue, roles] of Object.entries(bases)) {
      const ramp = [100, 200, 300, 400, 500, 600, 700, 800, 900]
        .map((step) => roles[step] ?? shades[`${hue}${step}`])
        .filter(Boolean)
        .map(lightness);
      ramp.slice(1).forEach((value, index) => {
        assert.ok(value <= ramp[index] + 0.002, `${hue} gets lighter at position ${index + 1}: ${ramp}`);
      });
    }
  });

  test(`only typed colors are warned about for ${input.name}`, () => {
    const keys = findContrastWarnings(input).map(({ key }) => key);
    assert.ok(keys.every((key) => key.startsWith('colors.')), keys.join());
    assert.equal(new Set(keys).size, keys.length);
  });
}

test('diff context, links and punctuation are adjusted until readable', () => {
  const dim = resolvePalette({ ...nord(), colors: { ...nord().colors, background: '#1E1E1E', text: '#B4B4B4' } });
  assertReadable('diff.context', dim.diff.context, [dim.diff.contextBg], 4.5);
  assertReadable('syntax.punctuation', dim.syntax.punctuation, [dim.core.canvas, dim.core.surface], 4.5);
  assertReadable('syntax.punctuation', dim.syntax.punctuation, [dim.diff.addedBg, dim.diff.removedBg], 3);

  const colors = { ...nord().colors, background: '#443E54', text: '#FFFFFF', blue: '#211A2E' };
  const dark = resolvePalette({ ...nord(), colors });
  assertReadable('ui.link', dark.ui.link, [dark.core.canvas, dark.core.surface], 4.5);

  const light = resolvePalette({ ...nord(), overrides: { diff: { addedBg: '#56654F' } } });
  assertReadable('syntax.punctuation', light.syntax.punctuation, [light.diff.addedBg], 3);
});

// The defaults never make these backgrounds the hardest ones, so lighter overrides are needed to test them.
test('comments stay readable on a lighter added line', () => {
  const { syntax, diff } = resolvePalette({ ...nord(), overrides: { diff: { addedBg: '#56654F' } } });
  assertReadable('syntax.comment', syntax.comment, [diff.addedBg], 3);
});

test('line numbers stay readable on lighter line number columns', () => {
  for (const key of ['addedLineNumberBg', 'removedLineNumberBg']) {
    const { core, diff } = resolvePalette({ ...nord(), overrides: { diff: { [key]: '#56654F' } } });
    assertReadable('core.lineNumber', core.lineNumber, [diff[key]], 3);
  }
});

test('typed code colors are warned about below 3:1 on diff lines', () => {
  const addedBg = '#828282';
  const keyword = '#E8C8FF';
  const ratio = contrast(keyword, addedBg);
  assert.ok(ratio > 2 && ratio < 3, `${ratio}`);

  const warnings = findContrastWarnings({ ...readable(), overrides: { syntax: { keyword }, diff: { addedBg } } });

  const found = warnings.find(({ key }) => key === 'overrides.syntax.keyword');
  assert.deepEqual([found?.background, found?.target], ['added lines', 3]);
});

test('typed line numbers are warned about on line number columns', () => {
  const overrides = { core: { lineNumber: '#808080' }, diff: { removedLineNumberBg: '#555555' } };
  const [found] = findContrastWarnings({ ...readable(), overrides });
  assert.deepEqual([found.key, found.background, found.target], ['overrides.core.lineNumber', 'line number columns', 3]);
});

// The complete result for one palette. A change here changes the look of people's themes, so update
// tests/fixtures/nordic.json only on purpose.
test('the worked-out colors for a palette stay the same', () => {
  const expected = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/nordic.json'), 'utf8'));
  assert.deepEqual(resolvePalette(nord()), expected);
});

// A small seeded generator (mulberry32), so every run tries the same palettes.
function randomNumbers(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomDarkPalettes(count) {
  const random = randomNumbers(1);
  const color = (limit = 256) =>
    `#${[0, 1, 2].map(() => Math.floor(random() * limit).toString(16).padStart(2, '0')).join('')}`;
  return Array.from({ length: count }, (_, index) => {
    // Some backgrounds nearly black, some about as light as text at 7:1 allows.
    const limit = [8, 48, 80][index % 3];
    let background;
    let text;
    // Drawn again as a pair: the lighter backgrounds leave very little room for the text.
    do {
      background = color(limit);
      text = color();
    } while (contrast(text, background) < 7);
    const colors = { background, text };
    for (const name of COLOR_NAMES.slice(2)) colors[name] = color();
    return { name: `random-${index}`, colors };
  });
}

test('worked-out colors are readable for random dark palettes', () => {
  for (const input of randomDarkPalettes(200)) {
    try {
      assertWorkedOutColorsReadable(resolvePalette(input));
    } catch (error) {
      error.message = `${error.message}\n${JSON.stringify(input.colors)}`;
      throw error;
    }
  }
});

test('an override is used as typed and changes nothing else', () => {
  const before = resolvePalette(nord());
  const after = resolvePalette({ ...nord(), overrides: { syntax: { keyword: '#010203' } } });
  assert.deepEqual(after, { ...before, syntax: { ...before.syntax, keyword: '#010203' } });
});

test('derived text is made readable against an overridden background', () => {
  const before = resolvePalette(nord());
  const after = resolvePalette({ ...nord(), overrides: { core: { surface: '#4C566A' } } });
  assert.notEqual(after.core.textMuted, before.core.textMuted);
  assertReadable('core.textMuted', after.core.textMuted, ['#4C566A'], 4.5);
  assertReadable('syntax.comment', after.syntax.comment, ['#4C566A'], 4.5);
});

test('a typed color that is hard to read is warned about once, at its worst', () => {
  const input = nord();
  const { core, diff } = resolvePalette(input);
  const { red } = input.colors;
  const checks = [
    ...[core.canvas, core.surface].map((background) => [background, 4.5]),
    ...[diff.addedBg, diff.removedBg].map((background) => [background, 3]),
  ].map(([background, target]) => ({ background, target, ratio: contrast(red, background) }));
  const worst = checks.sort((a, b) => a.ratio / a.target - b.ratio / b.target)[0];

  const found = findContrastWarnings(input).filter(({ key }) => key === 'colors.red');

  assert.equal(found.length, 1);
  assert.equal(found[0].color, red);
  assert.equal(found[0].backgroundColor, worst.background);
  assert.equal(found[0].target, worst.target);
  assert.ok(Math.abs(found[0].ratio - worst.ratio) < 1e-9);
});

test('a readable palette gets no warnings', () => {
  assert.deepEqual(findContrastWarnings(readable()), []);
});

test('a warning follows the color into an override', () => {
  const warnings = findContrastWarnings({
    ...readable(),
    overrides: { ui: { error: '#402020' }, diff: { context: '#303030' } },
  });
  assert.deepEqual(warnings.map(({ key }) => key), ['overrides.ui.error', 'overrides.diff.context']);
  assert.equal(warnings[0].background, 'the sidebar and panels');
  assert.equal(warnings[1].background, 'unchanged diff lines');

  const moved = findContrastWarnings({ ...nord(), overrides: { ui: { error: '#FFFFFF' }, syntax: { tag: '#FFFFFF' } } });
  assert.ok(!moved.some(({ key }) => key === 'colors.red'));
});

test('mistakes in a palette are explained', () => {
  const fails = (change, message) => {
    const input = nord();
    change(input);
    assert.throws(() => resolvePalette(input), message);
  };
  assert.throws(() => resolvePalette(null), /Palette must be a JSON object/);
  fails((p) => (p.name = 'Not A Slug'), /palette\.name must be a lowercase slug/);
  fails((p) => (p.displayName = ' '), /palette\.displayName must be a non-empty string/);
  fails((p) => (p.colour = {}), /^Error: palette\.colour is not a key huebox knows\. Choose from: name,.*colors/);
  fails((p) => (p.colors.orange = '#000000'), /palette\.colors\.orange is not a color huebox knows\. Choose from: background,/);
  fails((p) => delete p.colors.cyan, /palette\.colors\.cyan must be a #RRGGBB color/);
  fails((p) => (p.colors.accent = 'orange'), /palette\.colors\.accent must be a #RRGGBB color/);
  fails((p) => (p.overrides = { colors: {} }), /palette\.overrides\.colors is not.*Choose from: core, ui, alpha, syntax, diff, shades/);
  fails((p) => (p.overrides = { syntax: { keywrod: '#000000' } }), /palette\.overrides\.syntax\.keywrod is not a color huebox knows\. Choose from: comment, keyword, /);
  fails((p) => (p.overrides = { core: { canvas: '#000000' } }), /palette\.overrides\.core\.canvas is not a color huebox knows/);
  fails((p) => (p.overrides = { shades: { red300: '#000000' } }), /palette\.overrides\.shades\.red300 is not/);
  fails((p) => (p.overrides = { ui: [] }), /palette\.overrides\.ui must be an object/);
  fails((p) => (p.overrides = { alpha: { border: '#fff' } }), /palette\.overrides\.alpha\.border must be a #RRGGBB or #RRGGBBAA color/);
  fails((p) => (p.plugin = { licence: 'MIT' }), /palette\.plugin\.licence is not.*Choose from: version, /);
  fails((p) => (p.plugin = { author: { name: 'A', email: 'a@b' } }), /palette\.plugin\.author\.email is not.*Choose from: name, url/);
  fails((p) => (p.plugin = { author: {} }), /palette\.plugin\.author\.name must be a non-empty string/);
  fails((p) => (p.plugin = { version: '' }), /palette\.plugin\.version must be a non-empty string/);
  fails((p) => (p.plugin = { tags: 'dark' }), /palette\.plugin\.tags must be an array/);
});

test('a palette in the old 100-color format is told what to do instead', () => {
  const old = { name: 'old', displayName: 'Old', description: 'Old.', core: {}, ui: {}, opencode: { hueExtras: {} } };
  assert.throws(
    () => resolvePalette(old),
    /palette\.colors must be an object.*background, text, accent, red, yellow, green, blue, purple, cyan/,
  );
});

test('light palettes are refused', () => {
  const message =
    'huebox only makes dark themes for now, so palette.colors.background must be darker than palette.colors.text.';
  for (const [background, text] of [['#FFFFFF', '#000000'], ['#444444', '#444444']]) {
    const input = nord();
    Object.assign(input.colors, { background, text });
    assert.throws(() => resolvePalette(input), { message });
  }
});

// Runs a script with a throwaway home folder and nothing on the PATH.
function runScript(t, input, script, ...args) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'huebox-palette-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const file = path.join(home, 'palette.json');
  fs.writeFileSync(file, JSON.stringify(input));
  const env = { ...process.env, HOME: home, USERPROFILE: home, PATH: '' };
  for (const name of ['CODEX_HOME', 'XDG_CONFIG_HOME', 'XDG_STATE_HOME', 'HUEBOX_HOME', 'CLAUDE_CONFIG_DIR']) delete env[name];
  sandboxAppData(env, home);
  const filled = args.map((arg) => arg.replace('$palette', file).replace('$out', path.join(home, 'out')));
  return spawnSync(process.execPath, [path.join(ROOT, script), ...filled], { env, encoding: 'utf8' });
}

test('huebox apply warns about a hard-to-read palette file without failing', (t) => {
  for (const extra of [[], ['--dry-run']]) {
    const result = runScript(t, nord(), 'bin/huebox.mjs', 'apply', 'codex', '--palette', '$palette', ...extra);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /^Hard to read:\n {2}colors\.\w+ #\w{6} is \d\.\d:1 on .+ \(aim for at least (3|4\.5):1\)$/m);
    assert.match(result.stderr, / {2}colors\.red #bf616a is /);
    assert.doesNotMatch(result.stdout, /Hard to read/);
  }
});

test('huebox apply says nothing about the built-in theme', (t) => {
  const result = runScript(t, {}, 'bin/huebox.mjs', 'apply', 'codex');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
});

test('huebox apply still warns when it finds no app to theme', (t) => {
  const result = runScript(t, nord(), 'bin/huebox.mjs', 'apply', '--palette', '$palette', '--dry-run');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^Hard to read:\n[^]*No supported apps were found/);
});

test('the build warns unless it is only checking or told to be quiet', (t) => {
  const build = (...args) => runScript(t, nord(), 'scripts/build-theme.mjs', '--palette', '$palette', '--out', '$out', ...args);
  assert.match(build().stderr, /^Hard to read:\n/);
  assert.equal(build('--quiet').stderr, '');
  assert.doesNotMatch(build('--check').stderr, /Hard to read/);
});

test('text in a palette cannot carry control characters', () => {
  const sets = {
    'palette.displayName': (input, text) => (input.displayName = text),
    'palette.description': (input, text) => (input.description = text),
    'palette.plugin.version': (input, text) => (input.plugin = { version: text }),
    'palette.plugin.author.name': (input, text) => (input.plugin = { author: { name: text } }),
    'palette.plugin.author.url': (input, text) => (input.plugin = { author: { name: 'a', url: text } }),
    'palette.plugin.tags': (input, text) => (input.plugin = { tags: [text] }),
  };
  for (const [path, set] of Object.entries(sets)) {
    for (const character of ['\u001b', '\u0007', '\n', '\u007f', '\u009b']) {
      const input = nord();
      set(input, `before${character}after`);
      assert.throws(() => resolvePalette(input), { message: new RegExp(`${path}.*control characters`) }, path);
    }
  }
  assert.equal(resolvePalette({ ...nord(), displayName: 'Café ☕ 夜' }).displayName, 'Café ☕ 夜');
});
