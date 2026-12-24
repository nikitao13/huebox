// What happens when huebox is stopped half-way, run twice at once, or finds a record from an older version.
import assert from 'node:assert/strict';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { pathToFileURL } from 'node:url';

import { applyTheme, getStatus, installThemes, revertTheme } from '../lib/themes.mjs';
import { CONFIGS, palette, ROOT, sandbox, writeConfigs } from './helpers.mjs';

const FIRST = palette('first', 'First');
// Another accent, so that the two also differ where colors are written into a file that stays, such as a profile.
const SECOND = { ...palette('second', 'Second'), colors: { ...palette().colors, accent: '#33AAFF' } };
const STATE = '.huebox/state.json';
const hash = (text) => createHash('sha256').update(text).digest('hex');

// Runs one step in its own process, which stops dead before the given file operation.
const CHILD = `
  import fs from 'node:fs';
  import { syncBuiltinESMExports } from 'node:module';
  const { home, step, dieAt } = JSON.parse(process.argv[1]);
  let count = 0;
  for (const name of ['renameSync', 'rmSync', 'writeFileSync']) {
    const real = fs[name];
    fs[name] = (...args) => {
      count += 1;
      if (count === dieAt) process.exit(9);
      return real(...args);
    };
  }
  syncBuiltinESMExports();
  const { applyTheme, revertTheme, installThemes } = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'lib/themes.mjs')).href)});
  // A PowerShell that says where its profile is.
  const profile = JSON.stringify({ profile: home + '/profile.ps1', policy: 'RemoteSigned' });
  const run = (command) => ({ status: 0, stdout: command.includes('pwsh') ? Buffer.from(profile).toString('base64') : '' });
  const context = { home, env: { PATH: home + '/bin' }, platform: process.platform, run };
  const results = step.revert
    ? revertTheme(context, { apps: step.apps })
    : step.install
      ? installThemes(context, { palettes: step.install, apps: step.apps })
      : applyTheme(context, { palette: step.apply, apps: step.apps });
  if (results.some(({ state }) => state === 'failed')) { console.error(JSON.stringify(results)); process.exit(1); }
`;
const childArgs = (box, step, dieAt) => [
  '--input-type=module', '-e', CHILD, JSON.stringify({ home: box.context.home, step, dieAt }),
];

const SCENARIOS = {
  'the first apply': [[], { apply: FIRST }],
  'a switch to another theme': [[{ apply: FIRST }], { apply: SECOND }],
  'an install': [[{ apply: FIRST }], { install: [FIRST, SECOND] }],
  'a revert': [[{ apply: FIRST }], { revert: true }],
};

const runChild = (...args) =>
  new Promise((resolve) => {
    execFile(process.execPath, childArgs(...args), (error, _stdout, stderr) => resolve({ status: error?.code ?? 0, stderr }));
  });

const EDITOR_DATA = { win32: 'AppData/Roaming', darwin: 'Library/Application Support' }[process.platform] ?? '.config';
const CONFIG_FILES = {
  claude: '.claude/settings.json',
  codex: '.codex/config.toml',
  pi: '.pi/agent/settings.json',
  vscode: `${EDITOR_DATA}/Code/User/settings.json`,
  powershell: 'profile.ps1',
};
const PWSH = process.platform === 'win32' ? 'bin/pwsh.exe' : 'bin/pwsh';

// A sandbox with a PowerShell in it, the same as the child process sees.
function shellSandbox(t) {
  const profile = () => JSON.stringify({ profile: `${box.context.home}/profile.ps1`, policy: 'RemoteSigned' });
  const run = (command) => ({ status: 0, stdout: command.includes('pwsh') ? Buffer.from(profile()).toString('base64') : '' });
  const box = sandbox(t, { run });
  box.write(PWSH, '');
  box.context.env.PATH = box.at('bin');
  return box;
}
// VS Code and its list of extensions, which the other tests here have no use for.
function writeEditorConfigs(box) {
  box.write(CONFIG_FILES.vscode, '{\n  // mine\n  "editor.fontFamily": "opus"\n}\n');
  box.write('.vscode/extensions/extensions.json', '[{"identifier":{"id":"other.one"},"version":"1.0.0"}]');
}
const editByHand = (text) => text.replace('"opus"', '"sonnet"').replace('model = "x"', 'model = "y"');

