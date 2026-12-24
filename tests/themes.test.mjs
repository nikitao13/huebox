// Every theme in themes/ is held to the same bar, so a new one only needs its file.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { contrast, toOklch } from '../lib/color.mjs';
import { DEFAULT_THEME, readPalette } from '../lib/library.mjs';
import { findContrastWarnings, formatContrastWarnings, resolvePalette } from '../lib/palette.mjs';
import { applyTheme } from '../lib/themes.mjs';
import { generateThemeFiles } from '../scripts/build-theme.mjs';
import { ROOT, sandbox } from './helpers.mjs';

const HUES = ['red', 'yellow', 'green', 'blue', 'purple', 'cyan'];
const APPS = ['claude', 'opencode', 'codex', 'antigravity-cli', 'antigravity-app', 'pi'];

const THEMES = fs
  .readdirSync(path.join(ROOT, 'themes'))
  .filter((file) => file.endsWith('.json'))
  .map((file) => ({ name: file.slice(0, -'.json'.length), input: readPalette(path.join(ROOT, 'themes', file)) }));

// OKLab distance, worked out from lightness, chroma and hue.
function distance(first, second) {
  const lab = (hex) => {
    const [lightness, chroma, hue] = toOklch(hex);
    return [lightness, chroma * Math.cos(hue), chroma * Math.sin(hue)];
  };
  const [from, to] = [lab(first), lab(second)];
  return Math.hypot(...from.map((value, index) => value - to[index]));
}

test('no two built-in themes share a display name', () => {
  const taken = new Map();
  for (const { name, input } of THEMES) {
    const { displayName } = resolvePalette(input);
    const key = displayName.toLowerCase();
    assert.equal(taken.get(key), undefined, `${name} and ${taken.get(key)} are both called ${displayName}`);
    taken.set(key, name);
  }
});

for (const { name, input } of THEMES) {
  test(`${name} resolves, is named after its file and has a description`, () => {
    assert.doesNotThrow(() => resolvePalette(input), name);
    assert.equal(input.name, name, `${name}.json has the name "${input.name}" inside`);
    assert.ok(input.description?.trim(), `${name} has no description`);
  });

  test(`${name} works in every app`, (t) => {
    const box = sandbox(t);
    const results = applyTheme(box.context, { palette: input, apps: APPS, dryRun: true });
    assert.deepEqual(results.map(({ id }) => id).sort(), [...APPS].sort(), name);

    // Windows Terminal is only themed on Windows, and only where it has made its settings file.
    box.write('AppData/Local/Packages/Microsoft.WindowsTerminal_8wekyb3d8bbwe/LocalState/settings.json', '{}\n');
    const windows = { ...box.context, platform: 'win32', env: { ...box.context.env, LOCALAPPDATA: box.at('AppData/Local') } };
    results.push(...applyTheme(windows, { palette: input, apps: ['windows-terminal'], dryRun: true }));
    assert.equal(results.length, APPS.length + 1, name);

    for (const { label, state, error } of results) assert.equal(state, 'done', `${name} in ${label}: ${error}`);
  });

  // The default theme is matched by hand to another app's colors, which is not ours to change.
  if (name === DEFAULT_THEME) continue;

  test(`${name} is easy to read`, () => {
    const warnings = findContrastWarnings(input);
    assert.deepEqual(warnings, [], `${name}: ${formatContrastWarnings(warnings)}`);

    const { background, text } = input.colors;
    const body = contrast(text, background);
    assert.ok(body >= 10 && body <= 18, `${name}: text ${text} is ${body.toFixed(2)}:1 on ${background}, not 10 to 18`);

    for (const key of ['accent', ...HUES]) {
      const ratio = contrast(input.colors[key], background);
      assert.ok(ratio >= 5.5, `${name}: ${key} ${input.colors[key]} is ${ratio.toFixed(2)}:1 on ${background}, under 5.5`);
    }
  });

  test(`${name} has hues that are distinct and belong together`, () => {
    const { colors } = input;
    const check = (first, second, minimum) => {
      const apart = distance(colors[first], colors[second]);
      assert.ok(
        apart >= minimum,
        `${name}: ${first} ${colors[first]} and ${second} ${colors[second]} are ${apart.toFixed(3)} apart, under ${minimum}`,
      );
    };
    HUES.forEach((hue, index) => HUES.slice(index + 1).forEach((other) => check(hue, other, 0.07)));
    check('accent', 'red', 0.09);

    const lightness = HUES.map((hue) => toOklch(colors[hue])[0]);
    const range = Math.max(...lightness) - Math.min(...lightness);
    const listed = HUES.map((hue, index) => `${hue} ${colors[hue]} ${lightness[index].toFixed(3)}`).join(', ');
    assert.ok(range <= 0.18, `${name}: hue lightness spans ${range.toFixed(3)}, over 0.18 (${listed})`);
  });
}

// Terminals that brighten bold text draw whole prompts in these, so they must not wash out.
test('every theme keeps its color in the bright terminal colors', () => {
  for (const { name, input } of THEMES) {
    const [scheme] = JSON.parse(generateThemeFiles(input)[`windows-terminal/${input.name}.json`]).schemes;
    for (const hue of HUES) {
      const normal = scheme[hue];
      const bright = scheme[`bright${hue[0].toUpperCase()}${hue.slice(1)}`];
      const [lightness, chroma] = toOklch(normal);
      const [brightLightness, brightChroma] = toOklch(bright);
      assert.ok(brightLightness > lightness, `${name} bright ${hue} is not lighter than ${hue}`);
      // Some blues, purples and reds have no more color to give at a higher lightness.
      assert.ok(brightChroma >= chroma * 0.85, `${name} bright ${hue} ${bright} is paler than ${normal}`);
      assert.ok(contrast(bright, scheme.background) >= 4.5, `${name} bright ${hue} is hard to read`);
    }
  }
});
