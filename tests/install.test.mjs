import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { applyTheme, getStatus, installThemes, revertTheme } from '../lib/themes.mjs';
import { cli, CONFIGS, palette, ROOT, sandbox, writeConfigs } from './helpers.mjs';

const FILE_APPS = ['claude', 'opencode', 'codex', 'antigravity-cli', 'pi'];
const BUILT_IN = fs.readdirSync(path.join(ROOT, 'themes')).map((file) => path.basename(file, '.json'));
const FIRST = palette('first', 'First');
const SECOND = palette('second', 'Second');
const OPENCODE = '.config/opencode/cli.json';

const WT = 'AppData/Local/Packages/Microsoft.WindowsTerminal_8wekyb3d8bbwe/LocalState/settings.json';
const fragment = (name) => `AppData/Local/Microsoft/Windows Terminal/Fragments/huebox/${name}.json`;

function setup(t, options) {
  const box = sandbox(t, options);
  writeConfigs(box);
  return box;
}

const install = (box, apps, palettes = [FIRST, SECOND], options = {}) =>
  installThemes(box.context, { palettes, apps, ...options });
const apply = (box, apps, theme) => applyTheme(box.context, { palette: theme, apps });
const revert = (box, apps) => revertTheme(box.context, { apps });
const statusOf = (box, id) => getStatus(box.context).find((entry) => entry.id === id);
// What an app does when the user picks a theme in its own menu.
const pick = (box, file, from, to) => {
  const text = box.read(file);
  assert.ok(text.includes(from), `${file} should have ${from}`);
  box.write(file, text.replace(from, to));
};
const opencodeThemes = (box) =>
  ['first', 'second', 'third'].filter((name) => box.exists(`.config/opencode/themes/${name}.json`));

test('install adds every theme without changing the one in use, and revert removes them', (t) => {
  const box = setup(t);
  const before = box.snapshot();

  const results = install(box, FILE_APPS);

  assert.deepEqual(results.map(({ state, themes }) => [state, themes]), FILE_APPS.map(() => ['done', ['first', 'second']]));
  for (const [file, content] of Object.entries(CONFIGS)) assert.equal(box.read(file), content, file);
  for (const name of ['first', 'second']) {
    assert.ok(box.exists(`.claude/themes/${name}.json`));
    assert.ok(box.exists(`.config/opencode/themes/${name}.json`));
    assert.ok(box.exists(`.codex/themes/${name}.tmTheme`));
    assert.ok(box.exists(`.gemini/antigravity-cli/themes/${name}.json`));
    assert.ok(box.exists(`.pi/agent/themes/${name}.json`));
  }
  assert.equal(JSON.parse(box.read('.pi/agent/themes/first.json')).name, 'first');
  assert.match(results[1].notes.join('\n'), /\/themes/);

  revert(box, FILE_APPS);
  assert.deepEqual(box.snapshot(), before);
  assert.equal(box.exists('.huebox/state.json'), false);
});

test('installed themes stay when another one is applied', (t) => {
  const box = setup(t);
  const before = box.snapshot();
  install(box, FILE_APPS);

  apply(box, FILE_APPS, FIRST);
  apply(box, FILE_APPS, palette('third', 'Third'));
  assert.deepEqual(opencodeThemes(box), ['first', 'second', 'third']);
  apply(box, FILE_APPS, SECOND);
  // The third was only ever applied, so it is replaced as usual.
  assert.deepEqual(opencodeThemes(box), ['first', 'second']);

  revert(box, FILE_APPS);
  assert.deepEqual(box.snapshot(), before);
});

test('a theme applied before the install is kept in use, and stays when another is applied', (t) => {
  const box = setup(t);
  const before = box.snapshot();
  apply(box, FILE_APPS, FIRST);
  const applied = box.read(OPENCODE);

  install(box, FILE_APPS);
  assert.equal(box.read(OPENCODE), applied);
  apply(box, FILE_APPS, SECOND);
  assert.deepEqual(opencodeThemes(box), ['first', 'second']);

  revert(box, FILE_APPS);
  assert.deepEqual(box.snapshot(), before);
});