describe('huebox stopped at any point can still be reverted', { concurrency: 6 }, () => {
  const cases = ['claude', 'codex', 'pi', 'vscode', 'powershell'].flatMap((id) =>
    Object.entries(SCENARIOS)
      // VS Code and PowerShell take one theme at a time.
      .filter(([title]) => !['vscode', 'powershell'].includes(id) || title !== 'an install')
      .flatMap(([title, steps]) => [false, true].map((isEdited) => [id, title, steps, isEdited])),
  );
  for (const [id, title, [earlier, step], isEdited] of cases) {
    test(`${id}: ${title}${isEdited ? ', then the config is edited' : ''}`, async (t) => {
      let stops = 0;
      for (let dieAt = 1; dieAt < 60; dieAt += 1) {
        const box = id === 'powershell' ? shellSandbox(t) : sandbox(t);
        writeConfigs(box);
        if (id === 'vscode') writeEditorConfigs(box);
        if (id === 'powershell') box.write(CONFIG_FILES.powershell, 'Set-Alias "opus" ls\n');
        const before = box.snapshot();
        const apps = [id];
        for (const { apply } of earlier) applyTheme(box.context, { palette: apply, apps });

        const { status, stderr } = await runChild(box, { ...step, apps }, dieAt);
        if (status === 0) break;
        assert.equal(status, 9, stderr);
        stops += 1;
        // Even now, nothing else in the config may have been copied.
        for (const name of fs.existsSync(box.at('.huebox')) ? fs.readdirSync(box.at('.huebox')) : []) {
          assert.doesNotMatch(box.read(`.huebox/${name}`), /opus|notifications = true|fontFamily|other\.one/, `${name}, operation ${dieAt}`);
        }

        if (isEdited) {
          const config = CONFIG_FILES[id];
          assert.notEqual(editByHand(before[config]), before[config]);
          box.write(config, editByHand(box.read(config)));
          before[config] = editByHand(before[config]);
        }
        revertTheme(box.context, { apps });
        assert.deepEqual(box.snapshot(), before, `stopped before operation ${dieAt}`);
        assert.deepEqual(fs.existsSync(box.at('.huebox')) ? fs.readdirSync(box.at('.huebox')) : [], []);
      }
      assert.ok(stops > 4 && stops < 58, `stopped ${stops} times`);
    });
  }
});

test('a switch stopped anywhere never copies lines below the PowerShell block', async (t) => {
  const SECRET = /not-for-the-record/;
  let stops = 0;
  for (let dieAt = 1; dieAt < 60; dieAt += 1) {
    const box = shellSandbox(t);
    box.write(CONFIG_FILES.powershell, 'mine\n');
    const apps = ['powershell'];
    applyTheme(box.context, { palette: FIRST, apps });
    box.write(CONFIG_FILES.powershell, `${box.read(CONFIG_FILES.powershell)}$key = "not-for-the-record"\n`);

    const { status, stderr } = await runChild(box, { apply: SECOND, apps }, dieAt);
    for (const name of fs.readdirSync(box.at('.huebox'))) {
      assert.doesNotMatch(box.read(`.huebox/${name}`), SECRET, `${name}, operation ${dieAt}`);
    }
    if (status === 0) break;
    assert.equal(status, 9, stderr);
    stops += 1;
  }
  assert.ok(stops > 4 && stops < 58, `stopped ${stops} times`);
});

test('after a stopped switch, status shows the theme that is really in use once huebox runs again', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: FIRST, apps: ['codex'] });
  // Far enough in for the new theme file to be there, but not the setting.
  for (let dieAt = 1; !box.exists('.codex/themes/second.tmTheme'); dieAt += 1) {
    spawnSync(process.execPath, childArgs(box, { apply: SECOND, apps: ['codex'] }, dieAt));
  }
  applyTheme(box.context, { palette: SECOND, apps: ['codex'] });
  const { theme, active } = getStatus(box.context).find((entry) => entry.id === 'codex');
  assert.deepEqual([theme, active], ['second', true]);
  assert.equal(box.exists('.codex/themes/first.tmTheme'), false);
});

