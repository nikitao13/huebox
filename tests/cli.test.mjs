// What people type: shortcuts, spelling mistakes and what the commands answer.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { closest, parseArgs } from '../lib/args.mjs';
import { paint, swatches } from '../lib/style.mjs';
import { cli, CONFIGS, palette, sandbox, startCli, writeConfigs } from './helpers.mjs';

function setup(t) {
  const box = sandbox(t);
  writeConfigs(box);
  return box;
}
const works = (result) => {
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
};
const fails = (result, message) => {
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, message);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
};
const codexTheme = (box) => /theme = "(.*)"/.exec(box.read('.codex/config.toml'))?.[1];

test('a theme name is all it takes to apply it everywhere', (t) => {
  const box = setup(t);
  const out = works(cli(box, 'fathom'));
  assert.match(out, /Claude Code: now using fathom/);
  assert.match(out, /Codex CLI: now using fathom/);
  assert.equal(codexTheme(box), 'fathom');
});

test('theme and app names can be given in any order, with or without apply', (t) => {
  for (const args of [
    ['ember', 'codex'],
    ['apply', 'ember', 'codex'],
    ['apply', 'codex', 'ember'],
    ['apply', 'codex', '--theme=ember'],
    ['apply', '--theme', 'ember', 'codex'],
  ]) {
    const box = setup(t);
    works(cli(box, ...args));
    assert.equal(codexTheme(box), 'ember', args.join(' '));
    assert.equal(box.read('.claude/settings.json'), CONFIGS['.claude/settings.json']);
  }
});

test('install takes theme names as they are', (t) => {
  const box = setup(t);
  works(cli(box, 'install', 'codex', 'fathom', 'ember'));
  assert.deepEqual(fs.readdirSync(box.at('.codex/themes')).sort(), ['ember.tmTheme', 'fathom.tmTheme']);
});

test('your own theme works as a word too, but a command or an app of that name comes first', (t) => {
  const box = setup(t);
  works(cli(box, 'new', 'harbor-night'));
  works(cli(box, 'harbor-night', 'codex'));
  assert.equal(codexTheme(box), 'harbor-night');

  for (const name of ['status', 'codex']) fails(cli(box, 'new', name), /means something else to huebox/);
  box.write('.huebox/themes/status.json', JSON.stringify(palette('status', 'Mine')));
  assert.match(works(cli(box, 'status')), /Codex CLI\s+using harbor-night/);
  works(cli(box, 'apply', 'codex', '--theme', 'status'));
  assert.equal(codexTheme(box), 'status');
});

test('apply without a theme keeps the one in use, so an app that was missing joins in', (t) => {
  const box = setup(t);
  works(cli(box, 'ember', 'claude', 'opencode'));
  assert.match(works(cli(box, 'apply')), /Codex CLI: now using ember/);
  assert.equal(codexTheme(box), 'ember');

  const fresh = setup(t);
  works(cli(fresh, 'apply'));
  assert.equal(codexTheme(fresh), 'clawd');
});

test('a spelling mistake gets a suggestion', (t) => {
  const box = setup(t);
  for (const [args, message] of [
    [['aply'], /Unknown command or theme: aply\. Did you mean apply\?/],
    [['fathm'], /Unknown command or theme: fathm\. Did you mean fathom\?/],
    [['apply', 'fathm'], /Unknown app or theme: fathm\. Did you mean fathom\?/],
    [['apply', 'codx'], /Unknown app or theme: codx\. Did you mean codex\?/],
    [['revert', 'cladue'], /Unknown app: cladue\. Did you mean claude\?/],
    [['apply', '--theme', 'embr'], /No theme called "embr"\. Did you mean ember\?/],
    [['apply', '--dryrun'], /Unknown option: --dryrun\. Did you mean --dry-run\?/],
    [['zzzzzz'], /Unknown command or theme: zzzzzz\. Run huebox --help/],
    [['codex'], /huebox apply codex/],
  ]) {
    fails(cli(box, ...args), message);
  }
});

