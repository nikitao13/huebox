import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  checkNewName,
  createTheme,
  DEFAULT_THEME,
  listThemes,
  loadTheme,
  openPaletteFile,
  openTheme,
  saveTheme,
} from '../lib/library.mjs';
import { applyTheme } from '../lib/themes.mjs';
import { cli, palette, ROOT, sandbox, startCli, writeConfigs } from './helpers.mjs';

const CLAWD = palette('clawd', 'Clawd');
const themeFile = (name) => `.huebox/themes/${name}.json`;
const save = (box, name, theme = palette(name, name)) => box.write(themeFile(name), JSON.stringify(theme));
const names = (box) => listThemes(box.context).map(({ name }) => name);
// Read from the package, so that another built-in theme does not change these tests.
const BUILT_IN = fs
  .readdirSync(path.join(ROOT, 'themes'))
  .filter((file) => file.endsWith('.json'))
  .map((file) => file.slice(0, -'.json'.length));
const sorted = (...yours) => [...new Set([...BUILT_IN, ...yours])].sort((a, b) => a.localeCompare(b));
const find = (box, name) => listThemes(box.context).find((theme) => theme.name === name);
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function assertFails(result, message) {
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, message);
}

function assertWorks(result) {
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

test('the built-in themes are there without a themes folder', (t) => {
  const box = sandbox(t);
  assert.equal(DEFAULT_THEME, 'clawd');
  assert.deepEqual(names(box), sorted());
  assert.ok(listThemes(box.context).every(({ builtIn, error }) => builtIn && !error));
  const clawd = find(box, 'clawd');
  assert.deepEqual([clawd.name, clawd.displayName, clawd.builtIn, clawd.error], ['clawd', 'Clawd', true, undefined]);
  assert.deepEqual(loadTheme(box.context, 'clawd'), readJson(clawd.file));
  assert.equal(box.exists('.huebox'), false);
});

test('several themes are kept side by side, sorted by name', (t) => {
  const box = sandbox(t);
  save(box, 'zebra');
  save(box, 'apple');
  box.write('.huebox/themes/notes.txt', 'not a theme');
  fs.mkdirSync(box.at('.huebox/themes/folder.json'));

  assert.deepEqual(names(box), sorted('apple', 'zebra'));
  assert.deepEqual(find(box, 'apple'), { name: 'apple', displayName: 'apple', file: box.at(themeFile('apple')), builtIn: false });
  assert.equal(loadTheme(box.context, 'zebra').name, 'zebra');
});

test('a theme without a display name is listed with the one worked out for it', (t) => {
  const box = sandbox(t);
  const theme = palette('harbor-night');
  delete theme.displayName;
  save(box, 'harbor-night', theme);
  assert.equal(listThemes(box.context).find(({ name }) => name === 'harbor-night').displayName, 'Harbor Night');
});

test('your theme replaces a built-in one of the same name', (t) => {
  const box = sandbox(t);
  save(box, 'clawd', palette('clawd', 'My Clawd'));
  assert.deepEqual(names(box), sorted());
  assert.deepEqual([find(box, 'clawd').displayName, find(box, 'clawd').builtIn], ['My Clawd', false]);
  assert.equal(loadTheme(box.context, 'clawd').displayName, 'My Clawd');

  assertWorks(cli(box, 'apply', 'codex'));
  assert.match(box.read('.codex/themes/clawd.tmTheme'), /<string>My Clawd<\/string>/);
});

test('a broken theme file is listed and does not get in the way of the others', (t) => {
  const box = sandbox(t);
  save(box, 'good');
  box.write(themeFile('bad-json'), '{ oops');
  box.write(themeFile('bad-colors'), JSON.stringify({ name: 'bad-colors', colors: {} }));
  save(box, 'mismatch', palette('other'));

  const byName = Object.fromEntries(listThemes(box.context).map((entry) => [entry.name, entry]));
  assert.deepEqual(names(box), sorted('bad-colors', 'bad-json', 'good', 'mismatch'));
  assert.equal(byName.good.error, undefined);
  assert.equal(byName['bad-json'].displayName, 'bad-json');
  assert.match(byName['bad-json'].error, /bad-json\.json/);
  assert.match(byName['bad-colors'].error, /bad-colors\.json.*palette\.colors\.background/);
  assert.match(byName.mismatch.error, /mismatch\.json has the name "other" inside\. Change it to "mismatch"/);
  assert.equal(loadTheme(box.context, 'good').name, 'good');
  for (const name of ['bad-json', 'bad-colors', 'mismatch']) {
    assert.throws(() => loadTheme(box.context, name), { message: byName[name].error });
  }
});

test('a file name that cannot be a theme name is told to be renamed', (t) => {
  const box = sandbox(t);
  save(box, 'My Theme', palette('my-theme'));
  assert.match(listThemes(box.context).find(({ name }) => name === 'My Theme').error, /Rename it to my-theme\.json/);
});

test('an unknown theme name is answered with the ones you have', (t) => {
  const box = sandbox(t);
  save(box, 'harbor-night');
  assert.throws(() => loadTheme(box.context, 'harbour'), {
    message: `No theme called "harbour". You have: ${sorted('harbor-night').join(', ')}.`,
  });
});

test('a theme name is never used as a path', (t) => {
  const box = sandbox(t);
  box.write('.huebox/state.json', JSON.stringify(palette('state')));
  fs.mkdirSync(box.at('.huebox/themes'));

  for (const name of ['../state', '..\\state', '__proto__', 'constructor/x']) {
    assert.throws(() => loadTheme(box.context, name), /No theme called/);
    assert.throws(() => createTheme(box.context, name), /lowercase slug/);
  }
  assertFails(cli(box, 'apply', 'codex', '--theme', '../state'), /No theme called/);
  assertFails(cli(box, 'new', '../escape'), /lowercase slug/);
  assert.equal(box.exists('.huebox/escape.json'), false);
});

test('a new theme without a source gets the nine colors and no overrides', (t) => {
  const box = sandbox(t);
  const file = createTheme(box.context, 'harbor-night');
  assert.equal(file, box.at(themeFile('harbor-night')));
  const text = fs.readFileSync(file, 'utf8');
  assert.equal(text, `${JSON.stringify({ name: 'harbor-night', colors: CLAWD.colors }, null, 2)}\n`);
});

test('a new theme from a source keeps its colors and overrides, not its identity', (t) => {
  const box = sandbox(t);
  const source = { ...palette('old', 'Old'), description: 'Old.', source: 'somewhere' };
  const created = readJson(createTheme(box.context, 'copy', source));
  assert.deepEqual(Object.keys(created), ['name', 'colors', 'overrides']);
  assert.deepEqual(created, { name: 'copy', colors: source.colors, overrides: source.overrides });

  const bare = readJson(createTheme(box.context, 'bare', { name: 'x', colors: source.colors }));
  assert.deepEqual(Object.keys(bare), ['name', 'colors']);
});

test('a new theme never takes the place of an existing one', (t) => {
  const box = sandbox(t);
  box.write(themeFile('broken'), '{ oops');
  save(box, 'mine');

  assert.throws(() => createTheme(box.context, 'mine'), {
    message: `You already have a theme called "mine": ${box.at(themeFile('mine'))}`,
  });
  assert.throws(() => createTheme(box.context, 'broken'), /already have a theme called "broken"/);
  assert.throws(() => createTheme(box.context, 'clawd'), { message: '"clawd" is built in. Choose another name.' });
  assert.equal(box.read(themeFile('broken')), '{ oops');
  assert.equal(box.exists(themeFile('clawd')), false);

  // Something listing leaves out, but that is in the way all the same.
  fs.mkdirSync(box.at(themeFile('hidden')));
  assert.throws(() => createTheme(box.context, 'hidden'), /already have a theme called "hidden"/);
});

test('a theme that is not valid is not written', (t) => {
  const box = sandbox(t);
  assert.throws(() => createTheme(box.context, 'Not A Slug'), /lowercase slug/);
  assert.throws(() => createTheme(box.context, 'empty', { name: 'empty' }), /palette\.colors/);
  assert.equal(box.exists('.huebox'), false);
});

test('HUEBOX_HOME moves the themes folder', (t) => {
  const box = sandbox(t);
  box.context.env.HUEBOX_HOME = box.at('elsewhere');
  const file = createTheme(box.context, 'moved');
  assert.equal(file, box.at('elsewhere/themes/moved.json'));
  assert.deepEqual(names(box), sorted('moved'));
  assert.match(assertWorks(cli(box, 'list')), /moved/);
  assertWorks(cli(box, 'apply', 'codex', '--theme', 'moved'));
  assert.ok(box.exists('elsewhere/state.json'));
  assert.equal(box.exists('.huebox'), false);
});

test('your theme applies, updates when you edit it, and stays after a revert', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  const before = box.snapshot();
  assertWorks(cli(box, 'new', 'harbor-night'));

  assertWorks(cli(box, 'apply', 'claude', 'codex', '--theme', 'harbor-night'));
  assert.match(box.read('.codex/config.toml'), /theme = "harbor-night"/);
  assert.equal(JSON.parse(box.read('.claude/themes/huebox.json')).overrides.claude, CLAWD.colors.accent);

  const theme = JSON.parse(box.read(themeFile('harbor-night')));
  theme.colors.accent = '#3AA6A0';
  save(box, 'harbor-night', theme);
  assertWorks(cli(box, 'apply', 'claude', 'codex', '--theme', 'harbor-night'));
  assert.equal(JSON.parse(box.read('.claude/themes/huebox.json')).overrides.claude, '#3AA6A0');

  assertWorks(cli(box, 'revert'));
  assert.deepEqual(box.snapshot(), before);
  assert.ok(box.exists(themeFile('harbor-night')));
});