test('installing twice changes nothing, and installing an edited theme updates it', (t) => {
  const box = setup(t);
  const before = box.snapshot();
  install(box, FILE_APPS);
  assert.deepEqual(install(box, FILE_APPS).map(({ changes }) => changes), FILE_APPS.map(() => []));

  apply(box, ['opencode'], FIRST);
  const edited = structuredClone(FIRST);
  edited.colors.accent = '#33CC99';
  const [result] = install(box, ['opencode'], [edited]);
  assert.deepEqual(result.changes, [{ action: 'update', path: box.at('.config/opencode/themes/first.json') }]);

  assert.deepEqual(revert(box, FILE_APPS).flatMap(({ notes }) => notes), [
    'Restart Pi or run /reload if it is still showing the old colors.',
  ]);
  assert.deepEqual(box.snapshot(), before);
});

test('revert goes back to the original when an installed theme was picked inside the app', (t) => {
  for (const isApplied of [false, true]) {
    const box = setup(t);
    const before = box.snapshot();
    if (isApplied) apply(box, ['opencode'], FIRST);
    install(box, ['opencode']);
    pick(box, OPENCODE, isApplied ? '"first"' : '"nord"', '"second"');
    // Installing again must not take the picked huebox theme for the user's original one.
    install(box, ['opencode'], [palette('third', 'Third')]);

    const [result] = revert(box, ['opencode']);

    assert.deepEqual(result.notes, []);
    assert.deepEqual(box.snapshot(), before);
  }
});

test('a picked theme that is then replaced with apply still reverts to the original', (t) => {
  const box = setup(t);
  const before = box.snapshot();
  install(box, ['opencode']);
  pick(box, OPENCODE, '"nord"', '"second"');
  apply(box, ['opencode'], FIRST);
  revert(box, ['opencode']);
  assert.deepEqual(box.snapshot(), before);
});

test('revert removes the setting when there was none before', (t) => {
  const box = sandbox(t);
  box.write('.codex/config.toml', 'model = "x"\n');
  install(box, ['codex']);
  box.write('.codex/config.toml', 'model = "x"\n\n[tui]\ntheme = "first"\n');
  revert(box, ['codex']);
  assert.doesNotMatch(box.read('.codex/config.toml'), /theme/);
  assert.match(box.read('.codex/config.toml'), /model = "x"/);
});

test('revert leaves a theme of another kind that the user picked', (t) => {
  const box = setup(t);
  install(box, ['opencode']);
  apply(box, ['opencode'], FIRST);
  pick(box, OPENCODE, '"first"', '"gruvbox"');
  const [result] = revert(box, ['opencode']);
  assert.match(box.read(OPENCODE), /"gruvbox"/);
  assert.match(result.notes.join('\n'), /gruvbox.*changed since/);
  assert.deepEqual(opencodeThemes(box), []);
});

test('a theme file of the same name that was there before comes back, still in use', (t) => {
  const box = setup(t);
  box.write('.config/opencode/themes/first.json', '{ "mine": true }');
  pick(box, OPENCODE, '"nord"', '"first"');
  const before = box.snapshot();

  install(box, ['opencode']);
  assert.notEqual(box.read('.config/opencode/themes/first.json'), '{ "mine": true }');
  revert(box, ['opencode']);
  assert.deepEqual(box.snapshot(), before);
});

test('an installed theme file edited by hand is kept, and said once', (t) => {
  const box = setup(t);
  install(box, ['codex']);
  apply(box, ['codex'], FIRST);
  box.write('.codex/themes/first.tmTheme', 'edited');
  const [result] = revert(box, ['codex']);
  assert.equal(box.read('.codex/themes/first.tmTheme'), 'edited');
  assert.equal(result.notes.filter((note) => /first\.tmTheme/.test(note)).length, 1);
  assert.equal(box.exists('.codex/themes/second.tmTheme'), false);
});

test('a dry run installs nothing', (t) => {
  const box = setup(t);
  const before = box.snapshot();
  const [result] = install(box, ['opencode'], undefined, { dryRun: true });
  assert.deepEqual(result.changes.map(({ action }) => action), ['create', 'create']);
  assert.deepEqual(box.snapshot(), before);
  assert.equal(box.exists('.huebox'), false);
});

