// VS Code, Cursor and Windsurf: the list of extensions, the files each editor gets, and the color theme.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';

import { contrast } from '../lib/color.mjs';
import { getExtension, removeExtension, setExtension } from '../lib/extension-list.mjs';
import { applyTheme, getStatus, installThemes, revertTheme } from '../lib/themes.mjs';
import { generateThemeFiles } from '../scripts/build-theme.mjs';
import { palette, ROOT, sandbox } from './helpers.mjs';

const ID = 'nokeeffe.huebox-theme';
const FOLDER = `${ID}-1.0.0`;
const KEYS = [ID, '/home/me/.vscode/extensions'];
const OTHER = {
  identifier: { id: 'ms.python', uuid: 'abc' },
  version: '2.0.0',
  location: { $mid: 1, path: '/x', scheme: 'file' },
  relativeLocation: 'ms.python-2.0.0',
  metadata: { source: 'gallery', size: 4 },
};
const LAST = { identifier: { id: 'last.one' }, version: '1.0.0' };

describe('the list of extensions', () => {
  const list = (...entries) => JSON.stringify(entries);

  test('adds an entry after the others, which keep everything', () => {
    const [first, second, added] = JSON.parse(setExtension(list(OTHER, LAST), KEYS, FOLDER));
    assert.deepEqual([first, second], [OTHER, LAST]);
    assert.equal(getExtension(list(added), KEYS), FOLDER);
    assert.equal(added.version, '1.0.0');
    assert.equal(added.location.path, `/home/me/.vscode/extensions/${FOLDER}`);
    assert.deepEqual([added.metadata.pinned, added.metadata.isMachineScoped], [true, true]);
  });

  test('writes a Windows folder as the path of a file address', () => {
    const [added] = JSON.parse(setExtension('[]', [ID, 'C:\\Users\\Me Too\\.vscode\\extensions'], FOLDER));
    assert.equal(added.location.path, `/C:/Users/Me Too/.vscode/extensions/${FOLDER}`);
  });

  test('replaces its entry where it is, whatever the case of the id', () => {
    const old = { identifier: { id: ID.toUpperCase() }, relativeLocation: `${ID}-0.9.0` };
    const after = JSON.parse(setExtension(list(OTHER, old, LAST), KEYS, FOLDER));
    assert.deepEqual(after.map(({ identifier }) => identifier.id), ['ms.python', ID, 'last.one']);
    assert.equal(after[1].relativeLocation, FOLDER);
  });

  test('removes only its own entry', () => {
    const both = setExtension(list(OTHER, LAST), KEYS, FOLDER);
    assert.equal(removeExtension(both, KEYS), list(OTHER, LAST));
    const without = `${JSON.stringify([OTHER], null, 2)}\n`;
    assert.equal(removeExtension(without, KEYS), without);
  });

  test('takes a blank file as holding nothing', () => {
    assert.equal(getExtension(' \n', KEYS), undefined);
    assert.equal(JSON.parse(setExtension('', KEYS, FOLDER)).length, 1);
  });

  test('refuses a damaged list instead of writing over it', () => {
    for (const text of ['[{', '{}', '[1]', 'null', '[[]]']) {
      for (const edit of [getExtension, removeExtension]) assert.throws(() => edit(text, KEYS), /it is not/, text);
      assert.throws(() => setExtension(text, KEYS, FOLDER), /it is not/, text);
    }
  });
});

const PLATFORMS = ['win32', 'darwin', 'linux'];
const DATA = { win32: 'AppData/Roaming', darwin: 'Library/Application Support', linux: '.config' };
const SETTINGS = '{\n  // mine\n  "workbench.colorTheme": "Monokai",\n  "editor.fontSize": 14\n}\n';

const settingsOf = (platform, data = 'Code') => `${DATA[platform]}/${data}/User/settings.json`;
const extensionsOf = (home = '.vscode') => `${home}/extensions`;
const themeOf = (home) => `${extensionsOf(home)}/${FOLDER}/themes/huebox-color-theme.json`;
const listOf = (home) => `${extensionsOf(home)}/extensions.json`;

function setUp(t, platform = 'linux', { list = JSON.stringify([OTHER]), settings = SETTINGS } = {}) {
  const box = sandbox(t);
  box.context.platform = platform;
  if (settings === null) fs.mkdirSync(path.dirname(box.at(settingsOf(platform))), { recursive: true });
  else box.write(settingsOf(platform), settings);
  if (list !== null) box.write(listOf(), list);
  return box;
}

