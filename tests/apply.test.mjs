import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { APP_NAMES } from '../lib/apps.mjs';
import { getJson } from '../lib/json-edit.mjs';
import { applyTheme, getStatus, installThemes, revertTheme } from '../lib/themes.mjs';
import { cli, cliEnv, CONFIGS, palette, sandbox, writeConfigs } from './helpers.mjs';

const FILE_APPS = ['claude', 'opencode', 'codex', 'antigravity-cli', 'pi'];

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
  assert.match(box.read('.gemini/antigravity-cli/settings.json'), /"colorScheme": "huebox",\n {2}"editor": "vim"/);
  assert.equal(box.read('.claude/settings.json'), CONFIGS['.claude/settings.json'].replace('dark', 'custom:huebox'));
  const claude = JSON.parse(box.read('.claude/themes/huebox.json'));
  assert.deepEqual([claude.name, claude.overrides.claude], ['huebox (Fixture)', '#D97757']);
  assert.equal(JSON.parse(box.read('.config/opencode/themes/fixture.json')).dark.hue.gray[900], '#191919');
  assert.match(box.read('.codex/themes/fixture.tmTheme'), /<string>Fixture<\/string>/);
  assert.equal(JSON.parse(box.read('.gemini/antigravity-cli/themes/huebox.json')).name, 'huebox');
  assert.equal(box.read('.pi/agent/settings.json'), CONFIGS['.pi/agent/settings.json'].replace('system', 'huebox'));
  const pi = JSON.parse(box.read('.pi/agent/themes/huebox.json'));
  assert.deepEqual([pi.name, pi.colors.syntaxKeyword], ['huebox', '#CC7BF4']);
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
  assert.deepEqual(JSON.parse(box.read('.claude/settings.json')), { theme: 'custom:huebox' });
  assert.equal(box.read('.codex/config.toml'), '[tui]\ntheme = "fixture"\n');
  assert.deepEqual(JSON.parse(box.read('.gemini/antigravity-cli/settings.json')), { colorScheme: 'huebox' });
  assert.deepEqual(JSON.parse(box.read('.pi/agent/settings.json')), { theme: 'huebox' });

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

test('another theme still says to restart Codex CLI, which reads its theme only at startup', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const apps = ['claude', 'codex'];
  applyTheme(box.context, { palette: palette('first', 'First'), apps });

  const [claude, codex] = applyTheme(box.context, { palette: palette('second', 'Second'), apps });

  assert.deepEqual(codex.notes, ['Restart Codex CLI to see it.']);
  assert.equal(claude.notes[0], 'Open sessions change by themselves.');
});

test('Pi says to reload once, then follows the one live theme file', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const first = applyTheme(box.context, { palette: palette('first', 'First'), apps: ['pi'] });
  assert.match(first[0].notes.join('\n'), /\/reload/);

  const other = palette('second', 'Second');
  other.colors.accent = '#33AAFF';
  const second = applyTheme(box.context, { palette: other, apps: ['pi'] });
  assert.deepEqual(second[0].notes, ['Open sessions change by themselves.']);
  assert.equal(JSON.parse(box.read('.pi/agent/themes/huebox.json')).name, 'huebox');
  assert.match(box.read('.pi/agent/settings.json'), /"theme": "huebox"/);
});

test('Pi says to reload when its setting was switched in the app before apply', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: palette('first', 'First'), apps: ['pi'] });
  box.write('.pi/agent/settings.json', box.read('.pi/agent/settings.json').replace('"huebox"', '"light/dark"'));
  const other = palette('second', 'Second');
  other.colors.accent = '#33AAFF';

  const [result] = applyTheme(box.context, { palette: other, apps: ['pi'] });

  assert.match(result.notes[0], /\/reload/);
  assert.match(box.read('.pi/agent/settings.json'), /"theme": "light\/huebox"/);
});

test('applying the same theme twice changes nothing the second time', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: palette(), apps: FILE_APPS });
  const results = applyTheme(box.context, { palette: palette(), apps: FILE_APPS });
  assert.deepEqual(results.map(({ changes }) => changes), FILE_APPS.map(() => []));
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

  assert.deepEqual(results.map(({ state }) => state), ['done', 'done', 'failed', 'done', 'done']);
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

  const [pi] = installThemes(box.context, { palettes: [palette('dark', 'Dark')], apps: ['pi'] });
  assert.equal(pi.state, 'failed');
  assert.match(pi.error, /already has a built-in theme called "dark"/);
});