test('applyTheme takes a loaded theme', (t) => {
  const box = sandbox(t);
  save(box, 'mine');
  const [result] = applyTheme(box.context, { palette: loadTheme(box.context, 'mine'), apps: ['codex'] });
  assert.equal(result.state, 'done');
});

test('contrast warnings are for your themes, not the built-in one', (t) => {
  const box = sandbox(t);
  const dim = { name: 'dim', colors: { ...CLAWD.colors, red: '#301010' } };
  save(box, 'dim', dim);
  assert.match(cli(box, 'apply', 'codex', '--theme', 'dim').stderr, /^Hard to read:\n {2}colors\.red/);
  assert.equal(cli(box, 'apply', 'codex', '--theme', 'clawd').stderr, '');

  save(box, 'clawd', { ...dim, name: 'clawd' });
  assert.match(cli(box, 'apply', 'codex').stderr, /^Hard to read:/);
});

test('huebox new says where the theme is and what to do next', (t) => {
  const box = sandbox(t);
  const out = assertWorks(cli(box, 'new', 'harbor-night'));
  assert.ok(out.includes(box.at(themeFile('harbor-night'))));
  assert.match(out, /nine colors/);
  assert.match(out, /huebox preview harbor-night/);
  assert.match(out, /huebox harbor-night$/m);
});

