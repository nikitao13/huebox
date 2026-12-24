// Saving an app's settings mid-apply, broken theme files reported by status, and durable state writes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { applyTheme, findCurrent, getStatus, installThemes, revertTheme } from '../lib/themes.mjs';
import { cli, CONFIGS, palette, sandbox, writeConfigs } from './helpers.mjs';

const FIRST = palette('first', 'First');
const SECOND = { ...palette('second', 'Second'), colors: { ...palette().colors, accent: '#33AAFF' } };
const FATHOM = palette('fathom', 'Fathom');

// A file as huebox sees it, so counts match on Windows and elsewhere.
const plain = (file) => path.resolve(String(file)).replaceAll('\\', '/');

function editClaudeSettings(box) {
  const file = '.claude/settings.json';
  const settings = JSON.parse(box.read(file));
  settings.model = 'sonnet';
  settings.permissions = { allow: ['Bash(ls)'] };
  box.write(file, `${JSON.stringify(settings, null, 2)}\n`);
}

test('a setting an app saves while huebox is applying it is kept', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: FIRST, apps: ['claude'] });

  const rename = fs.renameSync;
  let saved = false;
  t.mock.method(fs, 'renameSync', (from, to) => {
    const result = rename(from, to);
    if (!saved && path.basename(String(to)) === 'state.json') {
      saved = true;
      editClaudeSettings(box);
    }
    return result;
  });

  const [result] = applyTheme(box.context, { palette: SECOND, apps: ['claude'] });

  assert.equal(saved, true);
  assert.equal(result.state, 'done', result.error);
  const settings = JSON.parse(box.read('.claude/settings.json'));
  assert.deepEqual(
    [settings.theme, settings.model, settings.permissions],
    ['custom:huebox', 'sonnet', { allow: ['Bash(ls)'] }],
  );
});

test('a setting saved during the app file swaps is kept and the app starts over', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: FIRST, apps: ['claude'] });

  const rename = fs.renameSync;
  let saved = false;
  t.mock.method(fs, 'renameSync', (from, to) => {
    const result = rename(from, to);
    if (!saved && plain(to).endsWith('.claude/themes/huebox.json')) {
      saved = true;
      editClaudeSettings(box);
    }
    return result;
  });

  const [result] = applyTheme(box.context, { palette: SECOND, apps: ['claude'] });

  assert.equal(saved, true);
  assert.equal(result.state, 'done', result.error);
  const settings = JSON.parse(box.read('.claude/settings.json'));
  assert.deepEqual(
    [settings.theme, settings.model, settings.permissions],
    ['custom:huebox', 'sonnet', { allow: ['Bash(ls)'] }],
  );
  assert.equal(JSON.parse(box.read('.claude/themes/huebox.json')).name, 'huebox (Second)');
});

test('status reports a missing theme file and the command that repairs it', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: FATHOM, apps: ['claude'] });
  fs.rmSync(box.at('.claude/themes'), { recursive: true, force: true });

  const status = getStatus(box.context).find(({ id }) => id === 'claude');
  assert.equal(status.problem, 'missing');

  const { stdout } = cli(box, 'status');
  assert.match(stdout, /Claude Code\s+fathom is selected, but its theme file is missing.*huebox apply fathom claude/);
  assert.doesNotMatch(stdout, /Claude Code\s+using fathom/);

  const [result] = applyTheme(box.context, { palette: FATHOM, apps: ['claude'] });
  assert.equal(result.state, 'done', result.error);
  assert.equal(getStatus(box.context).find(({ id }) => id === 'claude').problem, undefined);
});

test('status reports an edited theme file and the command that repairs it', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: FATHOM, apps: ['codex'] });
  const file = '.codex/themes/fathom.tmTheme';
  box.write(file, `${box.read(file)}<!-- mine -->`);

  const status = getStatus(box.context).find(({ id }) => id === 'codex');
  assert.equal(status.problem, 'edited');

  const { stdout } = cli(box, 'status');
  assert.match(stdout, /Codex CLI\s+fathom is selected, but its theme file was edited.*huebox apply fathom codex/);
});