test('a config edited after huebox was stopped at the very end can still be reverted', (t) => {
  let box;
  // Far enough in for the setting to be changed, but not for the record to say so.
  for (let dieAt = 1; !box || !/first/.test(box.read('.codex/config.toml')); dieAt += 1) {
    box = sandbox(t);
    writeConfigs(box);
    spawnSync(process.execPath, childArgs(box, { apply: FIRST, apps: ['codex'] }, dieAt));
  }
  assert.ok(JSON.parse(box.read(STATE)).pending);
  box.write('.codex/config.toml', `${box.read('.codex/config.toml')}\n# mine\n`);

  applyTheme(box.context, { palette: FIRST, apps: ['claude'] });
  assert.equal(box.exists('.codex/themes/first.tmTheme'), true, 'the config still names it');
  revertTheme(box.context);
  assert.equal(box.read('.codex/config.toml'), `${CONFIGS['.codex/config.toml']}\n# mine\n`);
  assert.equal(box.exists('.codex/themes/first.tmTheme'), false);
});

test('several huebox runs at once all keep their record', async (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const before = box.snapshot();
  const apps = ['claude', 'opencode', 'codex', 'antigravity-cli', 'pi'];
  for (let round = 0; round < 3; round += 1) {
    const codes = await Promise.all(
      apps.map((id) => new Promise((resolve) => {
        spawn(process.execPath, childArgs(box, { apply: FIRST, apps: [id] }), { stdio: 'inherit' }).on('close', resolve);
      })),
    );
    assert.deepEqual(codes, apps.map(() => 0));
    assert.deepEqual(Object.keys(JSON.parse(box.read(STATE)).apps).sort(), [...apps].sort());
    revertTheme(box.context);
    assert.deepEqual(box.snapshot(), before);
  }
});

test('a lock left by a huebox that is gone is ignored, one in use is respected', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const gone = spawnSync(process.execPath, ['-e', '']).pid;
  box.write('.huebox/lock', String(gone));
  assert.equal(applyTheme(box.context, { palette: FIRST, apps: ['codex'] })[0].state, 'done');
  assert.equal(box.exists('.huebox/lock'), false);

  box.write('.huebox/lock', String(process.ppid));
  box.context.lockWaitMs = 100;
  assert.throws(() => applyTheme(box.context, { palette: SECOND, apps: ['codex'] }), /Another huebox is still running/);
  assert.match(box.read('.codex/config.toml'), /"first"/);
  // Looking does not have to wait.
  assert.equal(applyTheme(box.context, { palette: SECOND, apps: ['codex'], dryRun: true })[0].state, 'done');
});

test('the record never holds a copy of a config file', (t) => {
  const box = sandbox(t);
  box.write('.claude/settings.json', '{\n  "env": { "ANTHROPIC_AUTH_TOKEN": "secret-123" },\n  "theme": "dark"\n}\n');
  applyTheme(box.context, { palette: FIRST, apps: ['claude'] });
  installThemes(box.context, { palettes: [FIRST, SECOND], apps: ['claude'] });
  assert.doesNotMatch(box.read(STATE), /secret-123/);
});

// As huebox 0.3 wrote it, with whole config files inside.
function writeOldRecord(box, { installed } = {}) {
  const config = CONFIGS['.claude/settings.json'];
  const themed = config.replace('dark', 'custom:first');
  box.write('.claude/settings.json', themed);
  box.write('.claude/themes/first.json', '{ "first": 1 }');
  const setting = { path: box.at('.claude/settings.json'), format: 'json', keys: ['theme'] };
  const claude = {
    theme: 'first',
    files: [
      { path: box.at('.claude/themes/first.json'), before: null, afterHash: hash('{ "first": 1 }') },
      { path: box.at('.claude/settings.json'), before: config, afterHash: hash(themed) },
    ],
    setting: { ...setting, value: 'custom:first', previous: 'dark', dropEmptyParent: false },
  };
  if (installed) {
    box.write('.claude/themes/second.json', '{ "second": 1 }');
    claude.installed = {
      second: { path: box.at('.claude/themes/second.json'), value: 'custom:second', before: null, afterHash: hash('{ "second": 1 }') },
    };
    claude.original = { ...setting, previous: 'dark', dropEmptyParent: false };
  }
  box.write(STATE, JSON.stringify({ version: installed ? 2 : 1, apps: { claude } }));
}

