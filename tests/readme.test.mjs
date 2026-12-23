import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

import { APP_NAMES } from '../lib/apps.mjs';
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

test('the README apps table has every name an app can be called by', () => {
  const table = readme.slice(readme.indexOf('\n## apps'), readme.indexOf('\n## commands'));
  const rows = table.split('\n').filter((line) => line.startsWith('| '));
  for (const name of APP_NAMES.filter((name) => name !== 'antigravity')) {
    assert.ok(rows.some((row) => row.includes(`| \`${name}\` |`)), `the apps table has no row for ${name}`);
  }
});

test('the README names every built-in theme beside the gallery', () => {
  const alt = /<img src="assets\/themes\.svg"[^>]* alt="([^"]*)"/.exec(readme);
  assert.ok(alt, 'README.md does not show assets/themes.svg');
  for (const file of fs.readdirSync(new URL('../themes', import.meta.url))) {
    const { displayName } = resolvePalette(JSON.parse(read(`themes/${file}`)));
    assert.ok(alt[1].includes(displayName), `the gallery's alt text does not name ${displayName}`);
  }
});

test('the README lists every override section and key', () => {
  const clawd = resolvePalette(JSON.parse(read('themes/clawd.json')));
  const fromColors = ['canvas', 'text', 'accent'];
  for (const section of ['core', 'ui', 'alpha', 'syntax', 'diff', 'shades']) {
    const row = readme.split('\n').find((line) => line.startsWith(`| \`${section}\` |`));
    assert.ok(row, `README.md has no overrides row for ${section}`);
    // shades are written as ranges, such as `cyan100` to `cyan900`
    if (section === 'shades') continue;
    for (const key of Object.keys(clawd[section])) {
      if (section === 'core' && fromColors.includes(key)) continue;
      assert.ok(row.includes(`\`${key}\``), `README.md does not list overrides.${section}.${key}`);
    }
  }
});