test('huebox new can start from a theme or a palette file', (t) => {
  const box = sandbox(t);
  box.write('mine.json', JSON.stringify(palette('mine')));
  assert.match(assertWorks(cli(box, 'new', 'from-theme', '--theme', 'clawd')), /overrides, which stay as they are/);
  assert.doesNotMatch(assertWorks(cli(box, 'new', 'plain')), /overrides/);
  assertWorks(cli(box, 'new', 'from-file', '--palette', box.at('mine.json')));
  for (const name of ['from-theme', 'from-file']) {
    assert.deepEqual(JSON.parse(box.read(themeFile(name))).overrides, CLAWD.overrides);
  }
  box.write('bad.json', '{ "name": "bad" }');
  assertFails(cli(box, 'new', 'from-bad', '--palette', box.at('bad.json')), /bad\.json.*palette\.colors/);
  assert.equal(box.exists(themeFile('from-bad')), false);
});

test('huebox list shows each theme, broken ones included', (t) => {
  const box = sandbox(t);
  save(box, 'mine', palette('mine', 'My Theme'));
  box.write(themeFile('broken'), '{ oops');

  const lines = assertWorks(cli(box, 'list')).trimEnd().split('\n');
  // One line for each theme in name order, then what to do with them and where yours are.
  assert.deepEqual(lines.slice(0, -3).map((line) => line.split(' ')[0]), sorted('broken', 'mine'));
  const line = (name) => lines.find((text) => text.startsWith(`${name} `));
  assert.match(line('broken'), /^broken +broken +Could not read .*broken\.json/);
  assert.match(line('clawd'), /^clawd +Clawd +built in$/);
  assert.match(line('mine'), /^mine +My Theme +/);
  assert.ok(line('mine').endsWith(`  ${box.at(themeFile('mine'))}`), line('mine'));
  assert.equal(lines.at(-1), `Your themes are in ${box.at('.huebox/themes')}`);
});