test('a name an app reserves stops a named install, but is only skipped among many', (t) => {
  const box = setup(t);
  const themes = [FIRST, palette('dracula', 'Mine')];

  assert.match(install(box, ['codex'], themes)[0].error, /dracula/);
  assert.equal(box.exists('.codex/themes'), false);

  const [result] = install(box, ['codex'], themes, { skipRefused: true });
  assert.deepEqual([result.state, result.themes], ['done', ['first']]);
  assert.match(result.notes.join('\n'), /Skipped dracula/);
});

test('without named apps, install covers the ones found that can hold several themes', (t) => {
  const box = setup(t);
  box.context.platform = 'darwin';
  box.write('Library/Application Support/iTerm2/marker', '');
  assert.deepEqual(install(box).map(({ id }) => id), FILE_APPS);
  for (const id of ['iterm2', 'chatgpt']) {
    const [result] = install(box, [id]);
    assert.equal(result.state, 'failed');
    assert.match(result.error, new RegExp(`one theme at a time.*apply ${id}`));
  }
});

function windows(t, profile = '{ "name": "PowerShell" }') {
  const box = sandbox(t);
  box.context.platform = 'win32';
  box.write(WT, `{\n  "profiles": { "defaults": { "colorScheme": "Campbell" }, "list": [${profile}] },\n  "schemes": []\n}\n`);
  return box;
}

test('Windows Terminal gets a scheme for each theme, and revert undoes a picked one', (t) => {
  const box = windows(t);
  const before = box.snapshot();
  const [result] = install(box, ['windows-terminal']);
  assert.equal(result.state, 'done', result.error);
  assert.ok(box.exists(fragment('first')) && box.exists(fragment('second')));
  assert.match(result.notes.join('\n'), /Color scheme/);

  pick(box, WT, '"Campbell"', '"Second"');
  assert.equal(statusOf(box, 'windows-terminal').theme, 'second');
  revert(box, ['windows-terminal']);
  assert.deepEqual(box.snapshot(), before);
});

test('Windows Terminal profiles left on a removed scheme are named', (t) => {
  const box = windows(t, '{ "name": "PowerShell" }, { "name": "Ubuntu", "colorScheme": "Second" }');
  install(box, ['windows-terminal']);
  const [result] = revert(box, ['windows-terminal']);
  assert.match(result.notes.join('\n'), /Ubuntu/);
  assert.doesNotMatch(result.notes.join('\n'), /PowerShell/);
});

test('two themes an app would show under one name are not both added', (t) => {
  const box = windows(t);
  const twin = palette('other', 'First');
  assert.match(install(box, ['windows-terminal'], [FIRST, twin])[0].error, /"First".*first/);
  const [result] = install(box, ['windows-terminal'], [FIRST, twin], { skipRefused: true });
  assert.deepEqual(result.themes, ['first']);
  assert.match(apply(box, ['windows-terminal'], twin)[0].error, /"First".*first/);
});

// Stands in for agy, keeping the plugins folder it manages.
function withPlugins(t) {
  let plugins;
  let failOn;
  const box = sandbox(t, {
    run: (command, [, action, target]) => {
      const name = action === 'install' ? JSON.parse(fs.readFileSync(path.join(target, 'plugin.json'), 'utf8')).name : target;
      if (name === failOn) return { status: 1, stdout: '', stderr: 'disk full' };
      if (action === 'install') fs.mkdirSync(path.join(plugins, name), { recursive: true });
      else fs.rmdirSync(path.join(plugins, name));
      return { status: 0, stdout: '', stderr: '' };
    },
  });
  plugins = box.at('.gemini/config/plugins');
  fs.mkdirSync(plugins, { recursive: true });
  return { box, list: () => fs.readdirSync(plugins).sort(), failOn: (name) => (failOn = name) };
}

test('Antigravity App gets a plugin for each theme, and keeps ones that were there before', (t) => {
  const { box, list } = withPlugins(t);
  fs.mkdirSync(box.at('.gemini/config/plugins/second-theme'));

  apply(box, ['antigravity-app'], FIRST);
  const [result] = install(box, ['antigravity-app']);
  assert.deepEqual(result.themes, ['first', 'second']);
  assert.match(result.notes.join('\n'), /Preset/);
  apply(box, ['antigravity-app'], palette('third', 'Third'));
  apply(box, ['antigravity-app'], SECOND);
  assert.deepEqual(list(), ['first-theme', 'second-theme']);

  assert.equal(revert(box, ['antigravity-app'])[0].state, 'done');
  assert.deepEqual(list(), ['second-theme']);
  assert.equal(statusOf(box, 'antigravity-app').theme, undefined);
});

