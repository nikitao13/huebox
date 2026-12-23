// The mod that colors the Claude desktop app: written by apply, taken back by revert.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { applyTheme, installThemes, revertTheme } from '../lib/themes.mjs';
import { generateThemeFiles } from '../scripts/build-theme.mjs';
import { palette, sandbox, writeConfigs } from './helpers.mjs';

const MOD = '.claude/skills/huebox-theme';
const HOOKS = `${MOD}/hooks/hooks.json`;
const REGISTER = `${MOD}/hooks/register.js`;
const PLUGIN = `${MOD}/.claude-plugin/plugin.json`;
const FILES = [HOOKS, REGISTER, PLUGIN];

const themed = (box, name = 'fixture', options) =>
  applyTheme(box.context, { palette: palette(name), apps: ['claude'], ...options })[0];
const revert = (box) => revertTheme(box.context, { apps: ['claude'] })[0];

const inMod = (box, { changes }) =>
  changes.filter(({ path }) => path.startsWith(box.at(MOD))).map(({ action, path }) => [action, path]);
const added = ({ notes }) => notes.filter((note) => note.startsWith('Added a mod'));

function assertThemed(box) {
  assert.equal(JSON.parse(box.read('.claude/settings.json')).theme, 'custom:huebox');
  assert.ok(box.exists('.claude/themes/huebox.json'));
}

test('apply adds the mod and revert leaves no trace', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const before = box.snapshot();

  const result = themed(box);

  assert.equal(result.state, 'done');
  for (const file of FILES) assert.ok(box.exists(file), file);
  // The plugin file is what makes Claude Code load the folder, so it goes in last.
  assert.deepEqual(
    inMod(box, result),
    FILES.map((file) => ['create', box.at(file)]),
  );
  assert.deepEqual(result.notes.slice(-2), [
    'Added a mod that colors the Code tab of the Claude desktop app:',
    `${box.at(MOD)}. Open a new session there to see it.`,
  ]);

  revert(box);

  assert.deepEqual(box.snapshot(), before);
  assert.equal(box.exists(MOD), false);
});

test('another theme updates the mod in place', (t) => {
  const box = sandbox(t);
  themed(box);

  const result = themed(box, 'second');

  assert.deepEqual(inMod(box, result), [['update', box.at(REGISTER)]]);
  assert.deepEqual(added(result), []);
  assert.match(box.read(REGISTER), /huebox-second/);
  revert(box);
  assert.equal(box.exists(MOD), false);
});

test('a folder huebox did not make is left alone', (t) => {
  const box = sandbox(t);
  box.write(`${MOD}/SKILL.md`, 'mine');

  const result = themed(box);

  assert.equal(result.state, 'done');
  assertThemed(box);
  assert.equal(box.read(`${MOD}/SKILL.md`), 'mine');
  assert.equal(box.exists(PLUGIN), false);
  assert.ok(
    result.notes.includes(
      `Left the Claude desktop app as it is: ${box.at(MOD)} already holds files huebox did not add. ` +
        'Delete that folder to let huebox add its mod there.',
    ),
  );
  revert(box);
  assert.equal(box.read(`${MOD}/SKILL.md`), 'mine');
});

test('the terminal theme survives a mod that cannot be written', (t) => {
  const box = sandbox(t);
  box.write('.claude/skills', 'a file where the folder should be');
  const before = box.snapshot();

  const result = themed(box);

  assert.equal(result.state, 'done');
  assertThemed(box);
  assert.ok(result.notes.some((note) => note.startsWith('Left the Claude desktop app as it is:')));
  revert(box);
  assert.deepEqual(box.snapshot(), before);
});

test('empty folders left behind are used', (t) => {
  const box = sandbox(t);
  fs.mkdirSync(box.at(`${MOD}/hooks`), { recursive: true });
  themed(box);
  for (const file of FILES) assert.ok(box.exists(file), file);
});

test('a dry run lists the mod and writes nothing', (t) => {
  const box = sandbox(t);

  const result = themed(box, 'fixture', { dryRun: true });

  assert.deepEqual(
    inMod(box, result),
    FILES.map((file) => ['create', box.at(file)]),
  );
  assert.deepEqual(added(result), []);
  assert.equal(box.exists(MOD), false);
});

test('installing themes adds no mod', (t) => {
  const box = sandbox(t);
  installThemes(box.context, { palettes: [palette()], apps: ['claude'] });
  assert.equal(box.exists(MOD), false);
});

