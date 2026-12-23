// PowerShell: the marked block in a profile, the app around it, and the generated colors.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';

import { findOnPath } from '../lib/files.mjs';
import { resolvePalette } from '../lib/palette.mjs';
import { askShell } from '../lib/powershell.mjs';
import { getBlock, removeBlock, setBlock } from '../lib/profile-edit.mjs';
import { applyTheme, getStatus, installThemes, revertTheme } from '../lib/themes.mjs';
import { generateThemeFiles } from '../scripts/build-theme.mjs';
import { palette, sandbox } from './helpers.mjs';

const START = '# >>> huebox >>>';
const END = '# <<< huebox <<<';
const block = (value, eol = '\n') => [START, ...value.split('\n'), END, ''].join(eol);

describe('the block in a profile', () => {
  const set = (text, value = 'new\nlines') => setBlock(text, ['huebox'], value);
  const get = (text) => getBlock(text, ['huebox']);
  const remove = (text) => removeBlock(text, ['huebox']);

  test('goes at the end after an empty line, and comes out again', () => {
    for (const eol of ['\n', '\r\n']) {
      for (const bom of ['', '\uFEFF']) {
        const text = `${bom}a${eol}${eol}b${eol}`;
        const after = set(text);
        assert.equal(after, `${text}${eol}${block('new\nlines', eol)}`);
        assert.equal(get(after), 'new\nlines');
        assert.equal(remove(after), text);
      }
    }
  });

  test('gives a last line without an end one, which stays', () => {
    assert.equal(set('a'), `a\n\n${block('new\nlines')}`);
    assert.equal(set('a\r\nb'), `a\r\nb\r\n\r\n${block('new\nlines', '\r\n')}`);
    assert.equal(remove(set('a\r\nb')), 'a\r\nb\r\n');
  });

  test('is all there is in an empty file', () => {
    for (const text of ['', '\uFEFF']) {
      assert.equal(set(text), `${text}${block('new\nlines')}`);
      assert.equal(remove(set(text)), text);
    }
    assert.equal(get(''), undefined);
    assert.equal(remove('a\n'), 'a\n');
  });

  test('is replaced where it is', () => {
    const text = `before\r\n${block('old', '\r\n')}after\r\n`;
    assert.equal(set(text), `before\r\n${block('new\nlines', '\r\n')}after\r\n`);
    assert.equal(set(`x\n${START}  \nold\n${END}`), `x\n${block('new\nlines').trimEnd()}`);
  });

  test('is read without its last empty lines', () => {
    assert.equal(get(`${START}\r\na\r\n\r\nb\r\n\r\n${END}\r\n`), 'a\n\nb');
  });

  test('has markers that are whole lines', () => {
    const text = `Write-Host "${START}"\n  ${END} and more\n`;
    assert.equal(get(text), undefined);
    assert.equal(remove(text), text);
    assert.equal(set(text), `${text}\n${block('new\nlines')}`);
  });

  test('is not guessed at when it is half there, or there twice', () => {
    const half = `${START}\nmine\n`;
    assert.equal(get(half), undefined);
    for (const edit of [set, remove]) assert.throws(() => edit(half), /without "# <<< huebox <<<"/);
    const twice = block('one') + block('two');
    for (const edit of [get, set, remove]) assert.throws(() => edit(twice), /more than one huebox block/);
  });
});

const SECRET = '$env:API_KEY = "sk-not-for-the-record"';
const WINDOWS = 'Documents/WindowsPowerShell/Microsoft.PowerShell_profile.ps1';
const SEVEN = 'Documents/PowerShell/Microsoft.PowerShell_profile.ps1';
const NEW_WINDOW = 'Open a new PowerShell window to see it.';
const ALLOW = 'To allow it, run: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned';

const encode = (value) => Buffer.from(JSON.stringify(value), 'utf8').toString('base64');