test('an Antigravity App install or revert that stops half-way can be finished', (t) => {
  const { box, list, failOn } = withPlugins(t);
  failOn('second-theme');
  assert.match(install(box, ['antigravity-app'])[0].error, /disk full/);
  assert.deepEqual(list(), ['first-theme']);
  failOn(undefined);
  install(box, ['antigravity-app']);

  failOn('second-theme');
  assert.equal(revert(box, ['antigravity-app'])[0].state, 'failed');
  failOn(undefined);
  assert.equal(revert(box, ['antigravity-app'])[0].state, 'done');
  assert.deepEqual(list(), []);
});

test('the name of the live theme cannot be installed next to it', (t) => {
  const box = setup(t);
  const [claude, codex] = install(box, ['claude', 'codex'], [palette('huebox', 'Mine')]);
  assert.match(claude.error, /"huebox" is the name huebox uses.*Rename/);
  assert.equal(codex.state, 'done');
});

test('a theme with the name of the live one is skipped when installing all', (t) => {
  const box = setup(t);
  const palettes = [palette('huebox', 'Mine'), FIRST];
  const [result] = installThemes(box.context, { palettes, apps: ['claude'], skipRefused: true });
  assert.deepEqual([result.state, result.themes], ['done', ['first']]);
  assert.match(result.notes.join(), /Skipped huebox/);
});

test('OpenCode switches to an installed theme without a restart', (t) => {
  const box = setup(t);
  assert.match(apply(box, ['opencode'], FIRST)[0].notes.join(), /^Restart/);
  install(box, ['opencode']);
  assert.match(apply(box, ['opencode'], SECOND)[0].notes.join(), /^Open windows change by themselves/);
});

test('the huebox command installs all themes, yours included, and reports them', (t) => {
  const box = setup(t);
  const before = box.snapshot();
  cli(box, 'new', 'my-own');
  box.write('.huebox/themes/broken.json', '{ oops');

  const result = cli(box, 'install', 'opencode', '--all');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`OpenCode: ${BUILT_IN.length + 1} themes ready`));
  assert.match(result.stderr, /Skipped broken/);
  assert.ok(box.exists('.config/opencode/themes/my-own.json'));

  const count = `${BUILT_IN.length + 1} themes installed`;
  assert.match(cli(box, 'status').stdout, new RegExp(`OpenCode\\s+${count}, but the app is set to nord`));
  pick(box, OPENCODE, '"nord"', '"fathom"');
  assert.match(cli(box, 'status').stdout, new RegExp(`OpenCode\\s+using fathom \\(${count}\\)`));
  assert.match(cli(box, 'install', 'opencode', '--all').stdout, /OpenCode: already has these themes/);

  assert.equal(cli(box, 'revert').status, 0);
  assert.deepEqual(box.snapshot(), before);
  assert.ok(box.exists('.huebox/themes/my-own.json'));
});

test('the huebox command installs just the themes that are named', (t) => {
  const box = setup(t);
  const result = cli(box, 'install', 'codex', '--theme', 'fathom', '--theme', 'ember');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(fs.readdirSync(box.at('.codex/themes')).sort(), ['ember.tmTheme', 'fathom.tmTheme']);
});

test('the huebox command explains install mistakes', (t) => {
  const box = setup(t);
  const before = box.snapshot();
  for (const [args, message] of [
    [['install'], /--all, or their names/],
    [['install', '--all', '--theme', 'ember'], /not both/],
    [['install', 'fathom', '--all'], /not both/],
    [['install', '--theme', 'nope'], /No theme called "nope"/],
    [['install', '--palette', 'x.json'], /--palette does not work with install/],
    [['apply', '--all'], /--all does not work with apply/],
  ]) {
    const result = cli(box, ...args);
    assert.equal(result.status, 1, args.join(' '));
    assert.match(result.stderr, message);
  }
  assert.deepEqual(box.snapshot(), before);
});