test('asking for two themes at once is a mistake, not a coin toss', (t) => {
  const box = setup(t);
  for (const args of [['ember', 'fathom'], ['apply', '--theme', 'ember', '--theme', 'fathom'], ['apply', 'ember', '--theme', 'fathom']]) {
    fails(cli(box, ...args), /one theme at a time/);
  }
  assert.equal(box.exists('.huebox'), false);
});

test('--version tells the version', (t) => {
  const { version } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  for (const option of ['--version', '-v']) assert.equal(works(cli(sandbox(t), option)), `${version}\n`);
});

test('--name=value works for the options with a value, and only those', () => {
  assert.deepEqual(parseArgs(['apply', '--theme=ember']).themeNames, ['ember']);
  assert.equal(parseArgs(['apply', '--palette=a=b.json']).palettePath, 'a=b.json');
  assert.throws(() => parseArgs(['apply', '--dry-run=yes']), /--dry-run does not take a value/);
  assert.throws(() => parseArgs(['apply', '--theme=']), /--theme needs a name/);
});

test('only a close word is suggested', () => {
  assert.equal(closest('fathm', ['ember', 'fathom']), 'fathom');
  assert.equal(closest('cladue', ['claude']), 'claude');
  assert.equal(closest('xyz', ['new', 'list']), undefined);
  assert.equal(closest('nw', ['new', 'list']), 'new');
});

test('without a terminal, huebox alone shows the help', (t) => {
  const out = works(cli(setup(t)));
  assert.match(out, /^Usage: huebox/);
  assert.match(out, /huebox fathom/);
});

// Loaded before huebox, to make the pipes of a test pass for a terminal.
const AS_TERMINAL = 'process.stdin.isTTY = process.stdout.isTTY = true; process.stdin.setRawMode = () => {}; process.stdout.getColorDepth = () => 24;';

/** Runs bare `huebox` as in a terminal, presses `key` once the picker is up, and resolves to what was printed. */
function pickWith(t, box, key) {
  box.context.env.NODE_OPTIONS = `--import=data:text/javascript,${encodeURIComponent(AS_TERMINAL)}`;
  const child = startCli(box);
  t.after(() => child.kill());
  let out = '';
  let errors = '';
  let isPressed = false;
  child.stderr.on('data', (chunk) => (errors += chunk));
  child.stdout.on('data', (chunk) => {
    out += chunk;
    if (!isPressed && out.includes('pick a theme')) {
      isPressed = true;
      child.stdin.write(key);
    }
    // Unlike a terminal, a pipe paused from its own data handler keeps reading, so end it once the picker closed.
    if (out.includes('\x1b[?1049l')) child.stdin.end();
  });
  return new Promise((resolve) => {
    child.on('close', (status) => {
      assert.equal(status, 0, errors);
      resolve(out);
    });
  });
}

test('huebox alone in a terminal opens the picker, and esc changes nothing', { timeout: 30_000 }, async (t) => {
  const box = setup(t);
  const before = box.snapshot();

  assert.match(await pickWith(t, box, '\x1b'), /Nothing changed\./);

  assert.deepEqual(box.snapshot(), before);
  assert.equal(box.exists('.huebox'), false);
});

test('enter in the picker themes the apps that were found', { timeout: 30_000 }, async (t) => {
  const box = setup(t);

  assert.match(await pickWith(t, box, '\r'), /Codex CLI: now using clawd/);

  assert.equal(codexTheme(box), 'clawd');
  assert.match(box.read('.claude/settings.json'), /custom:huebox/);
});