/** A sandbox with fake shells on its PATH. Each answers with `[profile, policy]`, or as the given function does. */
function setUp(t, shells, { platform = 'win32', env = {} } = {}) {
  const asked = [];
  const box = sandbox(t, {
    run: (file, args, options) => {
      asked.push({ file, args, options });
      const answer = shells[path.basename(file, '.exe')];
      if (typeof answer === 'function') return answer();
      const [profile, policy = 'RemoteSigned'] = answer;
      return { status: 0, stdout: `${encode({ profile: path.resolve(box.context.home, profile), policy })}\r\n` };
    },
  });
  box.context.platform = platform;
  for (const name of Object.keys(shells)) box.write(`bin/${name}${platform === 'win32' ? '.exe' : ''}`, '');
  Object.assign(box.context.env, env, { PATH: box.at('bin') });
  return { ...box, asked };
}

const BOTH = { powershell: [WINDOWS], pwsh: [SEVEN] };
const apply = (box, theme = palette()) => applyTheme(box.context, { palette: theme, apps: ['powershell'] })[0];
const revert = (box) => revertTheme(box.context, { apps: ['powershell'] })[0];
const status = (box) => getStatus(box.context).find(({ id }) => id === 'powershell');
const colors = (theme = palette()) => generateThemeFiles(theme)[`powershell/${theme.name}.ps1`];
const withAccent = (name, accent) => {
  const theme = palette(name, name);
  return { ...theme, colors: { ...theme.colors, accent } };
};
const second = () => withAccent('second', '#33AAFF');

test('both shells are asked and themed, and revert puts the profiles back byte for byte', (t) => {
  const box = setUp(t, BOTH);
  box.write(WINDOWS, `\uFEFF# mine\r\n${SECRET}\r\n`);
  box.write(SEVEN, 'Set-Alias ll ls\n');
  const before = box.snapshot();

  const result = apply(box);

  assert.equal(result.state, 'done', result.error);
  assert.deepEqual(result.notes, [NEW_WINDOW]);
  assert.equal(box.read(SEVEN), `Set-Alias ll ls\n\n${block(colors().trimEnd())}`);
  assert.equal(box.read(WINDOWS), `\uFEFF# mine\r\n${SECRET}\r\n\r\n${block(colors().trimEnd(), '\r\n')}`);
  assert.doesNotMatch(box.read('.huebox/state.json'), /not-for-the-record|Set-Alias/);
  assert.deepEqual([status(box).theme, status(box).active], ['fixture', true]);

  assert.equal(apply(box, second()).state, 'done');
  assert.equal(box.read(SEVEN), `Set-Alias ll ls\n\n${block(colors(second()).trimEnd())}`);
  assert.doesNotMatch(box.read('.huebox/state.json'), /not-for-the-record|Set-Alias/);

  assert.deepEqual(revert(box).notes, []);
  assert.deepEqual(box.snapshot(), before);
});