const apply = (box, theme = palette(), apps = ['vscode']) => applyTheme(box.context, { palette: theme, apps });
const revert = (box, apps = ['vscode']) => revertTheme(box.context, { apps })[0];
const colorTheme = (box, file = settingsOf(box.context.platform)) =>
  box.read(file).match(/"workbench\.colorTheme": *"([^"]*)"/)?.[1];

for (const platform of PLATFORMS) {
  test(`apply themes VS Code and revert puts everything back, on ${platform}`, (t) => {
    const box = setUp(t, platform);
    const before = box.snapshot();

    const [result] = apply(box);

    assert.equal(result.state, 'done', result.error);
    assert.equal(box.read(settingsOf(platform)), SETTINGS.replace('Monokai', 'huebox'));
    assert.equal(JSON.parse(box.read(themeOf())).name, 'Fixture');
    assert.equal(JSON.parse(box.read(`${extensionsOf()}/${FOLDER}/package.json`)).name, 'huebox-theme');
    const [other, ours] = JSON.parse(box.read(listOf()));
    assert.deepEqual(other, OTHER);
    assert.equal(ours.relativeLocation, FOLDER);
    // The setting that chooses the theme is written after all it depends on.
    assert.equal(result.changes.at(-1).path, box.at(settingsOf(platform)));

    assert.equal(revert(box).state, 'done');
    assert.deepEqual(box.snapshot(), before);
    assert.equal(box.exists(`${extensionsOf()}/${FOLDER}`), false);
  });
}

test('each editor is found in its own folders, and every build of it is themed', (t) => {
  const builds = {
    vscode: [['Code', '.vscode'], ['Code - Insiders', '.vscode-insiders']],
    cursor: [['Cursor', '.cursor']],
    windsurf: [['Devin', '.devin'], ['Windsurf', '.windsurf']],
  };
  for (const platform of PLATFORMS) {
    const box = sandbox(t);
    box.context.platform = platform;
    for (const [data] of Object.values(builds).flat()) box.write(settingsOf(platform, data), '{}\n');
    const before = box.snapshot();

    for (const [id, all] of Object.entries(builds)) {
      const [result] = apply(box, palette(), [id]);
      assert.equal(result.state, 'done', result.error);
      for (const [data, home] of all) {
        assert.ok(box.exists(themeOf(home)), `${id} on ${platform}: ${themeOf(home)}`);
        assert.equal(colorTheme(box, settingsOf(platform, data)), 'huebox');
      }
    }

    revertTheme(box.context);
    assert.deepEqual(box.snapshot(), before);
  }
});

test('data folders follow APPDATA and XDG_CONFIG_HOME', (t) => {
  for (const [platform, variable] of [['win32', 'APPDATA'], ['linux', 'XDG_CONFIG_HOME']]) {
    const box = sandbox(t);
    box.context.platform = platform;
    box.context.env[variable] = box.at('elsewhere');
    box.write('elsewhere/Cursor/User/settings.json', '{}\n');
    assert.equal(apply(box, palette(), ['cursor'])[0].state, 'done');
    assert.equal(colorTheme(box, 'elsewhere/Cursor/User/settings.json'), 'huebox');
  }
});

test('an editor that is not there is left alone, and says so when it is named', (t) => {
  const box = sandbox(t);
  assert.deepEqual(applyTheme(box.context, { palette: palette(), apps: undefined }), []);
  const [result] = apply(box);
  assert.equal(result.state, 'failed');
  assert.equal(result.error, 'VS Code was not found. Open it once so it creates its settings, then run this again.');
  assert.deepEqual(box.snapshot(), {});
});

test('a list of extensions that is not there is not made', (t) => {
  const box = setUp(t, 'linux', { list: null, settings: null });
  apply(box);
  assert.equal(box.exists(listOf()), false);
  assert.equal(colorTheme(box), 'huebox');
  revert(box);
  assert.deepEqual(box.snapshot(), {});
});

test('a list the editor wrote since loses only our entry on revert', (t) => {
  const box = setUp(t, 'linux', { list: null });
  apply(box);
  box.write(listOf(), setExtension(JSON.stringify([OTHER]), [ID, box.at(extensionsOf())], FOLDER));

  const result = revert(box);

  assert.deepEqual(result.notes, []);
  assert.equal(box.read(listOf()), JSON.stringify([OTHER]));
});

test('revert keeps what the user did in the editor, without a note about the list', (t) => {
  for (const isUninstalled of [true, false]) {
    const box = setUp(t);
    apply(box);
    if (isUninstalled) box.write(listOf(), JSON.stringify([OTHER, LAST]));
    box.write(settingsOf('linux'), box.read(settingsOf('linux')).replace('"huebox"', '"Abyss"'));

    const { notes } = revert(box);

    assert.equal(colorTheme(box), 'Abyss');
    assert.equal(box.read(listOf()), JSON.stringify(isUninstalled ? [OTHER, LAST] : [OTHER]));
    assert.deepEqual(notes.map((note) => note.startsWith(`Kept the theme set in ${box.at(settingsOf('linux'))}`)), [true]);
  }
});