test('config folders set through the environment are respected', (t) => {
  const box = sandbox(t);
  box.context.env.CODEX_HOME = box.at('custom-codex');
  box.context.env.XDG_CONFIG_HOME = box.at('xdg');
  box.context.env.CLAUDE_CONFIG_DIR = box.at('claude-work');
  box.context.env.PI_CODING_AGENT_DIR = box.at('pi-work');
  applyTheme(box.context, { palette: palette(), apps: ['codex', 'opencode', 'claude', 'pi'] });
  assert.match(box.read('claude-work/settings.json'), /custom:huebox/);
  assert.equal(box.exists('.claude'), false);
  assert.ok(box.exists('custom-codex/themes/fixture.tmTheme'));
  assert.ok(box.exists('xdg/opencode/cli.json'));
  assert.match(box.read('pi-work/settings.json'), /"theme": "huebox"/);
  assert.ok(box.exists('pi-work/themes/huebox.json'));
  assert.equal(box.exists('.pi'), false);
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
  assert.equal(after['.claude/themes/huebox.json'], undefined);
  assert.equal(after['.codex/config.toml'], themed['.codex/config.toml']);
  assert.equal(after['.config/opencode/cli.json'], themed['.config/opencode/cli.json']);
});

test('every app name works alone and combined, for apply and revert', (t) => {
  const apps = {
    claude: ['claude'],
    opencode: ['opencode'],
    codex: ['codex'],
    antigravity: ['antigravity-cli'],
    pi: ['pi'],
    vscode: ['vscode'],
    'windows-terminal': ['windows-terminal'],
    iterm2: ['iterm2'],
    ghostty: ['ghostty'],
    powershell: ['powershell'],
    chatgpt: ['chatgpt'],
  };
  assert.deepEqual(APP_NAMES, Object.keys(apps));
  const only = { 'windows-terminal': ['win32'], iterm2: ['darwin'], ghostty: ['darwin', 'linux'] };
  for (const platform of ['win32', 'darwin', 'linux']) {
    const names = Object.keys(apps).filter((name) => !only[name] || only[name].includes(platform));
    for (const chosen of [...names.map((name) => [name]), ['opencode', 'claude'], names]) {
      // A PowerShell that says where its profile is.
      const profile = () => path.join(box.context.home, 'profile.ps1');
      const run = (command) => {
        const answer = JSON.stringify({ profile: profile(), policy: 'RemoteSigned' });
        return { status: 0, stdout: command.includes('pwsh') ? Buffer.from(answer).toString('base64') : '' };
      };
      const box = sandbox(t, { run });
      box.context.platform = platform;
      writeConfigs(box);
      box.write(platform === 'win32' ? 'bin/pwsh.exe' : 'bin/pwsh', '');
      box.context.env.PATH = box.at('bin');
      box.write(WT_SETTINGS, wtSettings());
      const editorData = { win32: 'AppData/Roaming', darwin: 'Library/Application Support', linux: '.config' }[platform];
      box.write(`${editorData}/Code/User/settings.json`, '{}\n');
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
    [['aply'], /Unknown command or theme: aply/],
    [['apply', 'zzzzzz'], /Unknown app or theme: zzzzzz.*claude, opencode, codex, antigravity, pi, vscode, windows-terminal, iterm2, ghostty, powershell, chatgpt/s],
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

const WT_BASE = 'AppData/Local';
const WT_SETTINGS = `${WT_BASE}/Packages/Microsoft.WindowsTerminal_8wekyb3d8bbwe/LocalState/settings.json`;
const WT_PREVIEW = `${WT_BASE}/Packages/Microsoft.WindowsTerminalPreview_8wekyb3d8bbwe/LocalState/settings.json`;
const WT_UNPACKAGED = `${WT_BASE}/Microsoft/Windows Terminal/settings.json`;
const wtFragment = (name = 'fixture') => `${WT_BASE}/Microsoft/Windows Terminal/Fragments/huebox/${name}.json`;

function wtSettings({ defaults = '"defaults": {},', schemes = '[]', profile = '' } = {}) {
  return `{
    "$help": "https://aka.ms/terminal-documentation",
    "defaultProfile": "{61c54bbd-c2c6-5271-96e7-009a87ff44bf}",
    // selecting text should not copy it
    "copyOnSelect": false,
    "profiles":
    {
        ${defaults}
        "list":
        [
            {
                "guid": "{61c54bbd-c2c6-5271-96e7-009a87ff44bf}",
                "name": "Windows PowerShell" /* the old one */
            }${profile}
        ]
    },
    "schemes": ${schemes},
    "actions": []
}
`.replaceAll('\n', '\r\n');
}

function windows(t, settings = wtSettings(), file = WT_SETTINGS) {
  const box = sandbox(t);
  box.context.platform = 'win32';
  if (settings !== null) box.write(file, settings);
  return box;
}

const applyTo = (box, id, theme = palette()) => applyTheme(box.context, { palette: theme, apps: [id] })[0];
const revertFrom = (box, id) => revertTheme(box.context, { apps: [id] })[0];
const scheme = (box, file = WT_SETTINGS) => getJson(box.read(file), ['profiles', 'defaults', 'colorScheme']);

const WT_CASES = {
  'empty profile defaults': {},
  'no profile defaults': { defaults: '' },
  'a scheme of its own': { defaults: '"defaults": { "colorScheme": "One Half Dark", "opacity": 90 },' },
  'a light and dark pair': {
    defaults: `"defaults":
        {
            "colorScheme": { "light": "One Half Light", "dark": "One Half Dark" }
        },`,
    light: 'One Half Light',
  },
};

for (const [title, options] of Object.entries(WT_CASES)) {
  test(`Windows Terminal with ${title}: apply, then revert byte for byte`, (t) => {
    const box = windows(t, wtSettings(options));
    const before = box.snapshot();

    const result = applyTo(box, 'windows-terminal');

    assert.equal(result.state, 'done', result.error);
    assert.equal(result.needsChoice, false);
    assert.deepEqual(scheme(box), options.light ? { light: options.light, dark: 'Fixture' } : 'Fixture');
    assert.match(box.read(WT_SETTINGS), /\/\/ selecting text should not copy it/);
    assert.equal(JSON.parse(box.read(wtFragment())).schemes[0].name, 'Fixture');
    assert.deepEqual(result.notes, [
      'Open a new tab to see it. If the colors have not changed, restart Windows Terminal.',
      ...(options.light ? [`Light mode keeps ${options.light}.`] : []),
    ]);
    assert.equal(revertFrom(box, 'windows-terminal').state, 'done');
    assert.deepEqual(box.snapshot(), before);
  });

  test(`Windows Terminal with ${title}: revert after the settings were edited`, (t) => {
    const settings = wtSettings(options);
    const box = windows(t, settings);
    const original = getJson(settings, ['profiles', 'defaults', 'colorScheme']);
    applyTo(box, 'windows-terminal');
    box.write(WT_SETTINGS, box.read(WT_SETTINGS).replace('"copyOnSelect": false', '"copyOnSelect": true'));

    revertFrom(box, 'windows-terminal');

    assert.deepEqual(scheme(box), original);
    assert.match(box.read(WT_SETTINGS), /"copyOnSelect": true/);
    assert.equal(box.exists(wtFragment()), false);
  });
}

test('Windows Terminal switches themes and still goes back to the original', (t) => {
  const box = windows(t, wtSettings(WT_CASES['a light and dark pair']));
  const before = box.snapshot();
  applyTo(box, 'windows-terminal', palette('first', 'First'));
  applyTo(box, 'windows-terminal', palette('second', 'Second'));
  assert.equal(box.exists(wtFragment('first')), false);
  assert.deepEqual(scheme(box), { light: 'One Half Light', dark: 'Second' });
  revertFrom(box, 'windows-terminal');
  assert.deepEqual(box.snapshot(), before);
});

test('Windows Terminal gets the scheme before the settings that name it', (t) => {
  const box = windows(t);
  const rename = fs.renameSync;
  const written = [];
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (!to.includes('.huebox')) written.push(path.basename(to));
    return rename(from, to);
  });

  applyTo(box, 'windows-terminal', palette('first', 'First'));
  assert.deepEqual(written, ['first.json', 'settings.json']);
  written.length = 0;
  applyTo(box, 'windows-terminal', palette('second', 'Second'));
  assert.deepEqual(written, ['second.json', 'settings.json']);
});

test('Windows Terminal profiles with their own scheme are named', (t) => {
  const box = windows(
    t,
    wtSettings({ profile: ',\n            { "name": "Ubuntu", "colorScheme": "Campbell" },\n            { "colorScheme": "Vintage" }' }),
  );
  const { notes } = applyTo(box, 'windows-terminal');
  assert.equal(notes[1], '2 profiles have color schemes of their own and keep them: Ubuntu, unnamed.');
});

test('Windows Terminal settings are found where each kind of install keeps them', (t) => {
  for (const file of [WT_SETTINGS, WT_PREVIEW, WT_UNPACKAGED]) {
    const box = windows(t, wtSettings(), file);
    const [result] = applyTheme(box.context, { palette: palette() });
    assert.deepEqual([result.id, result.state], ['windows-terminal', 'done']);
    assert.equal(scheme(box, file), 'Fixture');
    assert.ok(box.exists(wtFragment()));
  }
});

test('every Windows Terminal that is installed is themed, and each goes back to its own scheme', (t) => {
  const box = windows(t, wtSettings(WT_CASES['a scheme of its own']));
  box.write(WT_PREVIEW, wtSettings());
  box.write(WT_UNPACKAGED, '{}');
  const before = box.snapshot();

  const result = applyTo(box, 'windows-terminal');
  for (const file of [WT_SETTINGS, WT_PREVIEW, WT_UNPACKAGED]) {
    assert.equal(scheme(box, file), 'Fixture');
    assert.ok(result.changes.some((change) => change.path === box.at(file)));
  }
  assert.equal(getStatus(box.context).find(({ id }) => id === 'windows-terminal').active, true);

  // One of them switched away: that is what status has to tell.
  box.write(WT_PREVIEW, box.read(WT_PREVIEW).replace('"Fixture"', '"Vintage"'));
  const { active, current } = getStatus(box.context).find(({ id }) => id === 'windows-terminal');
  assert.deepEqual([active, current], [false, 'Vintage']);
  box.write(WT_PREVIEW, box.read(WT_PREVIEW).replace('"Vintage"', '"Fixture"'));

  revertFrom(box, 'windows-terminal');
  assert.deepEqual(box.snapshot(), before);
});

test('a Windows Terminal added after the first apply joins in with the next', (t) => {
  const box = windows(t);
  applyTo(box, 'windows-terminal');
  box.write(WT_PREVIEW, wtSettings());
  applyTo(box, 'windows-terminal');
  assert.equal(scheme(box, WT_PREVIEW), 'Fixture');
  revertFrom(box, 'windows-terminal');
  assert.equal(box.read(WT_PREVIEW), wtSettings());
  assert.equal(box.read(WT_SETTINGS), wtSettings());
});

test('revert does not leave a light and dark pair on a scheme that is gone', (t) => {
  const box = windows(t, wtSettings(WT_CASES['a scheme of its own']));
  applyTo(box, 'windows-terminal');
  box.write(WT_SETTINGS, box.read(WT_SETTINGS).replace('"Fixture"', '{ "light": "One Half Light", "dark": "Fixture" }'));
  const { notes } = revertFrom(box, 'windows-terminal');
  assert.equal(scheme(box), 'One Half Dark');
  assert.deepEqual(notes, []);
});

test('a light and dark pair naming a huebox theme does not outlive it, also after a switch', (t) => {
  const box = windows(t, wtSettings(WT_CASES['a scheme of its own']));
  applyTo(box, 'windows-terminal');
  box.write(WT_SETTINGS, box.read(WT_SETTINGS).replace('"Fixture"', '{ "light": "One Half Light", "dark": "Fixture" }'));
  applyTo(box, 'windows-terminal', palette('second', 'Second'));
  revertFrom(box, 'windows-terminal');
  assert.equal(scheme(box), 'One Half Dark');
});

test('a second Windows Terminal set up from a copy of themed settings goes back too', (t) => {
  const box = windows(t, wtSettings(WT_CASES['a scheme of its own']));
  applyTo(box, 'windows-terminal');
  box.write(WT_PREVIEW, box.read(WT_SETTINGS));
  applyTo(box, 'windows-terminal');
  revertFrom(box, 'windows-terminal');
  assert.deepEqual([scheme(box), scheme(box, WT_PREVIEW)], ['One Half Dark', 'One Half Dark']);
});

test('status looks past a Windows Terminal that was uninstalled', (t) => {
  const box = windows(t);
  box.write(WT_PREVIEW, wtSettings());
  applyTo(box, 'windows-terminal');
  fs.rmSync(box.at(WT_PREVIEW));
  const { theme, active } = getStatus(box.context).find(({ id }) => id === 'windows-terminal');
  assert.deepEqual([theme, active], ['fixture', true]);
});

test('Windows Terminal is made to look again when only the colors of its scheme changed', (t) => {
  const box = windows(t);
  applyTo(box, 'windows-terminal');
  const old = new Date(Date.now() - 60_000);
  const settings = box.read(WT_SETTINGS);
  fs.utimesSync(box.at(WT_SETTINGS), old, old);
  const edited = palette();
  edited.colors.accent = '#33CC99';

  applyTo(box, 'windows-terminal', edited);
  assert.ok(fs.statSync(box.at(WT_SETTINGS)).mtimeMs > old.getTime() + 30_000);
  assert.equal(box.read(WT_SETTINGS), settings);

  fs.utimesSync(box.at(WT_SETTINGS), old, old);
  applyTo(box, 'windows-terminal', edited);
  assert.ok(fs.statSync(box.at(WT_SETTINGS)).mtimeMs < old.getTime() + 30_000, 'nothing changed, so nothing to look at');
});

test('Claude Code and Antigravity CLI keep one theme file, so open windows follow a switch', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const apps = ['claude', 'antigravity-cli'];
  const first = applyTheme(box.context, { palette: palette('first', 'First'), apps });
  for (const { notes } of first) assert.match(notes.join(), /Restart .* once/);
  const settings = apps.map((id) => box.read(`${{ claude: '.claude', 'antigravity-cli': '.gemini/antigravity-cli' }[id]}/settings.json`));

  const other = palette('second', 'Second');
  other.colors.accent = '#33CC99';
  const second = applyTheme(box.context, { palette: other, apps });

  for (const { id, notes, changes } of second) {
    // Claude Code has a second file to rewrite: the colors in its desktop mod.
    const updates = id === 'claude' ? ['update', 'update'] : ['update'];
    assert.deepEqual(changes.map(({ action }) => action), updates);
    assert.match(notes.join(), /^Open (sessions|windows) change by themselves/);
  }
  assert.equal(JSON.parse(box.read('.claude/themes/huebox.json')).name, 'huebox (Second)');
  assert.deepEqual(settings, [box.read('.claude/settings.json'), box.read('.gemini/antigravity-cli/settings.json')]);
  assert.equal(getStatus(box.context)[0].theme, 'second');
});

test('an Antigravity plugin the user removed does not get in the way of revert', (t) => {
  const box = sandbox(t, {
    run: (command, [, action, name]) =>
      action === 'install'
        ? { status: 0, stdout: '', stderr: '' }
        : { status: 1, stdout: '', stderr: `Error: error uninstalling plugin: plugin "${name}" is not installed` },
  });
  applyTo(box, 'antigravity-app');
  assert.equal(revertFrom(box, 'antigravity-app').state, 'done');
  assert.equal(box.exists('.huebox/state.json'), false);
});

test('LOCALAPPDATA moves where Windows Terminal is looked for', (t) => {
  const box = windows(t, null);
  box.context.env.LOCALAPPDATA = box.at('local');
  box.write('local/Microsoft/Windows Terminal/settings.json', '{}');
  assert.equal(applyTo(box, 'windows-terminal').state, 'done');
  assert.ok(box.exists('local/Microsoft/Windows Terminal/Fragments/huebox/fixture.json'));
});

test('Windows Terminal is left alone when it cannot be themed safely', (t) => {
  const refused = [
    [wtSettings({ schemes: '[{ "name": "fixture", "background": "#000000" }]' }), palette(), /already has a color scheme called "Fixture".*Rename/],
    [wtSettings(), palette('one-half', 'One Half Dark'), /built-in theme called "One Half Dark"/],
    ['{ "profiles": [ { "name": "cmd" } ] }', palette(), /settings\.json.*"profiles" is not an object/],
    ['{ "profiles": ', palette(), /Could not edit .*settings\.json/],
  ];
  for (const [settings, theme, message] of refused) {
    const box = windows(t, settings);
    const before = box.snapshot();
    const result = applyTo(box, 'windows-terminal', theme);
    assert.equal(result.state, 'failed');
    assert.match(result.error, message);
    assert.deepEqual(box.snapshot(), before);
    assert.equal(box.exists('.huebox'), false);
  }
});

test('Windows Terminal explains where it cannot be themed', (t) => {
  const missing = windows(t, null);
  assert.match(applyTo(missing, 'windows-terminal').error, /Open Windows Terminal once.*run this again/);
  assert.deepEqual(applyTheme(missing.context, { palette: palette() }), []);

  for (const platform of ['darwin', 'linux']) {
    const box = windows(t);
    box.context.platform = platform;
    assert.equal(applyTo(box, 'windows-terminal').error, 'Windows Terminal is only for Windows.');
    assert.deepEqual(applyTheme(box.context, { palette: palette() }), []);
    assert.deepEqual(box.snapshot(), { [WT_SETTINGS]: wtSettings() });
  }
});

test('a light and dark pair picked after apply is reported in words', (t) => {
  const box = windows(t);
  applyTo(box, 'windows-terminal');
  const pair = '{ "light": "One Half Light", "dark": "Campbell" }';
  box.write(WT_SETTINGS, box.read(WT_SETTINGS).replace('"Fixture"', pair));

  const { stdout } = cli(box, 'status');
  assert.match(stdout, /Windows Terminal\s+fixture is installed, but the app is set to light: One Half Light, dark: Campbell/);
  const { notes } = revertFrom(box, 'windows-terminal');
  assert.match(notes.join('\n'), /\(light: One Half Light, dark: Campbell\), because it was changed since/);
});

const ITERM = 'Library/Application Support/iTerm2';
const ITERM_PROFILE = `${ITERM}/DynamicProfiles/huebox.json`;

function mac(t) {
  const box = sandbox(t);
  box.context.platform = 'darwin';
  box.write(`${ITERM}/marker`, '');
  return box;
}

test('iTerm2 gets one profile file, updated by the next theme and removed by revert', (t) => {
  const box = mac(t);
  const before = box.snapshot();

  const [result] = applyTheme(box.context, { palette: palette('first', 'First') });
  assert.deepEqual([result.id, result.state, result.needsChoice], ['iterm2', 'done', true]);
  assert.deepEqual(result.notes, [
    'In iTerm2, open Settings > Profiles, select First, then Other Actions > Set as Default. You only need to do this once; later huebox themes update the same profile.',
  ]);

  const second = applyTo(box, 'iterm2', palette('second', 'Second'));
  assert.deepEqual(second.changes, [{ action: 'update', path: box.at(ITERM_PROFILE) }]);
  assert.equal(JSON.parse(box.read(ITERM_PROFILE)).Profiles[0].Name, 'Second');

  revertFrom(box, 'iterm2');
  assert.deepEqual(box.snapshot(), before);
});

test('revert restores an iTerm2 profile file that was there before', (t) => {
  const box = mac(t);
  box.write(ITERM_PROFILE, 'mine');
  applyTo(box, 'iterm2');
  revertFrom(box, 'iterm2');
  assert.equal(box.read(ITERM_PROFILE), 'mine');
});

test('iTerm2 is only offered on macOS', (t) => {
  for (const platform of ['win32', 'linux']) {
    const box = mac(t);
    box.context.platform = platform;
    assert.equal(applyTo(box, 'iterm2').error, 'iTerm2 is only for macOS.');
    assert.deepEqual(applyTheme(box.context, { palette: palette() }), []);
  }
});

test('a command run by the tests only sees Windows Terminal inside the sandbox', (t) => {
  const box = sandbox(t);
  const env = cliEnv(box);
  const names = Object.keys(env).filter((name) => name.toUpperCase() === 'LOCALAPPDATA');
  assert.deepEqual(names, ['LOCALAPPDATA']);
  assert.equal(env.LOCALAPPDATA, path.join(box.context.home, 'AppData', 'Local'));
  // Only Windows looks for it from the command line.
  if (process.platform !== 'win32') return;

  box.write(WT_SETTINGS, wtSettings());
  const result = cli(box, 'apply', 'windows-terminal', '--dry-run');
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.includes(`create ${box.at(wtFragment('clawd'))}`), result.stdout);
  assert.ok(result.stdout.includes(`update ${box.at(WT_SETTINGS)}`), result.stdout);
});