test('the commands explain option and argument mistakes', (t) => {
  const box = sandbox(t);
  box.write('mine.json', JSON.stringify(palette('mine')));
  for (const [args, message] of [
    [['apply', '--theme'], /--theme needs a name/],
    [['apply', '--theme', 'clawd', '--palette', 'mine.json'], /a theme or --palette, not both/],
    [['apply', 'codex', '--theme', 'nope'], /No theme called "nope"/],
    [['apply', '--no-open'], /--no-open does not work with apply/],
    [['revert', '--theme', 'clawd'], /--theme does not work with revert/],
    [['revert', '--palette', 'mine.json'], /--palette does not work with revert/],
    [['status', 'codex'], /status does not take a name/],
    [['list', '--theme', 'x'], /--theme does not work with list/],
    [['list', 'x'], /list does not take a name/],
    [['new'], /new needs a name, e\.g\. huebox new harbor-night/],
    [['new', 'a', 'b'], /new takes one name/],
    [['new', 'a', '--dry-run'], /--dry-run does not work with new/],
    [['preview', 'codex'], /Unknown theme: codex/],
    [['preview', '--dry-run'], /--dry-run does not work with preview/],
    [['preview', '--theme', 'nope', '--no-open'], /No theme called "nope"/],
    [['preview', '--palette', 'missing.json', '--no-open'], /missing\.json: the file does not exist/],
    [['aply', 'codex', 'extra'], /Unknown command or theme: aply/],
    [['constructor'], /Unknown command or theme: constructor/],
  ]) {
    assertFails(cli(box, ...args), message);
  }
  assert.equal(box.exists('.huebox'), false);
  const help = assertWorks(cli(box, '--help'));
  for (const word of ['new', 'list', 'preview', '--theme', '--no-open']) assert.ok(help.includes(word), word);
});

function readUrl(child) {
  return new Promise((resolve, reject) => {
    let out = '';
    let errors = '';
    const timer = setTimeout(() => reject(new Error(`No address printed: ${out}${errors}`)), 10_000);
    child.stderr.on('data', (data) => (errors += data));
    child.stdout.on('data', (data) => {
      out += data;
      const match = /(http:\/\/127\.0\.0\.1:\d+\S*)\n/.exec(out);
      if (!match) return;
      clearTimeout(timer);
      resolve(match[1]);
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`preview stopped with ${code}: ${errors}`));
    });
  });
}

test('huebox preview serves the theme until it is stopped', async (t) => {
  const box = sandbox(t);
  save(box, 'mine', palette('mine', 'Harbor Preview'));
  const child = startCli(box, 'preview', 'mine', '--no-open');
  t.after(() => child.kill());

  const response = await fetch(await readUrl(child));
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Harbor Preview/);
});

test('huebox preview starts for a theme that needs fixing, and shows it once fixed', async (t) => {
  const box = sandbox(t);
  box.write(themeFile('broken'), '{ oops');
  const child = startCli(box, 'preview', '--theme', 'broken', '--no-open');
  t.after(() => child.kill());

  const url = await readUrl(child);
  const broken = await fetch(url);
  assert.equal(broken.status, 500);
  assert.match(await broken.text(), /broken\.json/);

  save(box, 'broken', palette('broken', 'Mended'));
  assert.match(await (await fetch(url)).text(), /Mended/);
});

test('huebox preview shows the command that applies a palette file', async (t) => {
  const box = sandbox(t);
  box.write('my theme.json', JSON.stringify(palette('mine', 'From A File')));
  const child = startCli(box, 'preview', '--palette', box.at('my theme.json'), '--no-open');
  t.after(() => child.kill());

  const page = await (await fetch(await readUrl(child))).text();
  assert.match(page, /From A File/);
  assert.ok(page.includes(`apply --palette &quot;${box.at('my theme.json')}&quot;`));
});

test('huebox preview does not put an unsafe file name into the command it suggests', async (t) => {
  // Each of these still does something inside double quotes, in one shell or another.
  for (const file of ['theme$(id).json', 'theme`id`.json', '%PATH%.json', 'theme!1.json', 'my “theme”.json']) {
    const box = sandbox(t);
    box.write(file, JSON.stringify(palette('mine', 'From A File')));
    const child = startCli(box, 'preview', '--palette', box.at(file), '--no-open');
    t.after(() => child.kill());

    const page = await (await fetch(await readUrl(child))).text();
    assert.match(page, /apply --palette &lt;your file&gt;</, file);
  }
});