test('another theme changes only the theme file', (t) => {
  const box = setUp(t);
  const before = box.snapshot();
  apply(box);

  const [result] = apply(box, palette('second', 'Second'));

  assert.deepEqual(result.changes, [{ action: 'update', path: box.at(themeOf()) }]);
  assert.equal(JSON.parse(box.read(themeOf())).name, 'Second');
  assert.equal(result.needsChoice, false);
  revert(box);
  assert.deepEqual(box.snapshot(), before);
});

test('a folder of ours that holds something else stays', (t) => {
  const box = setUp(t);
  apply(box);
  box.write(`${extensionsOf()}/${FOLDER}/themes/mine.txt`, 'mine');

  revert(box);

  assert.equal(box.read(`${extensionsOf()}/${FOLDER}/themes/mine.txt`), 'mine');
  assert.equal(box.exists(themeOf()), false);
  assert.equal(box.exists(`${extensionsOf()}/${FOLDER}/package.json`), false);
});

test('a damaged list of extensions fails the editor and changes nothing', (t) => {
  const box = setUp(t, 'linux', { list: '[{' });
  const before = box.snapshot();
  const [result] = apply(box);
  assert.equal(result.state, 'failed');
  assert.match(result.error, /Could not edit .*extensions\.json: it is not valid JSON\. Nothing was changed\./);
  assert.deepEqual(box.snapshot(), before);
});

test('an editor takes one theme at a time', (t) => {
  const box = setUp(t);
  const [result] = installThemes(box.context, { palettes: [palette()], apps: ['vscode'] });
  assert.equal(result.error, 'VS Code takes one theme at a time. Use huebox apply vscode --theme <name>.');
});

test('status shows the applied theme while the editor is set to it', (t) => {
  const box = setUp(t);
  apply(box);
  const status = () => getStatus(box.context).find(({ id }) => id === 'vscode');
  assert.deepEqual([status().theme, status().active, status().current], ['fixture', true, 'huebox']);

  box.write(settingsOf('linux'), box.read(settingsOf('linux')).replace('"huebox"', '"Abyss"'));
  assert.deepEqual([status().theme, status().active, status().current], ['fixture', false, 'Abyss']);
});

test('an editor that follows the light or dark mode of the system is told what to do', (t) => {
  const notes = (auto) => {
    const box = setUp(t, 'linux', { settings: `{ "window.autoDetectColorScheme": ${auto} }\n` });
    return apply(box)[0].notes;
  };
  assert.equal(notes(false).length, 1);
  assert.match(notes(true)[1], /^VS Code follows the light or dark mode of your system\. .*Preferences: Color Theme/);
});

const packageOf = () => `${extensionsOf()}/${FOLDER}/package.json`;

// What VS Code does to the manifest of an installed extension while it is open.
function rewriteAsVsCode(box) {
  const manifest = JSON.parse(box.read(packageOf()));
  manifest.__metadata = { ...manifest.__metadata, size: 1234 };
  box.write(packageOf(), JSON.stringify(manifest, null, '\t'));
}

for (const isAppliedAgain of [true, false]) {
  const when = isAppliedAgain ? 'before another apply' : 'after the apply';
  test(`revert removes the manifest VS Code rewrote ${when}`, (t) => {
    const box = setUp(t);
    const before = box.snapshot();
    apply(box);
    rewriteAsVsCode(box);
    if (isAppliedAgain) apply(box, palette('second', 'Second'));

    const result = revert(box);

    assert.deepEqual(result.notes, []);
    assert.equal(box.exists(`${extensionsOf()}/${FOLDER}`), false);
    assert.deepEqual(box.snapshot(), before);
  });
}

test('a record that kept a manifest from before still ends in deleting it', (t) => {
  const box = setUp(t);
  const before = box.snapshot();
  apply(box);
  const state = JSON.parse(box.read('.huebox/state.json'));
  for (const file of state.apps.vscode.files) file.before = 'what VS Code wrote';
  box.write('.huebox/state.json', JSON.stringify(state));

  revert(box);

  assert.deepEqual(box.snapshot(), before);
});

const obsoleteOf = () => `${extensionsOf()}/.obsolete`;

