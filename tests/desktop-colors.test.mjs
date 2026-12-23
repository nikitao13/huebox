import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { contrast, mix } from '../lib/color.mjs';
import { desktopColors } from '../lib/desktop-colors.mjs';
import { resolvePalette } from '../lib/palette.mjs';

const THEMES = new URL('../themes/', import.meta.url);

const read = (file) => JSON.parse(fs.readFileSync(new URL(file, THEMES), 'utf8'));
const load = (name) => resolvePalette(read(`${name}.json`));
const builtIns = () => fs.readdirSync(THEMES).map((file) => resolvePalette(read(file)));

const names = (prefix, steps) => steps.split(' ').map((step) => `${prefix}${step}`);
const NAMES = [
  ...names(
    'gray-',
    '0 10 20 30 40 50 60 70 80 90 100 150 200 250 300 350 400 450 500 550 600 650 700 750 800 810 820 830 840 850 860 870 880 890 900',
  ),
  ...names('role-accent-', '50 100 250 300 400 450 600 700 800 850 fill fill-hover on'),
  ...names('role-danger-', '100 250 300 400 450 600 700 800 fill fill-hover on'),
  ...names('role-success-', '100 250 400 450 600 700 800 fill fill-hover on'),
  ...names('role-warning-', '100 200 250 300 600 700 800 fill fill-hover on'),
  ...names('role-pro-', '100 250 300 400 450 600 700 800 fill fill-hover on'),
  ...names('role-tooltip-', 'bg fg'),
  ...names('fill-git-', 'added modified'),
  ...names('text-git-', 'added removed modified merged closed conflicting draft'),
];

// The same palettes on every run.
function randomDarkPalettes(count) {
  let seed = 1;
  const below = (limit) => {
    seed = (seed * 48271) % 2147483647;
    return seed % limit;
  };
  const color = (low, high) =>
    `#${[0, 1, 2].map(() => (low + below(high - low)).toString(16).padStart(2, '0')).join('')}`;
  return Array.from({ length: count }, (_, index) => {
    const others = ['accent', 'red', 'yellow', 'green', 'blue', 'purple', 'cyan'];
    const colors = { background: color(0, 0x30), text: color(0xc0, 0x100) };
    for (const name of others) colors[name] = color(0, 0x100);
    return resolvePalette({ name: `random-${index}`, colors });
  });
}

test('every color name the app reads is set', () => {
  const colors = desktopColors(load('arcade'));
  assert.equal(NAMES.length, 101);
  assert.deepEqual(Object.keys(colors).sort(), [...NAMES].sort());
  for (const value of Object.values(colors)) assert.match(value, /^#[0-9A-F]{6}$/);
});

test("the surfaces and the main colors are the palette's own", () => {
  const colors = desktopColors(load('arcade'));
  assert.equal(colors['gray-900'], '#121029');
  assert.equal(colors['gray-850'], '#181730');
  assert.equal(colors['gray-830'], '#1C1B34');
  assert.equal(colors['gray-800'], '#1F1E37');
  assert.equal(colors['gray-50'], '#E7E6F5');
  assert.equal(colors['role-accent-fill'], '#FF70BB');
  assert.equal(colors['role-danger-300'], '#FE6A71');
  assert.equal(colors['text-git-added'], '#63EA89');
});

test('text is readable in every built-in theme and in 200 random dark ones', () => {
  for (const palette of [...builtIns(), ...randomDarkPalettes(200)]) {
    const colors = desktopColors(palette);
    const readable = (first, second, ratio) =>
      assert.ok(contrast(colors[first], colors[second]) >= ratio, `${palette.name}: ${first} on ${second}`);
    const git = ['added', 'removed', 'modified', 'merged', 'closed', 'conflicting', 'draft'];
    // Everything the app writes with, on every surface it can sit on: the page, sidebar, cards and hovered rows.
    const texts = [
      'gray-50',
      'gray-200',
      'gray-400',
      ...git.map((name) => `text-git-${name}`),
      ...['accent', 'danger', 'success', 'warning', 'pro'].map((role) => `role-${role}-fill`),
    ];
    for (const text of texts) {
      for (const surface of ['gray-900', 'gray-850', 'gray-830', 'gray-800']) readable(text, surface, 4.5);
    }
    for (const role of ['accent', 'danger', 'success', 'warning', 'pro']) {
      readable(`role-${role}-on`, `role-${role}-fill`, 4.5);
      readable(`role-${role}-on`, `role-${role}-fill-hover`, 4.5);
      // Hovering a button has to show.
      assert.notEqual(colors[`role-${role}-fill-hover`], colors[`role-${role}-fill`], `${palette.name}: ${role} hover`);
    }
  }
});

test("dim text in a user's palette is lifted until it can be read", () => {
  const input = read('arcade.json');
  input.overrides = { core: { textMuted: '#2A2942' } };
  const colors = desktopColors(resolvePalette(input));
  assert.notEqual(colors['gray-400'], '#2A2942');
  assert.ok(contrast(colors['gray-400'], colors['gray-800']) >= 4.5);
});

test('secondary text is readable on a raised fill, and still dimmer than normal text', () => {
  for (const file of fs.readdirSync(THEMES)) {
    const palette = resolvePalette(read(file));
    const colors = desktopColors(palette);
    // The app lays its own translucent fills over the surfaces, so text can sit on something lighter than hover.
    const raised = mix(colors['gray-800'], '#FFFFFF', 0.14);
    assert.ok(contrast(colors['gray-200'], raised) >= 4.5, `${palette.name}: secondary text on a raised fill`);
    const onPage = (name) => contrast(colors[name], colors['gray-900']);
    assert.ok(onPage('gray-50') > onPage('gray-200'), `${palette.name}: secondary against normal text`);
    assert.ok(onPage('gray-200') > onPage('gray-400'), `${palette.name}: dim against secondary text`);
  }
});

test("secondary text never outshines normal text, even in a user's dim palette", () => {
  const input = read('arcade.json');
  input.colors.text = '#8A8A8A';
  input.overrides = { core: { textSecondary: '#808080', textMuted: '#707070' } };
  const colors = desktopColors(resolvePalette(input));
  assert.ok(contrast(colors['gray-50'], colors['gray-900']) >= contrast(colors['gray-200'], colors['gray-900']));
});