// Written by hand, with a layout JSON.stringify would not keep.
const HAND = `{
  "name": "mine",
  "displayName": "My theme",
  "colors": {
    "background": "#1A1B26", "text": "#C0CAF5", "accent": "#7AA2F7",
    "red": "#F7768E", "yellow": "#E0AF68", "green": "#9ECE6A",
    "blue": "#7AA2F7", "purple": "#9D7CD8", "cyan": "#7DCFFF"
  },
  "overrides": {
    "core": { "surface": "#202020", "raised": "#303030" },
    "syntax": { "comment": "#888888" }
  },
  "plugin": { "version": "2.0.0" }
}
`;

function handMade(t, text = HAND) {
  const box = sandbox(t);
  box.write(themeFile('mine'), text);
  const opened = openTheme(box.context, 'mine');
  const draft = () => structuredClone({ colors: opened.input.colors, overrides: opened.input.overrides ?? {} });
  return { box, opened, draft, save: (next, revision = opened.revision) => saveTheme(box.context, 'mine', next, revision) };
}

test('openTheme gives the palette, its file and a revision of the text', (t) => {
  const { box, opened } = handMade(t);
  assert.deepEqual(opened.input, JSON.parse(HAND));
  assert.deepEqual([opened.file, opened.builtIn], [box.at(themeFile('mine')), false]);
  assert.match(opened.revision, /^[0-9a-f]{64}$/);
  box.write(themeFile('mine'), `${HAND}\n`);
  assert.notEqual(openTheme(box.context, 'mine').revision, opened.revision);
  assert.equal(openTheme(box.context, 'clawd').builtIn, true);
  assert.throws(() => openTheme(box.context, 'nope'), { code: 'UNKNOWN', message: /No theme called "nope"/ });

  const file = openPaletteFile(box.at(themeFile('mine')));
  assert.deepEqual(file.input, opened.input);
  assert.match(file.revision, /^[0-9a-f]{64}$/);
});

test('saving changes only the color that changed', (t) => {
  const { box, draft, save } = handMade(t);
  const next = draft();
  next.colors.red = '#FF0000';
  next.colors.text = next.colors.text.toLowerCase();
  next.overrides.syntax.comment = '#999999';
  const revision = save(next);
  assert.equal(box.read(themeFile('mine')), HAND.replace('#F7768E', '#FF0000').replace('#888888', '#999999'));
  assert.equal(revision, openTheme(box.context, 'mine').revision);
});

test('saving what is already there writes nothing', (t) => {
  const { box, opened, draft, save } = handMade(t);
  const old = new Date('2020-01-01');
  fs.utimesSync(box.at(themeFile('mine')), old, old);
  assert.equal(save(draft()), opened.revision);
  assert.equal(fs.statSync(box.at(themeFile('mine'))).mtimeMs, old.getTime());
});

test('saving removes left-out overrides, and then what that empties', (t) => {
  const { box, draft, save } = handMade(t);
  const next = draft();
  delete next.overrides.core.raised;
  delete next.overrides.syntax;
  save(next);
  let now = readJson(box.at(themeFile('mine')));
  assert.deepEqual(now.overrides, { core: { surface: '#202020' } });
  assert.deepEqual([now.displayName, now.plugin], ['My theme', { version: '2.0.0' }]);

  saveTheme(box.context, 'mine', { colors: next.colors, overrides: {} }, openTheme(box.context, 'mine').revision);
  now = readJson(box.at(themeFile('mine')));
  assert.equal('overrides' in now, false);
  assert.deepEqual(now.plugin, { version: '2.0.0' });
});

test('saving adds an override to a theme that has none', (t) => {
  const { overrides, ...bare } = palette('mine', 'Mine');
  const { box, draft, save } = handMade(t, JSON.stringify(bare, null, 2));
  const next = draft();
  next.overrides = { ui: { link: '#ABCDEF' } };
  save(next);
  assert.deepEqual(readJson(box.at(themeFile('mine'))).overrides, { ui: { link: '#ABCDEF' } });
});

test('a leading byte order mark survives a save', (t) => {
  const { box, draft, save } = handMade(t, `\uFEFF${HAND}`);
  const next = draft();
  next.colors.cyan = '#00FFFF';
  save(next);
  assert.equal(box.read(themeFile('mine')), `\uFEFF${HAND.replace('#7DCFFF', '#00FFFF')}`);
});

test('a theme that changed or went away is not written over', (t) => {
  const { box, draft, save } = handMade(t);
  const edited = HAND.replace('My theme', 'Edited elsewhere');
  box.write(themeFile('mine'), edited);
  const next = draft();
  next.colors.red = '#FF0000';
  assert.throws(() => save(next), { code: 'CHANGED' });
  assert.equal(box.read(themeFile('mine')), edited);

  fs.rmSync(box.at(themeFile('mine')));
  assert.throws(() => save(next), { code: 'CHANGED' });
  assert.equal(box.exists(themeFile('mine')), false);
});