test('applying takes our folder off the list of what VS Code is about to delete', (t) => {
  const box = setUp(t);
  box.write(obsoleteOf(), JSON.stringify({ 'ms.python-1.0.0': true, [FOLDER]: true }));

  const dry = applyTheme(box.context, { palette: palette(), apps: ['vscode'], dryRun: true })[0];
  assert.ok(dry.changes.some((change) => change.path === box.at(obsoleteOf())));
  assert.match(box.read(obsoleteOf()), /huebox/);

  const [result] = apply(box);

  assert.equal(result.state, 'done', result.error);
  assert.equal(box.read(obsoleteOf()), '{"ms.python-1.0.0":true}');
  const paths = result.changes.map((change) => change.path);
  assert.ok(paths.indexOf(box.at(obsoleteOf())) < paths.indexOf(box.at(listOf())));

  // There is nothing to bring back: the editor deletes what it lists there.
  revert(box);
  assert.equal(box.read(obsoleteOf()), '{"ms.python-1.0.0":true}');
});

test('a list of what to delete that does not name us, or cannot be read, is left alone', (t) => {
  for (const text of ['{"ms.python-1.0.0":true}', '{ broken', '[1]', Buffer.from([0xff, 0xfe, 0x00])]) {
    const box = setUp(t);
    box.write(obsoleteOf(), text);
    const bytes = fs.readFileSync(box.at(obsoleteOf()));

    const [result] = apply(box);

    assert.equal(result.state, 'done', result.error);
    assert.deepEqual(fs.readFileSync(box.at(obsoleteOf())), bytes);
  }
});

test('what is already set to huebox without a record is removed on revert, not put back', (t) => {
  const box = setUp(t);
  apply(box);
  // As after Settings Sync or a deleted ~/.huebox: the editor is set up, and huebox knows nothing of it.
  fs.rmSync(box.at('.huebox'), { recursive: true });

  apply(box);
  assert.deepEqual(revert(box).notes, []);

  assert.equal(box.read(settingsOf('linux')), SETTINGS.replace('  "workbench.colorTheme": "Monokai",\n', ''));
  assert.equal(box.read(listOf()), JSON.stringify([OTHER]));
  assert.equal(box.exists(`${extensionsOf()}/${FOLDER}`), false);
});

test('the record still knows the theme from before when huebox finds its own name', (t) => {
  const box = setUp(t);
  const before = box.snapshot();
  apply(box);
  apply(box, palette('second', 'Second'));
  revert(box);
  assert.deepEqual(box.snapshot(), before);
});

test('revert names the light and dark theme settings that still say huebox, and leaves them', (t) => {
  const box = setUp(t, 'linux', { settings: '{ "workbench.preferredDarkColorTheme": "Abyss" }\n' });
  apply(box);
  const chosen = box
    .read(settingsOf('linux'))
    .replace('"Abyss"', '"huebox", "workbench.preferredLightColorTheme": "huebox"');
  box.write(settingsOf('linux'), chosen);

  const [dry] = revertTheme(box.context, { apps: ['vscode'], dryRun: true });
  const { notes } = revert(box);

  const file = box.at(settingsOf('linux'));
  const still = (key) => `workbench.${key} in ${file} still says huebox, which was removed. Choose another theme there.`;
  assert.deepEqual(notes, [still('preferredDarkColorTheme'), still('preferredLightColorTheme')]);
  assert.deepEqual(dry.notes, notes);
  assert.match(box.read(settingsOf('linux')), /"workbench\.preferredDarkColorTheme": "huebox"/);
});

/** Moves our extension folder away and leaves a link to it, as someone working on a theme of their own might. */
function linkFolder(box) {
  const folder = box.at(`${extensionsOf()}/${FOLDER}`);
  box.write('mine/package.json', 'mine');
  box.write('mine/themes/huebox-color-theme.json', 'my theme');
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(folder), { recursive: true });
  // A junction on Windows, which needs no extra rights; the word is ignored elsewhere.
  fs.symlinkSync(box.at('mine'), folder, 'junction');
  return folder;
}

test('an extension folder that is a link is neither written through nor deleted through', (t) => {
  const box = setUp(t);
  const folder = linkFolder(box);
  const before = box.snapshot();

  for (const dryRun of [true, false]) {
    const [result] = applyTheme(box.context, { palette: palette(), apps: ['vscode'], dryRun });
    assert.equal(result.state, 'failed');
    assert.equal(result.error, `${folder} is a link, so huebox does not write there. Remove the link, then run this again.`);
  }
  assert.deepEqual(box.snapshot(), before);
});