test('a damaged theme is still the one in use, so a bare apply repairs it', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  cli(box, 'fathom', 'codex');
  const file = '.codex/themes/fathom.tmTheme';
  const asWritten = box.read(file);
  box.write(file, `${asWritten}<!-- mine -->`);

  assert.equal(findCurrent(getStatus(box.context)), 'fathom');
  assert.match(cli(box, 'apply', 'codex').stdout, /Codex CLI: now using fathom/);
  assert.equal(box.read(file), asWritten);
});

test('an installed theme that was changed and applied again is not called edited', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const changed = { ...FIRST, colors: { ...FIRST.colors, accent: '#33AAFF' } };
  installThemes(box.context, { palettes: [FIRST], apps: ['codex'] });
  applyTheme(box.context, { palette: changed, apps: ['codex'] });

  const codex = () => getStatus(box.context).find(({ id }) => id === 'codex');
  assert.deepEqual([codex().theme, codex().active, codex().problem], ['first', true, undefined]);

  // An edit after that is still noticed.
  box.write('.codex/themes/first.tmTheme', 'mine');
  assert.equal(codex().problem, 'edited');
});

test('a VS Code build that was uninstalled does not make the theme of the other one missing', (t) => {
  const box = sandbox(t);
  box.context.platform = 'win32';
  const user = (build) => `AppData/Roaming/${build}/User/settings.json`;
  for (const build of ['Code', 'Code - Insiders']) box.write(user(build), '{}\n');
  applyTheme(box.context, { palette: FIRST, apps: ['vscode'] });
  const vscode = () => getStatus(box.context).find(({ id }) => id === 'vscode');

  // Its extensions alone going away leaves a build that is there without its theme.
  fs.rmSync(box.at('.vscode-insiders'), { recursive: true });
  assert.equal(vscode().problem, 'missing');

  fs.rmSync(box.at('AppData/Roaming/Code - Insiders'), { recursive: true });
  assert.deepEqual([vscode().theme, vscode().active, vscode().problem], ['first', true, undefined]);
});

test('the repair for a theme from a palette file is a command that works', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  box.write('shared.json', JSON.stringify(FIRST));
  cli(box, 'apply', 'codex', '--palette', box.at('shared.json'));
  fs.rmSync(box.at('.codex/themes/first.tmTheme'));

  const { stdout } = cli(box, 'status');
  assert.match(stdout, /Codex CLI\s+first is selected, but its theme file is missing.*huebox apply codex --palette <file>/);
});

// Themes two builds of VS Code. The first saves its settings once huebox has swapped them, and the second
// just before its own are, which makes huebox put the first back and start over.
function saveInBoth(box, t, action) {
  const [stable, insiders] = ['Code', 'Code - Insiders'].map((build) => `AppData/Roaming/${build}/User/settings.json`);
  const rename = fs.renameSync;
  let saved = false;
  const mock = t.mock.method(fs, 'renameSync', (from, to) => {
    const result = rename(from, to);
    if (!saved && plain(to) === plain(box.at(stable))) {
      saved = true;
      for (const file of [stable, insiders]) {
        box.write(file, `${JSON.stringify({ ...JSON.parse(box.read(file)), saved: true }, null, 2)}\n`);
      }
    }
    return result;
  });
  const [result] = action();
  mock.mock.restore();
  assert.equal(saved, true);
  assert.equal(result.state, 'done', result.error);
  return { result, settings: () => [stable, insiders].map((file) => JSON.parse(box.read(file))) };
}

function twoBuilds(t) {
  const box = sandbox(t);
  box.context.platform = 'win32';
  for (const build of ['Code', 'Code - Insiders']) {
    box.write(`AppData/Roaming/${build}/User/settings.json`, '{\n  "workbench.colorTheme": "Monokai"\n}\n');
  }
  return box;
}

test('starting over keeps what an app saved in a file that was already swapped', (t) => {
  const box = twoBuilds(t);
  const { settings } = saveInBoth(box, t, () => applyTheme(box.context, { palette: FIRST, apps: ['vscode'] }));
  const themed = { 'workbench.colorTheme': 'huebox', saved: true };
  assert.deepEqual(settings(), [themed, themed]);

  // The theme from before huebox is still the one to go back to.
  revertTheme(box.context, { apps: ['vscode'] });
  const original = { 'workbench.colorTheme': 'Monokai', saved: true };
  assert.deepEqual(settings(), [original, original]);
});