for (const installed of [false, true]) {
  test(`a record from huebox 0.3 ${installed ? 'with installed themes ' : ''}still reverts, also after another apply`, (t) => {
    for (const again of [false, true]) {
      const box = sandbox(t);
      box.write('.claude/settings.json', CONFIGS['.claude/settings.json']);
      const before = box.snapshot();
      writeOldRecord(box, { installed });
      if (again) {
        applyTheme(box.context, { palette: SECOND, apps: ['claude'] });
        assert.doesNotMatch(box.read(STATE), /"model/, 'the old copy of the config is gone');
      } else {
        assert.equal(getStatus(box.context).find(({ id }) => id === 'claude').active, true);
      }
      revertTheme(box.context);
      assert.deepEqual(box.snapshot(), before);
    }
  });
}

test('an older huebox refuses the record instead of misreading it', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: FIRST, apps: ['codex'] });
  // 0.3 accepts only 1 and 2.
  assert.equal(JSON.parse(box.read(STATE)).version, 3);
});

test('HUEBOX_HOME has to be a full path', (t) => {
  const box = sandbox(t, { env: { HUEBOX_HOME: 'relative/folder' } });
  assert.throws(() => applyTheme(box.context, { palette: FIRST, apps: ['codex'] }), /HUEBOX_HOME.*full path/);
});

test('a link to a config file that does not exist yet stays a link', (t) => {
  const box = sandbox(t);
  fs.mkdirSync(box.at('.codex'));
  fs.mkdirSync(box.at('dotfiles'));
  try {
    fs.symlinkSync(box.at('dotfiles/config.toml'), box.at('.codex/config.toml'), 'file');
  } catch (error) {
    if (error.code === 'EPERM') return t.skip('creating file links needs extra rights on Windows');
    throw error;
  }
  applyTheme(box.context, { palette: FIRST, apps: ['codex'] });
  assert.ok(fs.lstatSync(box.at('.codex/config.toml')).isSymbolicLink());
  assert.match(box.read('dotfiles/config.toml'), /theme = "first"/);
  revertTheme(box.context);
  assert.ok(fs.lstatSync(box.at('.codex/config.toml')).isSymbolicLink());
  assert.equal(box.exists('dotfiles/config.toml'), false);
});

test('a file that cannot be replaced is explained in plain words', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const before = box.snapshot();
  const rename = fs.renameSync;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to.endsWith('config.toml')) throw Object.assign(new Error('EPERM: rename'), { code: 'EPERM' });
    return rename(from, to);
  });
  const [{ error }] = applyTheme(box.context, { palette: FIRST, apps: ['codex'] });
  assert.match(error, /Could not change .*config\.toml.*read-only or open in another program/);
  assert.deepEqual(box.snapshot(), before);
});

test('text around the setting is not copied, wherever it is', (t) => {
  for (const config of [
    '{ "model": "x" // token secret-123\n}\n',
    '{ "theme": "dark", // token secret-123\n}\n',
    '// secret-123\n{}\n',
  ]) {
    const box = sandbox(t);
    box.write('.claude/settings.json', config);
    const apps = ['claude'];
    for (const theme of [FIRST, SECOND]) {
      applyTheme(box.context, { palette: theme, apps });
      assert.doesNotMatch(box.read(STATE), /secret-123/, config);
    }
    revertTheme(box.context, { apps });
    assert.equal(box.read('.claude/settings.json'), config);
  }
});

test('an old lock does not block for ever when its number now belongs to another program', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  box.write('.huebox/lock', String(process.ppid));
  const old = new Date(Date.now() - 60 * 60_000);
  fs.utimesSync(box.at('.huebox/lock'), old, old);
  assert.equal(applyTheme({ ...box.context, lockWaitMs: 50 }, { palette: FIRST, apps: ['codex'] })[0].state, 'done');

  box.write('.huebox/lock', String(process.ppid));
  assert.throws(() => revertTheme({ ...box.context, lockWaitMs: 50 }), (error) => error.message.includes(box.at('.huebox/lock')));
});

test('a damaged note about a stopped run is reported, not tripped over', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  box.write(STATE, '{ "version": 3, "apps": {}, "pending": {} }');
  assert.throws(() => revertTheme(box.context), /is damaged or from a newer huebox/);
});