test('a shell is run by its full path, without what would change its answer', (t) => {
  const env = { psmodulepath: 'C:/seven', PSExecutionPolicyPreference: 'Bypass', KEPT: 'yes' };
  const box = setUp(t, BOTH, { env });

  apply(box);

  assert.deepEqual(box.asked.map(({ file }) => file), [box.at('bin/powershell.exe'), box.at('bin/pwsh.exe')]);
  for (const { args, options } of box.asked) {
    assert.deepEqual(args.slice(0, 3), ['-NoProfile', '-NonInteractive', '-Command']);
    assert.doesNotMatch(args[3], /"/);
    assert.equal(options.timeout, 60_000);
    assert.deepEqual(Object.keys(options.env).sort(), ['KEPT', 'PATH']);
  }
});

test('Windows PowerShell is only on Windows, and status runs no program', (t) => {
  const box = setUp(t, { powershell: [WINDOWS], pwsh: ['.config/powershell/profile.ps1'] }, { platform: 'linux' });
  assert.equal(status(box).isFound, true);
  assert.equal(box.asked.length, 0);

  apply(box);

  assert.deepEqual(box.asked.map(({ file }) => file), [box.at('bin/pwsh')]);
  assert.equal(box.exists(WINDOWS), false);
});

test('a computer without PowerShell says so when it is named', (t) => {
  const box = setUp(t, {});
  assert.equal(status(box).isFound, false);
  assert.equal(apply(box).error, 'PowerShell was not found. Install PowerShell, then run this again.');
});

test('two shells with one profile have it written once', (t) => {
  const box = setUp(t, { powershell: [SEVEN], pwsh: [SEVEN] });

  const result = apply(box);

  assert.deepEqual(result.changes, [{ action: 'create', path: box.at(SEVEN) }]);
  assert.equal(box.read(SEVEN), block(colors().trimEnd()));
  revert(box);
  assert.equal(box.exists(SEVEN), false);
});

test('a profile in a folder with any letters in its name is found', (t) => {
  const profile = "OneDrive - é's/Documents/PowerShell/Microsoft.PowerShell_profile.ps1";
  const box = setUp(t, { pwsh: [profile] });

  assert.equal(apply(box).state, 'done');
  assert.ok(box.read(profile).startsWith(START));
});

const NOT_RUN = `it is set not to run a profile. ${ALLOW}`;
// Someone chose this one, so huebox does not suggest a weaker one.
const SIGNED_ONLY = 'it only runs scripts that are signed.';
for (const [policy, why] of [['Restricted', NOT_RUN], ['Undefined', NOT_RUN], ['AllSigned', SIGNED_ONLY]]) {
  test(`a shell set to ${policy} is left alone`, (t) => {
    const box = setUp(t, { powershell: [WINDOWS, policy] });

    const result = apply(box);

    assert.equal(result.state, 'skipped');
    assert.deepEqual(result.notes, [`Skipped Windows PowerShell: ${why}`]);
    assert.deepEqual(result.changes, []);
    assert.equal(box.exists(WINDOWS), false);
    assert.equal(box.exists('.huebox/state.json'), false);
  });
}

test('huebox never runs anything that sets the policy of a shell that blocks profiles', (t) => {
  for (const policy of ['Restricted', 'Undefined', 'AllSigned']) {
    const box = setUp(t, { powershell: [WINDOWS, policy], pwsh: [SEVEN, policy] });

    apply(box);
    status(box);
    revert(box);

    assert.ok(box.calls.length > 0, policy);
    for (const call of box.calls) {
      // Only the question for the profile and the policy, and no switch or variable that overrides it.
      assert.deepEqual(call.slice(1, -1), ['-NoProfile', '-NonInteractive', '-Command'], policy);
      assert.match(call.at(-1), /Get-ExecutionPolicy/);
      assert.doesNotMatch(call.join(' '), /Set-ExecutionPolicy|PSExecutionPolicyPreference/i, policy);
    }
  }
});

test('one blocked shell does not stop the other', (t) => {
  const box = setUp(t, { powershell: [WINDOWS, 'Restricted'], pwsh: [SEVEN] });

  const result = apply(box);

  assert.equal(result.state, 'done');
  assert.deepEqual(result.notes, [NEW_WINDOW, `Skipped Windows PowerShell: it is set not to run a profile. ${ALLOW}`]);
  assert.equal(box.exists(WINDOWS), false);
  assert.ok(box.exists(SEVEN));
});

test('a shell that is left alone keeps the record of what huebox did before', (t) => {
  const shells = { pwsh: [SEVEN] };
  const box = setUp(t, shells);
  apply(box);
  const record = box.read('.huebox/state.json');
  shells.pwsh = [SEVEN, 'Restricted'];

  assert.equal(apply(box, second()).state, 'skipped');

  assert.equal(box.read('.huebox/state.json'), record);
  assert.equal(box.read(SEVEN), block(colors().trimEnd()));
});

const NO_ANSWERS = {
  'does not start': () => ({ error: new Error('spawn EPERM') }),
  fails: () => ({ status: 1, stdout: encode({ profile: '/x.ps1', policy: 'Bypass' }) }),
  'prints something else': () => ({ status: 0, stdout: 'WARNING: hello' }),
  'prints nothing': () => ({ status: 0, stdout: encode(null) }),
  'gives a relative path': () => ({ status: 0, stdout: encode({ profile: 'profile.ps1', policy: 'Bypass' }) }),
  'gives no script': () => ({ status: 0, stdout: encode({ profile: path.resolve('/a/b.txt'), policy: 'Bypass' }) }),
  'gives a path with a line break': () =>
    ({ status: 0, stdout: encode({ profile: path.resolve('/a\n/b.ps1'), policy: 'Bypass' }) }),
  'gives no policy': () => ({ status: 0, stdout: encode({ profile: path.resolve('/a/b.ps1') }) }),
};

for (const [what, answer] of Object.entries(NO_ANSWERS)) {
  test(`a shell that ${what} is left alone`, (t) => {
    const box = setUp(t, { pwsh: answer });

    const result = apply(box);

    assert.equal(result.state, 'skipped', result.error);
    assert.deepEqual(result.notes, ['Skipped PowerShell 7: it did not say where its profile is.']);
    assert.equal(box.exists('.huebox'), false);
  });
}

test('edits around the block stay after revert, also in a profile huebox made', (t) => {
  const box = setUp(t, BOTH);
  box.write(SEVEN, 'one\n');
  apply(box);
  box.write(SEVEN, `zero\n${box.read(SEVEN)}two\n`);
  box.write(WINDOWS, `${box.read(WINDOWS)}mine\n`);

  assert.deepEqual(revert(box).notes, []);

  assert.equal(box.read(SEVEN), 'zero\none\ntwo\n');
  assert.equal(box.read(WINDOWS), 'mine\n');
});

test('a block edited by hand is kept, with a note on one line', (t) => {
  const box = setUp(t, { pwsh: [SEVEN] });
  apply(box);
  const edited = box.read(SEVEN).replace('Command ', 'Commande');
  box.write(SEVEN, edited);
  assert.deepEqual([status(box).active, status(box).theme], [false, 'fixture']);

  const { notes } = revert(box);

  assert.equal(box.read(SEVEN), edited);
  assert.deepEqual(notes, [`Kept the theme set in ${box.at(SEVEN)} (colors edited by hand), because it was changed since.`]);
});

const BAD_PROFILES = {
  'is in another encoding': [Buffer.from('\uFEFFmine', 'utf16le'), /is not a UTF-8 text file\.$/],
  'has half a block': [`${START}\n`, /was not changed: it has "# >>> huebox >>>" without .*\.$/],
  'has two blocks': [block('one') + block('two'), /was not changed: it has more than one huebox block\..*\.$/],
};

for (const [what, [content, reason]] of Object.entries(BAD_PROFILES)) {
  test(`a profile that ${what} is skipped, and the other shell is themed`, (t) => {
    const box = setUp(t, BOTH);
    box.write(WINDOWS, content);
    const bytes = fs.readFileSync(box.at(WINDOWS));

    const result = apply(box);

    assert.equal(result.state, 'done', result.error);
    assert.equal(result.notes[0], NEW_WINDOW);
    assert.match(result.notes[1], /^Skipped Windows PowerShell: .*profile\.ps1/);
    assert.match(result.notes[1], reason);
    assert.ok(box.exists(SEVEN));
    assert.deepEqual(fs.readFileSync(box.at(WINDOWS)), bytes);

    const alone = setUp(t, { pwsh: [SEVEN] });
    alone.write(SEVEN, content);
    assert.equal(apply(alone).state, 'skipped');
    assert.deepEqual(fs.readFileSync(alone.at(SEVEN)), Buffer.from(content));
    assert.equal(alone.exists('.huebox'), false);
  });
}

const SKIPS = {
  blocked: (box, shells) => (shells.powershell = [WINDOWS, 'Restricted']),
  'with no answer': (box, shells) => (shells.powershell = () => ({ status: 1, stdout: '' })),
  'with a profile it cannot use': (box) => box.write(WINDOWS, `${box.read(WINDOWS)}${START}\n`),
};

for (const [what, skip] of Object.entries(SKIPS)) {
  test(`a shell ${what} on a second apply keeps its block, which revert still removes`, (t) => {
    const shells = { ...BOTH };
    const box = setUp(t, shells);
    box.write(WINDOWS, 'mine\n');
    const before = box.snapshot();
    apply(box);
    skip(box, shells);
    const untouched = box.read(WINDOWS);

    assert.equal(apply(box, second()).state, 'done');

    assert.equal(box.read(WINDOWS), untouched);
    assert.equal(box.read(SEVEN), block(colors(second()).trimEnd()));
    assert.equal(JSON.parse(box.read('.huebox/state.json')).apps.powershell.settings.length, 2);
    // The half block would stop revert from knowing where huebox's block ends.
    box.write(WINDOWS, box.read(WINDOWS).replace(new RegExp(`${END}\n${START}\n$`), `${END}\n`));
    revert(box);
    assert.deepEqual(box.snapshot(), before);
  });
}

test('a shell that is gone, with none skipped, has its block removed', (t) => {
  const box = setUp(t, BOTH);
  apply(box);
  fs.rmSync(box.at('bin/powershell.exe'));

  apply(box, second());

  assert.equal(box.exists(WINDOWS), false);
  assert.equal(JSON.parse(box.read('.huebox/state.json')).apps.powershell.settings.length, 1);
});

test('a block that was there without a record is huebox\'s own, so revert removes it', (t) => {
  for (const theme of [palette(), second()]) {
    const box = setUp(t, { pwsh: [SEVEN] });
    box.write(SEVEN, 'mine\n');
    const before = box.snapshot();
    apply(box);
    // As after Settings Sync, a shared OneDrive profile or a deleted ~/.huebox.
    fs.rmSync(box.at('.huebox'), { recursive: true });

    apply(box, theme);
    assert.deepEqual(revert(box).notes, []);

    assert.deepEqual(box.snapshot(), before);
  }
});

test('a block edited by hand is replaced by another theme, which says so, and revert removes it', (t) => {
  const box = setUp(t, { pwsh: [SEVEN] });
  box.write(SEVEN, 'mine\n');
  const before = box.snapshot();
  apply(box);
  box.write(SEVEN, box.read(SEVEN).replace('Command ', 'Commande'));
  const replaced = `Replaced the huebox block in ${box.at(SEVEN)}, which was edited by hand.`;

  const [dry] = applyTheme(box.context, { palette: second(), apps: ['powershell'], dryRun: true });
  assert.ok(dry.notes.includes(replaced), dry.notes.join());
  const result = apply(box, second());

  assert.ok(result.notes.includes(replaced), result.notes.join());
  assert.equal(box.read(SEVEN), `mine\n\n${block(colors(second()).trimEnd())}`);
  assert.deepEqual(revert(box).notes, []);
  assert.deepEqual(box.snapshot(), before);
});

test('an edit around the block is not one of the block, and it stays where it is on a second apply', (t) => {
  const box = setUp(t, { pwsh: [SEVEN] });
  box.write(SEVEN, 'mine\n');
  apply(box);
  box.write(SEVEN, `${box.read(SEVEN)}below\n`);

  for (const theme of [second(), palette()]) {
    assert.deepEqual(apply(box, theme).notes, [NEW_WINDOW]);
    assert.equal(box.read(SEVEN), `mine\n\n${block(colors(theme).trimEnd())}below\n`);
  }
  revert(box);
  assert.equal(box.read(SEVEN), 'mine\nbelow\n');
});

test('a dry run writes nothing', (t) => {
  const box = setUp(t, BOTH);
  const before = box.snapshot();

  const [result] = applyTheme(box.context, { palette: palette(), apps: ['powershell'], dryRun: true });

  assert.equal(result.changes.length, 2);
  assert.deepEqual(box.snapshot(), before);
});

test('PowerShell takes one theme at a time', (t) => {
  const box = setUp(t, BOTH);
  const [result] = installThemes(box.context, { palettes: [palette()], apps: ['powershell'] });
  assert.equal(result.error, 'PowerShell takes one theme at a time. Use huebox apply powershell --theme <name>.');
});

test('only programs in full folders of the PATH are found', (t) => {
  const box = sandbox(t);
  box.write('bin/tool.exe', '');
  fs.mkdirSync(box.at('other/tool.exe'), { recursive: true });
  const find = (env) => findOnPath({ env, platform: 'win32' }, 'tool');

  assert.equal(find({ Path: [box.at('other'), box.at('bin')].join(path.delimiter) }), box.at('bin/tool.exe'));
  // Run from the folder that holds bin, as there is no relative path to it from another drive.
  const from = process.cwd();
  process.chdir(box.context.home);
  try {
    assert.ok(fs.existsSync('bin/tool.exe'));
    assert.equal(find({ PATH: 'bin' }), undefined);
  } finally {
    process.chdir(from);
  }
  assert.equal(find({}), undefined);
});

const HOSTILE = "x'\n#> Remove-Item C:/ ; $(evil) `";

test('the generated colors hold nothing of a theme but its colors', () => {
  const plain = colors();
  const hostile = { ...palette(), displayName: HOSTILE.replace('\n', ' '), description: HOSTILE.replace('\n', ' ') };
  assert.equal(colors(hostile), plain);

  assert.match(plain, /^[\x20-\x7e\n]+$/);
  const value = String.raw`('#[0-9a-fA-F]{6}'|"\$\(\[char\]27\)\[(38;2;\d+;\d+;\d+;)?48;2;\d+;\d+;\d+m")`;
  const expected = new RegExp(
    [
      String.raw`^# Colors for the line you type in PowerShell, by huebox \(https://github\.com/nikitao13/huebox\)\.`,
      String.raw`if \(Get-Module -Name PSReadLine\) \{`,
      String.raw`    try \{`,
      String.raw`        Set-PSReadLineOption -Colors @\{`,
      String.raw`(            \w+ += ${value}\n){15}        \}`,
      String.raw`        # Suggestions, in versions of PSReadLine that have them\.`,
      String.raw`        & \{`,
      String.raw`            \$options = Get-PSReadLineOption`,
      String.raw`(            if \(\$options\.PSObject\.Properties\['\w+Color'\]\) \{`,
      String.raw`                Set-PSReadLineOption -Colors @\{ \w+ = ${value} \}`,
      String.raw`            \}\n){3}        \}`,
      String.raw`    \} catch \{ \}`,
      String.raw`\}\n$`,
    ].join('\n'),
  );
  assert.match(plain, expected);
});

// What PSReadLine holds for a color that was set as '#RRGGBB'.
const escape = (hex, kind = 38) => `\x1b[${kind};2;${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(';')}m`;

const real = { env: process.env, platform: process.platform };
const SHELLS = ['powershell', 'pwsh']
  .filter((name) => name === 'pwsh' || process.platform === 'win32')
  .map((name) => [name, findOnPath(real, name)]);

const realEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PSMODULEPATH'));

for (const [name, file] of SHELLS) {
  const skip = !file && `${name} is not on this computer`;

  test(`a real ${name} says where its profile is`, { skip }, () => {
    const run = (command, args, options) => spawnSync(command, args, { encoding: 'utf8', ...options });
    const answer = askShell({ env: process.env, run }, file);
    assert.ok(answer, 'no answer');
    assert.ok(path.isAbsolute(answer.profile));
    assert.match(answer.policy, /^\w+$/);
  });

  test(`a real ${name} takes the colors`, { skip }, (t) => {
    const box = sandbox(t);
    box.write('colors.ps1', colors());
    // Run as a script block, which needs no permission to run script files.
    const script = [
      "$ErrorActionPreference = 'Stop'",
      'Import-Module PSReadLine',
      '$colors = [ScriptBlock]::Create([IO.File]::ReadAllText($env:HUEBOX_TEST_FILE))',
      '$before = (Get-PSReadLineOption).CommandColor',
      '. $colors',
      '$o = Get-PSReadLineOption',
      '$found = @{ before = $before }',
      "foreach ($p in $o.PSObject.Properties) { if ($p.Name -like '*Color') { $found[$p.Name] = [string]$p.Value } }",
      'ConvertTo-Json -Compress $found',
    ].join('; ');

    const result = spawnSync(file, ['-NoProfile', '-NonInteractive', '-Command', script], {
      env: { ...realEnv(), HUEBOX_TEST_FILE: box.at('colors.ps1') },
      encoding: 'utf8',
      timeout: 60_000,
    });

    assert.equal(result.stderr, '');
    const found = JSON.parse(result.stdout);
    const { core, syntax, shades } = resolvePalette(palette());
    assert.notEqual(found.CommandColor, found.before);
    assert.equal(found.CommandColor, escape(syntax.function));
    assert.equal(found.TypeColor, escape(syntax.type));
    assert.equal(found.VariableColor, escape(syntax.variable));
    assert.equal(found.SelectionColor, `${escape(core.text).slice(0, -1)};${escape(shades.accent600, 48).slice(2)}`);
    if ('InlinePredictionColor' in found) assert.equal(found.InlinePredictionColor, escape(core.textMuted));
    if ('ListPredictionSelectedColor' in found) {
      assert.equal(found.ListPredictionSelectedColor, escape(shades.accent600, 48));
    }
  });
}
