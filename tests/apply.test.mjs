import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { APP_NAMES } from '../lib/apps.mjs';
import { applyTheme, getStatus, revertTheme } from '../lib/themes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE_APPS = ['claude', 'opencode', 'codex', 'antigravity-cli'];

function palette(name = 'fixture', displayName = 'Fixture') {
  return { ...JSON.parse(fs.readFileSync(path.join(ROOT, 'palette.json'), 'utf8')), name, displayName };
}

// A throwaway home folder, with no real app or config in reach.
function sandbox(t, { env = {}, run } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'huebox-home-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const calls = [];
  const context = {
    home,
    env: { PATH: '', ...env },
    platform: process.platform,
    run: (command, args, options) => {
      calls.push([command, ...args]);
      return run ? run(command, args, options) : { status: 0, stdout: '', stderr: '' };
    },
  };
  const at = (relativePath) => path.join(home, relativePath);
  return {
    context,
    calls,
    at,
    exists: (relativePath) => fs.existsSync(at(relativePath)),
    read: (relativePath) => fs.readFileSync(at(relativePath), 'utf8'),
    write: (relativePath, content) => {
      fs.mkdirSync(path.dirname(at(relativePath)), { recursive: true });
      fs.writeFileSync(at(relativePath), content);
    },
    // Everything in the home folder apart from huebox's own records.
    snapshot: () =>
      Object.fromEntries(
        fs
          .readdirSync(home, { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile())
          .map((entry) => path.join(entry.parentPath ?? entry.path, entry.name))
          .filter((file) => !file.startsWith(path.join(home, '.huebox')))
          .sort()
          .map((file) => [path.relative(home, file).replaceAll('\\', '/'), fs.readFileSync(file, 'utf8')]),
      ),
  };
}

const CONFIGS = {
  '.claude/settings.json': '{\n  "theme": "dark",\n  "model": "opus"\n}\n',
  '.config/opencode/cli.json': '{\n  // mine\n  "theme": { "name": "nord", "mode": "dark" }\n}\n',
  '.codex/config.toml': 'model = "x" # mine\n\n[tui]\nnotifications = true\n',
  '.gemini/antigravity-cli/settings.json': '{\n  "colorScheme": "tokyo night",\n  "editor": "vim"\n}\n',
};

function writeConfigs(box) {
  for (const [file, content] of Object.entries(CONFIGS)) box.write(file, content);
}

test('apply installs the theme and switches each app to it', (t) => {
  const box = sandbox(t);
  writeConfigs(box);

  const results = applyTheme(box.context, { palette: palette(), apps: FILE_APPS });

  assert.deepEqual(results.map(({ id, state }) => [id, state]), FILE_APPS.map((id) => [id, 'done']));
  assert.equal(box.read('.config/opencode/cli.json'), CONFIGS['.config/opencode/cli.json'].replace('nord', 'fixture'));
  assert.equal(
    box.read('.codex/config.toml'),
    'model = "x" # mine\n\n[tui]\ntheme = "fixture"\nnotifications = true\n',
  );
  assert.match(box.read('.gemini/antigravity-cli/settings.json'), /"colorScheme": "fixture",\n {2}"editor": "vim"/);
  assert.equal(box.read('.claude/settings.json'), CONFIGS['.claude/settings.json'].replace('dark', 'custom:fixture'));
  assert.equal(JSON.parse(box.read('.claude/themes/fixture.json')).overrides.claude, '#D97757');
  assert.equal(JSON.parse(box.read('.config/opencode/themes/fixture.json')).dark.hue.gray[900], '#191919');
  assert.match(box.read('.codex/themes/fixture.tmTheme'), /<string>Fixture<\/string>/);
  assert.equal(JSON.parse(box.read('.gemini/antigravity-cli/themes/fixture.json')).name, 'fixture');
});

test('revert puts every file back exactly as it was', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  box.write('.codex/themes/fixture.tmTheme', 'a file that was already here');
  const before = box.snapshot();

  applyTheme(box.context, { palette: palette(), apps: FILE_APPS });
  assert.notDeepEqual(box.snapshot(), before);
  const results = revertTheme(box.context, { apps: FILE_APPS });

  assert.ok(results.every(({ state }) => state === 'done'));
  assert.deepEqual(box.snapshot(), before);
  assert.deepEqual(getStatus(box.context).filter(({ theme }) => theme), []);
});