test('list says which theme is in use, and shows colors only in a terminal that has them', (t) => {
  const box = setup(t);
  works(cli(box, 'ember', 'codex'));
  const plain = works(cli(box, 'list'));
  assert.match(plain, /^ember +Ember +built in, in use$/m);
  assert.doesNotMatch(plain, /\x1b/);

  box.context.env.FORCE_COLOR = '3';
  assert.match(works(cli(box, 'list')), /\x1b\[38;2;250;170;73m/);
  box.context.env.NO_COLOR = '1';
  delete box.context.env.FORCE_COLOR;
  assert.doesNotMatch(works(cli(box, 'list')), /\x1b/);
});

test('colors fall back to what the terminal can show', () => {
  assert.equal(paint('x', { fg: '#FF0000' }, 24), '\x1b[38;2;255;0;0mx\x1b[0m');
  assert.equal(paint('x', { fg: '#FF0000', bg: '#000000' }, 8), '\x1b[38;5;196;48;5;16mx\x1b[0m');
  assert.equal(paint('x', { fg: '#808080' }, 8), '\x1b[38;5;244mx\x1b[0m');
  assert.equal(paint('x', { fg: '#FF0000' }, 1), 'x');
  assert.equal(swatches({ red: '#FF0000', blue: '#0000FF' }, 1), '');
});

test('reverting ChatGPT does not claim to have done it', (t) => {
  const out = works(cli(setup(t), 'revert', 'chatgpt'));
  assert.match(out, /ChatGPT app: one step left/);
});

test('the next step names the theme, and huebox the way it was started', (t) => {
  const box = setup(t);
  assert.match(works(cli(box, 'ember')), /ChatGPT app too\? Run: huebox ember chatgpt/);
  box.context.env.npm_command = 'exec';
  assert.match(works(cli(box, 'ember')), /Run: npx @nokeeffe\/huebox ember chatgpt/);
});

test('options that name a theme work without a command', (t) => {
  for (const args of [['--theme=ember'], ['--theme', 'ember', 'codex'], ['codex', '--theme', 'ember']]) {
    const box = setup(t);
    works(cli(box, ...args));
    assert.equal(codexTheme(box), 'ember', args.join(' '));
  }
  const box = setup(t);
  box.write('mine.json', JSON.stringify(palette('mine', 'Mine')));
  works(cli(box, '--palette', box.at('mine.json')));
  assert.equal(codexTheme(box), 'mine');
  fails(cli(box, '--dry-run'), /--dry-run does nothing without a command/);
});

test('apply does not swap a theme from a palette file for the default', (t) => {
  const box = setup(t);
  box.write('mine.json', JSON.stringify(palette('mine', 'Mine')));
  works(cli(box, 'apply', '--palette', box.at('mine.json')));
  fails(cli(box, 'apply'), /You are using mine.*--palette/);
  assert.equal(codexTheme(box), 'mine');
});

test('new does not take the name huebox itself uses', (t) => {
  fails(cli(setup(t), 'new', 'huebox'), /means something else to huebox/);
});

test('a lone -- is skipped', () => {
  assert.equal(parseArgs(['--', 'fathom']).command, 'fathom');
});

test('control characters from a theme file never reach the terminal', (t) => {
  const box = sandbox(t, { env: { NO_COLOR: '1' } });
  const colors = palette().colors;
  const hostile = '\u001b]0;title\u0007';
  const themes = {
    'evil-name': JSON.stringify({ name: 'evil-name', displayName: hostile, colors }),
    'evil-key': JSON.stringify({ name: 'evil-key', colors, [hostile]: 1 }),
    'evil-json': `{"a": ${hostile}`,
  };
  // Windows does not allow these in a file name.
  if (process.platform !== 'win32') themes[`evil-file${hostile}`] = '{}';
  for (const [name, text] of Object.entries(themes)) box.write(`.huebox/themes/${name}.json`, text);

  const runs = [['list'], ['install', '--all', 'codex']];
  for (const name of Object.keys(themes)) {
    runs.push(['apply', '--palette', box.at(`.huebox/themes/${name}.json`), 'codex']);
  }
  for (const args of runs) {
    const { stdout, stderr } = cli(box, ...args);
    assert.doesNotMatch(stdout + stderr, /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/, args.join(' '));
  }
});