test('built-in themes cannot be saved over, and a path is not a name', (t) => {
  const { box, draft } = handMade(t);
  const revision = openTheme(box.context, 'clawd').revision;
  assert.throws(() => saveTheme(box.context, 'clawd', draft(), revision), { code: 'BUILT_IN' });
  for (const name of ['../mine', 'themes/mine', '__proto__']) {
    assert.throws(() => saveTheme(box.context, name, draft(), revision), { code: 'CHANGED' });
  }
  assert.equal(box.read(themeFile('mine')), HAND);
});

test('a draft with a mistake is not written at all', (t) => {
  const { box, draft, save } = handMade(t);
  const mistakes = [
    (d) => (d.colors.red = 'red'),
    (d) => delete d.colors.red,
    (d) => (d.colors.pink = '#FF00FF'),
    (d) => (d.overrides.core.canvas = '#000000'),
    (d) => (d.overrides.nope = {}),
    (d) => (d.colors.text = '#000000'),
    (d) => (d.overrides = JSON.parse('{"__proto__":{"a":"#000000"}}')),
  ];
  for (const mistake of mistakes) {
    const next = draft();
    next.colors.blue = '#0000FF';
    mistake(next);
    assert.throws(() => save(next), { code: 'INVALID' }, String(mistake));
  }
  assert.equal(box.read(themeFile('mine')), HAND);
});

test('a linked theme file stays a link', (t) => {
  const { box, draft } = handMade(t);
  const real = box.at('dotfiles/mine.json');
  fs.mkdirSync(path.dirname(real), { recursive: true });
  fs.renameSync(box.at(themeFile('mine')), real);
  try {
    fs.symlinkSync(real, box.at(themeFile('mine')), 'file');
  } catch (error) {
    if (error.code !== 'EPERM') throw error;
    t.skip('links are not allowed here');
    return;
  }
  const next = draft();
  next.colors.red = '#FF0000';
  saveTheme(box.context, 'mine', next, openTheme(box.context, 'mine').revision);
  assert.ok(fs.lstatSync(box.at(themeFile('mine'))).isSymbolicLink());
  assert.match(fs.readFileSync(real, 'utf8'), /#FF0000/);
});

test('names that mean something else to huebox are not for themes', (t) => {
  const box = sandbox(t);
  for (const name of ['status', 'preview', 'codex', 'huebox']) {
    const expected = { code: 'INVALID', message: `"${name}" means something else to huebox. Choose another name.` };
    assert.throws(() => checkNewName(name), expected);
    assert.throws(() => createTheme(box.context, name), expected);
  }
  assert.doesNotThrow(() => checkNewName('harbor'));
  assert.equal(box.exists('.huebox'), false);
});

test('names that Windows keeps for itself, or that are too long, are not for themes', (t) => {
  const box = sandbox(t);
  for (const name of ['con', 'prn', 'aux', 'nul', 'com1', 'com9', 'lpt1', 'lpt9']) {
    const expected = { code: 'INVALID', message: `"${name}" is a name Windows keeps for itself. Choose another name.` };
    assert.throws(() => createTheme(box.context, name), expected);
  }
  const long = 'a'.repeat(65);
  const expected = { code: 'INVALID', message: 'A theme name can be at most 64 characters. Choose a shorter one.' };
  assert.throws(() => createTheme(box.context, long), expected);
  assert.equal(box.exists('.huebox'), false);
  for (const name of ['console', 'com10', 'a'.repeat(64)]) assert.doesNotThrow(() => checkNewName(name), name);
});

test('huebox preview says how to change the theme it shows', async (t) => {
  const box = sandbox(t);
  save(box, 'mine');
  const printed = async (name) => {
    const child = startCli(box, 'preview', name, '--no-open');
    t.after(() => child.kill());
    let out = '';
    await new Promise((resolve, reject) => {
      child.stdout.on('data', (data) => (out += data).includes('Ctrl+C') && resolve());
      child.on('exit', () => reject(new Error(`preview stopped: ${out}`)));
    });
    return out;
  };
  const yours = await printed('mine');
  assert.ok(yours.includes(`Change its colors on the page, or save ${box.at(themeFile('mine'))}, and it updates.`), yours);
  assert.match(await printed('fathom'), /Change its colors on the page and save them as a theme of your own\./);
});