test('config files that did not exist are created, then removed again', (t) => {
  const box = sandbox(t);
  applyTheme(box.context, { palette: palette(), apps: FILE_APPS });

  assert.deepEqual(JSON.parse(box.read('.config/opencode/cli.json')), {
    $schema: 'https://opencode.ai/v2/cli.json',
    theme: { name: 'fixture' },
  });
  assert.deepEqual(JSON.parse(box.read('.claude/settings.json')), { theme: 'custom:fixture' });
  assert.equal(box.read('.codex/config.toml'), '[tui]\ntheme = "fixture"\n');
  assert.deepEqual(JSON.parse(box.read('.gemini/antigravity-cli/settings.json')), { colorScheme: 'fixture' });

  revertTheme(box.context, { apps: FILE_APPS });
  assert.deepEqual(box.snapshot(), {});
});

test('revert keeps other settings changed since', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: palette(), apps: FILE_APPS });
  box.write('.codex/config.toml', box.read('.codex/config.toml').replace('"x"', '"y"'));
  box.write('.config/opencode/cli.json', box.read('.config/opencode/cli.json').replace('"dark"', '"system"'));

  revertTheme(box.context, { apps: FILE_APPS });

  assert.equal(box.read('.codex/config.toml'), CONFIGS['.codex/config.toml'].replace('"x"', '"y"'));
  assert.equal(
    box.read('.config/opencode/cli.json'),
    CONFIGS['.config/opencode/cli.json'].replace('"dark"', '"system"'),
  );
});

test('revert leaves a theme the user picked since, and theme files they edited', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: palette(), apps: ['codex'] });
  const chosen = box.read('.codex/config.toml').replace('"fixture"', '"zenburn"');
  box.write('.codex/config.toml', chosen);
  box.write('.codex/themes/fixture.tmTheme', 'edited by hand');

  const [result] = revertTheme(box.context, { apps: ['codex'] });

  assert.equal(box.read('.codex/config.toml'), chosen);
  assert.equal(box.read('.codex/themes/fixture.tmTheme'), 'edited by hand');
  assert.equal(result.notes.filter((note) => /^Kept/.test(note)).length, 2);
});

test('applying a second theme replaces the first, and revert still goes back to the original', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const before = box.snapshot();

  applyTheme(box.context, { palette: palette('first', 'First'), apps: FILE_APPS });
  applyTheme(box.context, { palette: palette('second', 'Second'), apps: FILE_APPS });

  assert.equal(box.exists('.codex/themes/first.tmTheme'), false);
  assert.match(box.read('.codex/config.toml'), /theme = "second"/);
  revertTheme(box.context, { apps: FILE_APPS });
  assert.deepEqual(box.snapshot(), before);
});

test('applying the same theme twice changes nothing the second time', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: palette(), apps: FILE_APPS });
  const results = applyTheme(box.context, { palette: palette(), apps: FILE_APPS });
  assert.deepEqual(results.map(({ changes }) => changes), [[], [], [], []]);
});

test('a dry run reports the changes without making them', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const before = box.snapshot();

  const [result] = applyTheme(box.context, { palette: palette(), apps: ['codex'], dryRun: true });

  assert.deepEqual(result.changes, [
    { action: 'create', path: box.at('.codex/themes/fixture.tmTheme') },
    { action: 'update', path: box.at('.codex/config.toml') },
  ]);
  assert.deepEqual(box.snapshot(), before);
  assert.equal(box.exists('.huebox'), false);
});

test('a config that cannot be edited safely is left alone, without stopping other apps', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  box.write('.codex/config.toml', 'tui = { notifications = true }\n');

  const results = applyTheme(box.context, { palette: palette(), apps: FILE_APPS });

  assert.deepEqual(results.map(({ state }) => state), ['done', 'done', 'failed', 'done']);
  assert.match(results[2].error, /config\.toml.*inline/);
  assert.equal(box.read('.codex/config.toml'), 'tui = { notifications = true }\n');
  assert.equal(box.exists('.codex/themes/fixture.tmTheme'), false);
});