test('revert leaves an extension folder that became a link, and says so', (t) => {
  const box = setUp(t);
  apply(box);
  const folder = linkFolder(box);

  const result = revert(box);

  assert.equal(result.state, 'done', result.error);
  assert.deepEqual(result.notes, [`Left ${folder} as it is, because it is a link.`]);
  assert.ok(fs.lstatSync(folder).isSymbolicLink());
  assert.equal(box.read('mine/package.json'), 'mine');
  assert.equal(box.read('mine/themes/huebox-color-theme.json'), 'my theme');
  assert.equal(box.read(settingsOf('linux')), SETTINGS);
  assert.equal(box.read(listOf()), JSON.stringify([OTHER]));
});

test('a linked extensions folder is fine', (t) => {
  const box = setUp(t, 'linux', { list: null });
  // Some Windows setups refuse to make a folder through a junction, so those are there already.
  fs.mkdirSync(box.at(`dotfiles/${FOLDER}/themes`), { recursive: true });
  fs.mkdirSync(box.at('.vscode'));
  fs.symlinkSync(box.at('dotfiles'), box.at(extensionsOf()), 'junction');

  const [result] = apply(box);
  assert.equal(result.state, 'done', result.error);
  assert.ok(box.exists(`dotfiles/${FOLDER}/package.json`));
});

test('the manifest keeps an open VS Code from replacing our pinned entry', () => {
  // VS Code adds a folder it sees appear to its list itself, unless the manifest there has a time of install.
  const { __metadata } = JSON.parse(generateThemeFiles(palette())['vscode/package.json']);
  assert.equal(typeof __metadata.installedTimestamp, 'number');
  assert.deepEqual([__metadata.pinned, __metadata.isMachineScoped], [true, true]);

  const [entry] = JSON.parse(setExtension('[]', KEYS, FOLDER));
  assert.deepEqual(entry.metadata, { pinned: true, isMachineScoped: true, source: 'vsix' });
});

const COLOR_RE = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;
const BUILT_IN = fs.readdirSync(path.join(ROOT, 'themes')).map((file) => path.basename(file, '.json'));
const READABLE = [
  ['editor.foreground', 'editor.background'],
  ['sideBar.foreground', 'sideBar.background'],
  ['tab.activeForeground', 'tab.activeBackground'],
  ['tab.inactiveForeground', 'tab.inactiveBackground'],
  ['statusBar.foreground', 'statusBar.background'],
  ['statusBarItem.errorForeground', 'statusBarItem.errorBackground'],
  ['button.foreground', 'button.background'],
  ['button.foreground', 'button.hoverBackground'],
  ['badge.foreground', 'badge.background'],
  ['list.activeSelectionForeground', 'list.activeSelectionBackground'],
  ['input.foreground', 'input.background'],
  ['terminal.foreground', 'terminal.background'],
];

for (const name of BUILT_IN) {
  test(`the editor theme of ${name} is made of real colors, readable, with the terminal of Windows Terminal`, () => {
    const files = generateThemeFiles(palette(name, name));
    const input = JSON.parse(fs.readFileSync(path.join(ROOT, `themes/${name}.json`), 'utf8'));
    const generated = generateThemeFiles(input);
    const theme = JSON.parse(generated[`vscode/${name}-color-theme.json`]);
    const { colors, tokenColors, semanticTokenColors } = theme;

    const all = [
      ...Object.values(colors),
      ...tokenColors.map(({ settings }) => settings.foreground).filter(Boolean),
      ...Object.values(semanticTokenColors),
    ];
    for (const color of all) assert.match(color, COLOR_RE);

    for (const [text, background] of READABLE) {
      assert.ok(contrast(colors[text], colors[background]) >= 4.5, `${text} on ${background} in ${name}`);
    }

    const [scheme] = JSON.parse(generated[`windows-terminal/${name}.json`]).schemes;
    const expected = {
      'terminal.background': scheme.background,
      'terminal.foreground': scheme.foreground,
      'terminalCursor.foreground': scheme.cursorColor,
      'terminal.selectionBackground': scheme.selectionBackground,
    };
    for (const color of ['black', 'red', 'green', 'yellow', 'blue', 'purple', 'cyan', 'white']) {
      const title = (color === 'purple' ? 'magenta' : color).replace(/^./, (first) => first.toUpperCase());
      expected[`terminal.ansi${title}`] = scheme[color];
      expected[`terminal.ansiBright${title}`] = scheme[`bright${color.replace(/^./, (first) => first.toUpperCase())}`];
    }
    assert.equal(Object.keys(expected).length, 20);
    for (const [id, color] of Object.entries(expected)) assert.equal(colors[id], color, id);

    // The same for every theme: the editor keeps a copy of the manifest.
    assert.equal(generated['vscode/package.json'], files['vscode/package.json']);
  });
}
