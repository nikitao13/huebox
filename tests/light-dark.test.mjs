// Ghostty, Pi and Windows Terminal can hold one theme for light mode and one for dark. huebox themes are dark,
// so they take the dark half of such a pair and leave the light one to the user.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, test } from 'node:test';

import { findEdits } from '../lib/state.mjs';
import { applyTheme, getStatus, installThemes, revertTheme } from '../lib/themes.mjs';
import { palette, sandbox } from './helpers.mjs';

const ONE = palette('one', 'One');
const TWO = palette('two', 'Two');
const WT = 'AppData/Local/Packages/Microsoft.WindowsTerminal_8wekyb3d8bbwe/LocalState/settings.json';
const WT_PREVIEW = WT.replace('WindowsTerminal', 'WindowsTerminalPreview');

const terminalSettings = (scheme) =>
  `{\n  // mine\n  "profiles": {\n    "defaults": { "colorScheme": ${scheme}, "opacity": 90 },\n    "list": []\n  }\n}\n`;

// `write` is a config with a pair in it, laid out the way a user might. `nameOf` is what a theme goes by there.
const APPS = {
  ghostty: {
    platform: 'darwin',
    file: '.config/ghostty/config',
    write: (light, dark) => `font-size = 13\ntheme = dark: ${dark} , light:${light}\n`,
    single: (name) => `font-size = 13\ntheme = ${name}\n`,
    nameOf: () => 'huebox',
    edit: (text) => text.replace('13', '14'),
  },
  pi: {
    platform: 'linux',
    file: '.pi/agent/settings.json',
    write: (light, dark) => `{\n  "quiet": true,\n  "theme": "${light}/${dark}"\n}\n`,
    single: (name) => `{\n  "quiet": true,\n  "theme": "${name}"\n}\n`,
    nameOf: () => 'huebox',
    edit: (text) => text.replace('true', 'false'),
  },
  'windows-terminal': {
    platform: 'win32',
    file: WT,
    write: (light, dark) => terminalSettings(`{ "dark": "${dark}", /* day */ "light": "${light}" }`),
    single: (name) => terminalSettings(`"${name}"`),
    nameOf: ({ displayName }) => displayName,
    edit: (text) => text.replace('90', '80'),
  },
};

for (const [id, { platform, file, write, single, nameOf, edit }] of Object.entries(APPS)) {
  describe(id, () => {
    const setUp = (t, text) => {
      const box = sandbox(t);
      box.context.platform = platform;
      box.write(file, text);
      return box;
    };
    const apply = (box, theme) => {
      const [result] = applyTheme(box.context, { palette: theme, apps: [id] });
      assert.equal(result.state, 'done', result.error);
      return result;
    };
    const revert = (box) => {
      const [result] = revertTheme(box.context, { apps: [id] });
      assert.equal(result.state, 'done', result.error);
      return result;
    };
    const status = (box) => getStatus(box.context).find((entry) => entry.id === id);

    test('apply takes the dark half, says so, and revert restores every byte', (t) => {
      const box = setUp(t, write('Dawn', 'Dusk'));
      const before = box.snapshot();
      const { notes } = apply(box, ONE);
      assert.equal(box.read(file), write('Dawn', nameOf(ONE)));
      assert.ok(notes.includes('Light mode keeps Dawn.'), notes.join('\n'));
      const { theme, active, problem } = status(box);
      assert.deepEqual([theme, active, problem], ['one', true, undefined]);
      revert(box);
      assert.deepEqual(box.snapshot(), before);
    });

    test('a single theme is replaced as before, with nothing said about light mode', (t) => {
      const box = setUp(t, single('Dusk'));
      const { notes } = apply(box, ONE);
      assert.equal(box.read(file), single(nameOf(ONE)));
      assert.doesNotMatch(notes.join('\n'), /Light mode/);
      revert(box);
      assert.equal(box.read(file), single('Dusk'));
    });

    test('a switch keeps the light half, also after other settings were edited', (t) => {
      const box = setUp(t, write('Dawn', 'Dusk'));
      apply(box, ONE);
      box.write(file, edit(box.read(file)));
      apply(box, TWO);
      assert.equal(box.read(file), edit(write('Dawn', nameOf(TWO))));
      revert(box);
      assert.equal(box.read(file), edit(write('Dawn', 'Dusk')));
    });

    test('a light half picked after apply survives a switch and a revert', (t) => {
      const box = setUp(t, write('Dawn', 'Dusk'));
      apply(box, ONE);
      box.write(file, write('Noon', nameOf(ONE)));
      apply(box, TWO);
      assert.equal(box.read(file), write('Noon', nameOf(TWO)));
      const { notes } = revert(box);
      assert.equal(box.read(file), write('Noon', 'Dusk'));
      assert.doesNotMatch(notes.join('\n'), /Kept the theme|still names/);
    });

    test('a dark half picked after apply is kept by revert', (t) => {
      const box = setUp(t, write('Dawn', 'Dusk'));
      apply(box, ONE);
      box.write(file, write('Dawn', 'Night'));
      assert.equal(status(box).active, false);
      const { notes } = revert(box);
      assert.equal(box.read(file), write('Dawn', 'Night'));
      assert.match(notes.join('\n'), /Kept the theme set in/);
    });

    test('an installed theme picked for dark mode goes back to the dark theme from before', (t) => {
      const box = setUp(t, write('Dawn', 'Dusk'));
      installThemes(box.context, { palettes: [ONE], apps: [id] });
      const name = id === 'windows-terminal' ? 'One' : 'one';
      box.write(file, write('Noon', name));
      revert(box);
      assert.equal(box.read(file), write('Noon', 'Dusk'));
    });

    test('a pair that an older huebox replaced whole comes back with the next apply', (t) => {
      const box = setUp(t, single('Dusk'));
      apply(box, ONE);
      // What 0.7.0 left behind: one theme in the config, and the edit that brings the pair back in the record.
      const state = JSON.parse(box.read('.huebox/state.json'));
      const [setting] = state.apps[id].settings;
      const pair = write('Dawn', 'Dusk');
      setting.edits = findEdits(pair, single(nameOf(ONE)));
      setting.previous = { ghostty: 'dark: Dusk , light:Dawn', pi: 'Dawn/Dusk' }[id] ?? { dark: 'Dusk', light: 'Dawn' };
      box.write('.huebox/state.json', JSON.stringify(state));
      apply(box, TWO);
      assert.equal(box.read(file), write('Dawn', nameOf(TWO)));
      revert(box);
      assert.equal(box.read(file), pair);
    });
  });
}