test('a write that fails half-way puts the app back as it was', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const before = box.snapshot();
  const rename = fs.renameSync;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to.endsWith('config.toml')) throw new Error('file is locked');
    return rename(from, to);
  });

  const [result] = applyTheme(box.context, { palette: palette(), apps: ['codex'] });

  assert.equal(result.state, 'failed');
  assert.match(result.error, /file is locked/);
  assert.deepEqual(box.snapshot(), before);
  assert.equal(getStatus(box.context).find(({ id }) => id === 'codex').theme, undefined);
});

test('a linked config file stays a link', (t) => {
  const box = sandbox(t);
  box.write('dotfiles/config.toml', CONFIGS['.codex/config.toml']);
  fs.mkdirSync(box.at('.codex'));
  try {
    fs.symlinkSync(box.at('dotfiles/config.toml'), box.at('.codex/config.toml'));
  } catch (error) {
    if (error.code === 'EPERM') return t.skip('creating file links needs extra rights on Windows');
    throw error;
  }

  applyTheme(box.context, { palette: palette(), apps: ['codex'] });
  assert.ok(fs.lstatSync(box.at('.codex/config.toml')).isSymbolicLink());
  assert.match(box.read('dotfiles/config.toml'), /theme = "fixture"/);
  revertTheme(box.context, { apps: ['codex'] });
  assert.equal(box.read('dotfiles/config.toml'), CONFIGS['.codex/config.toml']);
});

test('OpenCode settings waiting to be carried over from v1 are not blocked', (t) => {
  const box = sandbox(t);
  box.write('.config/opencode/tui.json', '{ "theme": "nord" }');

  const [result] = applyTheme(box.context, { palette: palette(), apps: ['opencode'] });

  assert.equal(result.state, 'done');
  assert.equal(result.needsChoice, true);
  assert.equal(box.exists('.config/opencode/cli.json'), false);
  assert.ok(box.exists('.config/opencode/themes/fixture.json'));
  assert.match(result.notes.join('\n'), /\/themes/);
});

test('names an app reserves for its own themes are refused', (t) => {
  const box = sandbox(t);
  const [codex] = applyTheme(box.context, { palette: palette('nord', 'Nord'), apps: ['codex'] });
  assert.equal(codex.state, 'failed');
  assert.match(codex.error, /already has a built-in theme called "nord"/);
});

test('config folders set through the environment are respected', (t) => {
  const box = sandbox(t);
  box.context.env.CODEX_HOME = box.at('custom-codex');
  box.context.env.XDG_CONFIG_HOME = box.at('xdg');
  box.context.env.CLAUDE_CONFIG_DIR = box.at('claude-work');
  applyTheme(box.context, { palette: palette(), apps: ['codex', 'opencode', 'claude'] });
  assert.match(box.read('claude-work/settings.json'), /custom:fixture/);
  assert.equal(box.exists('.claude'), false);
  assert.ok(box.exists('custom-codex/themes/fixture.tmTheme'));
  assert.ok(box.exists('xdg/opencode/cli.json'));
});

test('without named apps, only the ones found on this computer are themed', (t) => {
  const box = sandbox(t);
  box.write('.codex/config.toml', '');
  const results = applyTheme(box.context, { palette: palette() });
  assert.deepEqual(results.map(({ id }) => id), ['codex']);
});

test('one app can be applied and reverted on its own', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const before = box.snapshot();
  applyTheme(box.context, { palette: palette(), apps: FILE_APPS });
  const themed = box.snapshot();

  revertTheme(box.context, { apps: ['claude'] });

  const after = box.snapshot();
  assert.equal(after['.claude/settings.json'], before['.claude/settings.json']);
  assert.equal(after['.claude/themes/fixture.json'], undefined);
  assert.equal(after['.codex/config.toml'], themed['.codex/config.toml']);
  assert.equal(after['.config/opencode/cli.json'], themed['.config/opencode/cli.json']);
});