test('a theme applied before the mod existed gains it on the next apply', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const before = box.snapshot();
  themed(box);
  // As huebox 0.4.1 left things: a record with no mod, and no mod.
  const state = JSON.parse(box.read('.huebox/state.json'));
  delete state.apps.claude.mod;
  box.write('.huebox/state.json', JSON.stringify(state));
  fs.rmSync(box.at(MOD), { recursive: true });

  const result = themed(box);

  for (const file of FILES) assert.ok(box.exists(file), file);
  assert.equal(added(result).length, 1);
  revert(box);
  assert.deepEqual(box.snapshot(), before);
});

test('an edited mod file is kept', (t) => {
  const box = sandbox(t);
  themed(box);
  box.write(REGISTER, `${box.read(REGISTER)}// mine\n`);

  const result = revert(box);

  assert.match(box.read(REGISTER), /\/\/ mine/);
  assert.ok(result.notes.some((note) => note.startsWith('Kept ') && note.includes('register.js')));
  assert.equal(box.exists(PLUGIN), false);
});

test('a link in the mod' + "'s place is left alone, even one to an empty folder", (t) => {
  const box = sandbox(t);
  fs.mkdirSync(box.at('elsewhere'), { recursive: true });
  fs.mkdirSync(box.at('.claude/skills'), { recursive: true });
  // A junction needs no special rights on Windows, and is an ordinary link elsewhere.
  fs.symlinkSync(box.at('elsewhere'), box.at(MOD), 'junction');

  const result = themed(box);

  assertThemed(box);
  assert.deepEqual(fs.readdirSync(box.at('elsewhere')), []);
  assert.ok(result.notes.some((note) => note.includes('holds files huebox did not add')));
});

test("someone's folder in another Claude folder is left alone, though huebox has a mod on record", (t) => {
  const box = sandbox(t);
  themed(box);
  const other = box.at('other-claude');
  box.write('other-claude/skills/huebox-theme/SKILL.md', 'mine');
  box.context.env.CLAUDE_CONFIG_DIR = other;

  const result = themed(box);

  assert.equal(fs.existsSync(path.join(other, 'skills', 'huebox-theme', 'hooks')), false);
  assert.ok(result.notes.some((note) => note.includes('holds files huebox did not add')));
});

// The files as docs/install-by-hand.md has someone download them.
function installByHand(box, name) {
  const files = generateThemeFiles(palette(name));
  box.write(HOOKS, files['claude/desktop/hooks.json']);
  box.write(REGISTER, files[`claude/desktop/${name}.js`].replaceAll('\n', '\r\n'));
  box.write(PLUGIN, files['claude/desktop/plugin.json']);
}

function forgetMod(box) {
  const state = JSON.parse(box.read('.huebox/state.json'));
  delete state.apps.claude.mod;
  box.write('.huebox/state.json', JSON.stringify(state));
}

test('a mod installed by hand is taken over, and revert removes it', (t) => {
  const box = sandbox(t);
  installByHand(box, 'byhand');

  const result = themed(box);

  assert.match(box.read(REGISTER), /huebox-fixture/);
  assert.ok(!result.notes.some((note) => note.startsWith('Left the Claude desktop app')));
  revert(box);
  assert.equal(box.exists(MOD), false);
});

test('a mod installed by hand with something of theirs beside it is left alone', (t) => {
  const box = sandbox(t);
  installByHand(box, 'byhand');
  box.write(`${MOD}/SKILL.md`, 'mine');

  themed(box);

  assert.match(box.read(REGISTER), /huebox-byhand/);
});

test('revert removes a mod the record has forgotten', (t) => {
  // What an older huebox does to the record when it applies a theme over a newer one.
  const box = sandbox(t);
  themed(box);
  forgetMod(box);

  revert(box);

  assert.equal(box.exists(MOD), false);
});

test('a file the system leaves in the folder does not keep the mod out', (t) => {
  const box = sandbox(t);
  themed(box);
  box.write(`${MOD}/.DS_Store`, 'finder');
  revert(box);

  themed(box);

  for (const file of FILES) assert.ok(box.exists(file), file);
});

test('revert says that open desktop chats keep the colors', (t) => {
  const box = sandbox(t);
  themed(box);
  const note = 'Desktop app chats that are already open keep these colors. New ones have the app\'s own; if not, open Settings from the Code tab, search "code appearance" and select Remove colors.';

  assert.ok(revertTheme(box.context, { apps: ['claude'], dryRun: true })[0].notes.includes(note));
  assert.ok(revert(box).notes.includes(note));

  box.write(`${MOD}/SKILL.md`, 'mine');
  themed(box);
  assert.ok(!revert(box).notes.includes(note));
});