test('each Windows Terminal keeps its own light scheme', (t) => {
  const { file, write, single } = APPS['windows-terminal'];
  const box = sandbox(t);
  box.context.platform = 'win32';
  box.write(file, write('Dawn', 'Dusk'));
  box.write(WT_PREVIEW, single('Vintage'));
  const before = box.snapshot();
  const [{ notes }] = applyTheme(box.context, { palette: ONE, apps: ['windows-terminal'] });
  assert.equal(box.read(file), write('Dawn', 'One'));
  assert.equal(box.read(WT_PREVIEW), single('One'));
  assert.ok(notes.includes('Light mode keeps Dawn.'));
  revertTheme(box.context, { apps: ['windows-terminal'] });
  assert.deepEqual(box.snapshot(), before);
});

test('starting over after an app saved a pair keeps the save, and still knows the dark theme from before', (t) => {
  const { file, write, edit } = APPS['windows-terminal'];
  const box = sandbox(t);
  box.context.platform = 'win32';
  for (const settings of [file, WT_PREVIEW]) box.write(settings, write('Dawn', 'Dusk'));
  const rename = fs.renameSync;
  let saved = false;
  const mock = t.mock.method(fs, 'renameSync', (from, to) => {
    rename(from, to);
    if (saved || to !== box.at(file)) return;
    saved = true;
    for (const settings of [file, WT_PREVIEW]) box.write(settings, edit(box.read(settings)));
  });
  const [result] = applyTheme(box.context, { palette: ONE, apps: ['windows-terminal'] });
  mock.mock.restore();
  assert.deepEqual([saved, result.state], [true, 'done'], result.error);
  for (const settings of [file, WT_PREVIEW]) assert.equal(box.read(settings), edit(write('Dawn', 'One')));
  revertTheme(box.context, { apps: ['windows-terminal'] });
  for (const settings of [file, WT_PREVIEW]) assert.equal(box.read(settings), edit(write('Dawn', 'Dusk')));
});

test('half a pair is not a pair, so it is replaced whole and comes back', (t) => {
  for (const [id, text, themed] of [
    ['ghostty', 'theme = dark:Dusk\n', 'theme = huebox\n'],
    ['ghostty', 'theme = light:Dawn,\n', 'theme = huebox\n'],
    ['pi', '{ "theme": "Dawn/" }\n', '{ "theme": "huebox" }\n'],
    ['windows-terminal', terminalSettings('{ "light": "Dawn" }'), terminalSettings('"One"')],
  ]) {
    const { platform, file } = APPS[id];
    const box = sandbox(t);
    box.context.platform = platform;
    box.write(file, text);
    applyTheme(box.context, { palette: ONE, apps: [id] });
    assert.equal(box.read(file), themed);
    revertTheme(box.context, { apps: [id] });
    assert.equal(box.read(file), text);
  }
});