test('every app name works alone and combined, for apply and revert', (t) => {
  const apps = { claude: ['claude'], opencode: ['opencode'], codex: ['codex'], antigravity: ['antigravity-cli'], chatgpt: ['chatgpt'] };
  assert.deepEqual(APP_NAMES, Object.keys(apps));
  const names = Object.keys(apps);
  for (const chosen of [...names.map((name) => [name]), ['opencode', 'claude'], names]) {
    const box = sandbox(t);
    writeConfigs(box);
    const before = box.snapshot();
    const expected = names.filter((name) => chosen.includes(name)).flatMap((name) => apps[name]);

    const applied = applyTheme(box.context, { palette: palette(), apps: chosen });
    assert.deepEqual(applied.map(({ id, state }) => [id, state]), expected.map((id) => [id, 'done']));
    assert.deepEqual(
      getStatus(box.context).filter(({ theme }) => theme).map(({ id }) => id),
      expected.filter((id) => id !== 'chatgpt'),
    );

    const reverted = revertTheme(box.context, { apps: chosen });
    assert.deepEqual(reverted.map(({ id, state }) => [id, state]), expected.map((id) => [id, 'done']));
    assert.deepEqual(box.snapshot(), before);
  }
});

test('"antigravity" themes whichever of the CLI and the app are there, and reverts both', (t) => {
  const box = sandbox(t);
  const apply = () => applyTheme(box.context, { palette: palette(), apps: ['antigravity'] }).map(({ id }) => id);

  box.write('.gemini/antigravity-cli/settings.json', '{}');
  assert.deepEqual(apply(), ['antigravity-cli']);
  box.write('.gemini/antigravity/marker', '');
  assert.deepEqual(apply(), ['antigravity-cli', 'antigravity-app']);

  assert.deepEqual(
    revertTheme(box.context, { apps: ['antigravity'] }).map(({ id, state }) => [id, state]),
    [['antigravity-cli', 'done'], ['antigravity-app', 'done']],
  );
  assert.equal(box.read('.gemini/antigravity-cli/settings.json'), '{}');
});

test('"antigravity" reverts just the part that was themed', (t) => {
  const box = sandbox(t);
  box.write('.gemini/antigravity-cli/settings.json', '{}');
  applyTheme(box.context, { palette: palette(), apps: ['antigravity'] });
  assert.deepEqual(revertTheme(box.context, { apps: ['antigravity'] }).map(({ id }) => id), ['antigravity-cli']);
});

test('Antigravity App gets the plugin through its own command', (t) => {
  let installed;
  const box = sandbox(t, {
    run: (command, args) => {
      if (args[1] === 'install') {
        installed = fs.readdirSync(args[2], { recursive: true }).map((file) => String(file).replaceAll('\\', '/'));
      }
      return { status: 0, stdout: '', stderr: '' };
    },
  });

  const [result] = applyTheme(box.context, { palette: palette(), apps: ['antigravity-app'] });
  assert.equal(result.state, 'done');
  assert.equal(result.needsChoice, true);
  for (const file of ['plugin.json', 'assets/huebox.svg', 'themes/fixture-dark.json']) assert.ok(installed.includes(file));
  assert.match(result.notes.join('\n'), /Appearance/);

  revertTheme(box.context, { apps: ['antigravity-app'] });
  assert.deepEqual(box.calls.at(-1), ['agy', 'plugin', 'uninstall', 'fixture-theme']);
});

test('Antigravity App reports a missing or failing command', (t) => {
  const missing = sandbox(t, { run: () => ({ error: { code: 'ENOENT' } }) });
  const [first] = applyTheme(missing.context, { palette: palette(), apps: ['antigravity-app'] });
  assert.match(first.error, /agy.*was not found/);

  const failing = sandbox(t, { run: () => ({ status: 1, stdout: '', stderr: 'Error: disk full\n' }) });
  const [second] = applyTheme(failing.context, { palette: palette(), apps: ['antigravity-app'] });
  assert.match(second.error, /disk full/);
  assert.equal(getStatus(failing.context).find(({ id }) => id === 'antigravity-app').theme, undefined);
});

