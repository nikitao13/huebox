import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

import { APP_NAMES, APPS } from '../lib/apps.mjs';
import { findContrastWarnings, resolvePalette } from '../lib/palette.mjs';
import { generateThemeFiles } from '../scripts/build-theme.mjs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const readme = read('README.md');

function jsonBlockAfter(marker) {
  const start = readme.indexOf(marker);
  assert.notEqual(start, -1, `README.md no longer says ${marker}`);
  const match = /```json\n([\s\S]*?)\n```/.exec(readme.slice(start));
  assert.ok(match, `README.md has no json block after ${marker}`);
  return JSON.parse(match[1]);
}

test('the README example palette builds without contrast warnings', () => {
  const palette = jsonBlockAfter('harbor-night.json');
  assert.doesNotThrow(() => generateThemeFiles(palette));
  assert.deepEqual(findContrastWarnings(palette), []);
});

test('the README overrides example builds on top of the example palette', () => {
  const palette = { ...jsonBlockAfter('harbor-night.json'), ...jsonBlockAfter('### overrides') };
  assert.ok(palette.overrides);
  assert.doesNotThrow(() => generateThemeFiles(palette));
});

test('the README apps table names exactly the apps that can be named', () => {
  const section = readme.slice(readme.indexOf('\n## apps'), readme.indexOf('\n## commands'));
  // The second column of the first table.
  const table = /(?:^\|.*\n)+/m.exec(section);
  assert.ok(table, 'README.md has no apps table');
  const names = table[0].trim().split('\n').slice(2).map((row) => row.split('|')[2].trim().replaceAll('`', ''));
  const ids = APPS.map(({ id }) => id);
  assert.deepEqual(names.sort(), ids.sort(), 'README.md: the names in the apps table differ from the apps there are');
  // A name for several apps at once has no row, so it has to be explained beside the table.
  for (const name of APP_NAMES.filter((name) => !ids.includes(name))) {
    assert.ok(section.includes(`\`${name}\``), `README.md does not explain the app name ${name}`);
  }
});

test('the README names exactly the built-in themes beside the gallery', () => {
  const alt = /<img src="assets\/themes\.svg"[^>]* alt="([^"]*)"/.exec(readme);
  assert.ok(alt, 'README.md does not show assets/themes.svg');
  assert.ok(alt[1].includes(':'), "the gallery's alt text should end in a colon and the list of themes");
  const named = alt[1].slice(alt[1].lastIndexOf(':') + 1).split(/,|\band\b/).map((name) => name.trim().replace(/\.$/, ''));
  const builtIn = fs
    .readdirSync(new URL('../themes', import.meta.url))
    .map((file) => resolvePalette(JSON.parse(read(`themes/${file}`))).displayName);
  assert.deepEqual(named.filter(Boolean).sort(), builtIn.sort(), "README.md: the gallery's alt text differs from themes/");
});

test('the README lists exactly the override sections and their keys', () => {
  const clawd = resolvePalette(JSON.parse(read('themes/clawd.json')));
  const fromColors = ['canvas', 'text', 'accent'];
  const table = /^\| section \|.*\n(?:\|.*(?:\n|$))+/m.exec(readme);
  assert.ok(table, 'README.md has no table of override sections');
  const rows = Object.fromEntries(
    table[0]
      .trim()
      .split('\n')
      .slice(2)
      .map((row) => row.split('|').map((cell) => cell.trim()))
      .map(([, section, , keys]) => [section.replaceAll('`', ''), [...keys.matchAll(/`([^`]+)`/g)].map((match) => match[1])]),
  );
  const sections = ['core', 'ui', 'alpha', 'syntax', 'diff', 'shades'];
  assert.deepEqual(Object.keys(rows).sort(), [...sections].sort(), 'README.md: the override sections differ');
  // shades are written as ranges, such as `cyan100` to `cyan900`
  for (const section of sections.filter((section) => section !== 'shades')) {
    const keys = Object.keys(clawd[section]).filter((key) => section !== 'core' || !fromColors.includes(key));
    assert.deepEqual(rows[section].sort(), keys.sort(), `README.md: the keys listed for overrides.${section} differ`);
  }
});