test('starting a revert over keeps what an app saved, and does not blame the user for the theme', (t) => {
  const box = twoBuilds(t);
  applyTheme(box.context, { palette: FIRST, apps: ['vscode'] });
  const { result, settings } = saveInBoth(box, t, () => revertTheme(box.context, { apps: ['vscode'] }));
  const original = { 'workbench.colorTheme': 'Monokai', saved: true };
  assert.deepEqual(settings(), [original, original]);
  assert.deepEqual(result.notes, []);
});

// Seven apps that write files, set up the same way on every platform.
function sevenApps(t) {
  const box = sandbox(t);
  box.context.platform = 'win32';
  writeConfigs(box);
  box.write('AppData/Roaming/Code/User/settings.json', '{}\n');
  box.write('.vscode/extensions/extensions.json', '[{"identifier":{"id":"other.one"},"version":"1.0.0"}]');
  const profile = box.at('profile.ps1');
  box.write('bin/pwsh.exe', '');
  box.context.env.PATH = box.at('bin');
  box.context.run = () => ({
    status: 0,
    stdout: Buffer.from(JSON.stringify({ profile, policy: 'RemoteSigned' })).toString('base64'),
  });
  return box;
}

const SEVEN = ['claude', 'opencode', 'codex', 'antigravity-cli', 'pi', 'vscode', 'powershell'];

test('theming seven apps reads the record once, and an unchanged apply writes none', (t) => {
  const box = sevenApps(t);
  const stateFile = plain(box.at('.huebox/state.json'));
  const read = fs.readFileSync;
  const rename = fs.renameSync;
  let reads = 0;
  let writes = 0;
  fs.readFileSync = function (file, ...rest) {
    if (plain(file) === stateFile) reads += 1;
    return read.call(this, file, ...rest);
  };
  fs.renameSync = function (from, to, ...rest) {
    if (plain(to) === stateFile) writes += 1;
    return rename.call(this, from, to, ...rest);
  };
  try {
    applyTheme(box.context, { palette: FIRST, apps: SEVEN });
    assert.equal(reads, 1);
    assert.ok(writes > 0);
    reads = 0;
    writes = 0;
    applyTheme(box.context, { palette: FIRST, apps: SEVEN });
    assert.equal(reads, 1);
    assert.equal(writes, 0);
  } finally {
    fs.readFileSync = read;
    fs.renameSync = rename;
  }
});

test('every file is flushed to disk before it is swapped in', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: FIRST, apps: ['codex'] });

  const { openSync, fsyncSync, renameSync } = fs;
  const opened = new Map();
  const flushed = new Set();
  const swapped = [];
  t.mock.method(fs, 'openSync', (file, ...rest) => {
    const fd = openSync(file, ...rest);
    opened.set(fd, plain(file));
    return fd;
  });
  t.mock.method(fs, 'fsyncSync', (fd) => {
    fsyncSync(fd);
    flushed.add(opened.get(fd));
  });
  t.mock.method(fs, 'renameSync', (from, to) => {
    swapped.push([plain(to), flushed.delete(plain(from))]);
    return renameSync(from, to);
  });

  const [result] = applyTheme(box.context, { palette: SECOND, apps: ['codex'] });
  assert.equal(result.state, 'done', result.error);
  for (const name of ['.codex/themes/second.tmTheme', '.codex/config.toml', '.huebox/state.json']) {
    assert.ok(swapped.some(([file]) => file === plain(box.at(name))), `${name} was swapped in`);
  }
  assert.deepEqual(swapped.filter(([, isFlushed]) => !isFlushed), []);
});

test('an existing file keeps all of its permissions', { skip: process.platform === 'win32' }, (t) => {
  const box = sandbox(t);
  box.write('.codex/config.toml', CONFIGS['.codex/config.toml']);
  const file = box.at('.codex/config.toml');
  fs.chmodSync(file, 0o666);
  const umask = process.umask(0o077);
  try {
    const [result] = applyTheme(box.context, { palette: FIRST, apps: ['codex'] });
    assert.equal(result.state, 'done', result.error);
    assert.equal(fs.statSync(file).mode & 0o777, 0o666);
  } finally {
    process.umask(umask);
  }
});