test('ChatGPT gets the import text on the clipboard', (t) => {
  let copied;
  const box = sandbox(t, {
    run: (command, args, options) => {
      copied = options.input;
      return { status: 0 };
    },
  });
  const [result] = applyTheme(box.context, { palette: palette(), apps: ['chatgpt'] });
  assert.match(copied, /^codex-theme-v1:\{/);
  assert.match(result.notes.join('\n'), /Import theme/);
});

test('ChatGPT import text is shown when there is no clipboard', (t) => {
  const box = sandbox(t, { run: () => ({ error: { code: 'ENOENT' } }) });
  const [result] = applyTheme(box.context, { palette: palette(), apps: ['chatgpt'] });
  assert.match(result.notes.join('\n'), /codex-theme-v1:\{/);
});

test('a left-out display name is filled in for the apps', (t) => {
  const box = sandbox(t);
  const unnamed = palette('midnight-owl');
  delete unnamed.displayName;
  const [result] = applyTheme(box.context, { palette: unnamed, apps: ['antigravity-app'] });
  assert.equal(result.state, 'done');
  assert.match(result.notes.join('\n'), /choose Midnight Owl and/);
});

test('status tells an applied theme from one the user has switched away from', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: palette(), apps: ['codex', 'opencode'] });
  box.write('.codex/config.toml', '[tui]\ntheme = "zenburn"\n');

  const byId = Object.fromEntries(getStatus(box.context).map((entry) => [entry.id, entry]));
  assert.equal(byId.opencode.active, true);
  assert.equal(byId.codex.active, false);
  assert.equal(byId.codex.current, 'zenburn');
  assert.equal(byId['antigravity-cli'].theme, undefined);
});

test('a damaged record stops huebox instead of losing the way back', (t) => {
  const box = sandbox(t);
  box.write('.huebox/state.json', '{ oops');
  assert.throws(() => applyTheme(box.context, { palette: palette(), apps: ['codex'] }), /state\.json/);
  assert.equal(box.exists('.codex'), false);
});

function cli(box, ...args) {
  const env = { ...process.env, HOME: box.context.home, USERPROFILE: box.context.home, PATH: '' };
  for (const name of ['CODEX_HOME', 'XDG_CONFIG_HOME', 'XDG_STATE_HOME', 'HUEBOX_HOME', 'CLAUDE_CONFIG_DIR']) delete env[name];
  return spawnSync(process.execPath, [path.join(ROOT, 'bin/huebox.mjs'), ...args], { env, encoding: 'utf8' });
}

test('the huebox command applies, reports and reverts', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const before = box.snapshot();

  const applied = cli(box, 'apply');
  assert.equal(applied.status, 0, applied.stderr);
  assert.match(applied.stdout, /Codex CLI/);
  assert.match(cli(box, 'status').stdout, /Codex CLI\s+using clawd/);
  assert.equal(cli(box, 'revert').status, 0);
  assert.deepEqual(box.snapshot(), before);
});

test('the huebox command does not claim a theme is in use when the user still has to choose it', (t) => {
  const box = sandbox(t);
  box.write('.config/opencode/tui.json', '{}');
  assert.match(cli(box, 'apply', 'opencode').stdout, /OpenCode: added clawd, one step left/);
});

test('status does not call an app unthemed when its theme was set up by hand', (t) => {
  const box = sandbox(t);
  box.write('.codex/config.toml', '[tui]\ntheme = "clawd"\n');
  assert.match(cli(box, 'status').stdout, /Codex CLI\s+not set up by huebox/);
});

test('the huebox command applies a palette file', (t) => {
  const box = sandbox(t);
  box.write('mine.json', JSON.stringify(palette('mine', 'Mine')));
  assert.equal(cli(box, 'apply', 'codex', '--palette', box.at('mine.json')).status, 0);
  assert.match(box.read('.codex/config.toml'), /theme = "mine"/);
});

test('the huebox command explains mistakes and exits with an error', (t) => {
  const box = sandbox(t);
  for (const [args, message] of [
    [['aply'], /Unknown command: aply/],
    [['apply', 'codx'], /Unknown app: codx.*claude, opencode, codex, antigravity, chatgpt/s],
    [['apply', '--nope'], /Unknown option: --nope/],
    [['apply', '--palette'], /--palette needs a file/],
    [['apply', '--palette', 'missing.json'], /missing\.json/],
    [['apply'], /No supported apps were found/],
  ]) {
    const result = cli(box, ...args);
    assert.equal(result.status, 1, args.join(' '));
    assert.match(result.stderr, message);
  }
  assert.equal(cli(box, '--help').status, 0);
  assert.deepEqual(box.snapshot(), {});
});
