// Whatever a settings file holds, apply and then revert leave it byte for byte as it was. This goes over
// every app that has a plan, so one added later is covered without being listed here.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { APPS } from '../lib/apps.mjs';
import { applyTheme, revertTheme } from '../lib/themes.mjs';
import { generateThemeFiles } from '../scripts/build-theme.mjs';
import { palette, sandbox } from './helpers.mjs';

const PLATFORMS = ['linux', 'darwin', 'win32'];

const lines = (...all) => `${all.join('\n')}\n`;
const crlf = (text) => text.replaceAll('\n', '\r\n');

/** The shapes every format has, around some content of its own that ends with one newline. */
function shapes(content, comment) {
  return {
    'an empty file': '',
    'a blank first line': `\n${content}`,
    ...(comment && { 'a comment first': `${comment}\n${content}` }),
    'no final newline': content.trimEnd(),
    'blank lines at the end': `${content}\n\n\n`,
    'CRLF line ends': crlf(content),
    'CRLF and no final newline': crlf(content).trimEnd(),
  };
}

/** `value` under the nested `keys`, as JSON text laid out like a hand-written file. */
const nested = (keys, value) => keys.reduceRight((inner, key) => ({ [key]: inner }), value);
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

/*
 * Awkward but valid starting texts for each `format` a setting can have, made for the keys the app sets.
 * A new format needs an entry here.
 */
const STARTING_TEXTS = {
  json(keys) {
    const key = JSON.stringify(keys.at(-1));
    // The key set by hand, at whatever depth the app has it.
    const set = keys.slice(0, -1).reduceRight(
      (inner, name) => `{\n  ${JSON.stringify(name)}:${inner}}`,
      `{\n\t${key}   :"mine"    , // why\n  "other": 1\n}`,
    );
    return {
      ...shapes('{\n  "other": 1\n}\n', '// mine'),
      'an empty object': '{}\n',
      'an empty object over two lines': '{\n}\n',
      'all on one line': '{"other": 1}\n',
      'a byte order mark': '\uFEFF{\n  "other": 1\n}\n',
      'a trailing comma and comment': '{\n  "other": 1, // note\n}\n',
      'a block comment before the end': '{\n  "other": 1\n  /* last */\n}\n',
      'its section first, without the key': json({ ...nested(keys.slice(0, -1), { sibling: true }), other: 1 }),
      'its section empty': json({ ...nested(keys.slice(0, -1), {}), other: 1 }),
      'the same key in another section': json({ elsewhere: { [keys.at(-1)]: 'theirs' } }),
      'the key already set': `${set}\n`,
    };
  },
  pi(keys) {
    const key = keys.at(-1);
    return {
      ...STARTING_TEXTS.json(keys),
      // Not "light/huebox", which apply rightly leaves as it is.
      'a light and dark pair': json({ [key]: 'huebox/dark' }),
      'a light and dark pair with another theme': json({ [key]: 'light/fixture' }),
    };
  },
  toml(keys) {
    const key = keys.at(-1);
    const section = keys.slice(0, -1).join('.');
    const anywhere = {
      ...shapes(lines('other = 1'), '# mine'),
      'a blank line, then a section': lines('', '[later]', 'other = 1'),
      'the same key in another section': lines('[elsewhere]', `${key} = "theirs"`),
    };
    // A key at the top of the file, in front of every section.
    if (!section) return { ...anywhere, 'the key already set': lines(`   ${key}   =   "mine"    # why`, '', '[later]', 'other = 1') };
    return {
      ...anywhere,
      'its section first, without the key': lines(`[${section}]`, 'sibling = true', '', '[later]', 'other = 1'),
      'a blank line under its section': lines(`[${section}]`, '', 'sibling = true'),
      'its section last and no final newline': `other = 1\n\n[${section}]`,
      'its section written with dots': lines(`${section}.sibling = true`),
      'the key already set': lines(`[${section}]`, `   ${key}   =   "mine"    # why`, 'sibling = true'),
    };
  },
  ghostty([key]) {
    return {
      ...shapes(lines('font-size = 12'), '# mine'),
      'a similar key': lines(`window-${key} = dark`),
      'a byte order mark': `\uFEFF${lines('font-size = 12')}`,
      'the key already set': lines(`  ${key}   =    mine   `, 'font-size = 12'),
      'the key set twice': lines(`${key} = first`, `${key} = "second"`),
    };
  },
  // huebox's own block already there is not a case: it is huebox's, so revert takes it out.
  profile() {
    return {
      ...shapes(lines('Set-Alias ll ls'), '# mine'),
      'a byte order mark': `\uFEFF${lines('Set-Alias ll ls')}`,
      'only blank lines': '\n\n',
    };
  },
  extensions() {
    const other = { identifier: { id: 'someone.else' }, version: '1.0.0', relativeLocation: 'someone.else-1.0.0' };
    const pretty = json([other]);
    return {
      ...shapes(pretty),
      'an empty list': '[]',
      'a list as VS Code writes it': JSON.stringify([other]),
    };
  },
};

// Cases that fail today, as "app: starting text". Each is a bug to fix, after which its line goes.
const KNOWN = new Set([]);

const SHELLS = { powershell: 'shells/windows.ps1', pwsh: 'shells/seven.ps1' };

/** A home folder in which every app looks installed, as far as its plan needs. */
function installed(t, platform) {
  const box = sandbox(t, {
    run: (file) => {
      const profile = box.at(SHELLS[path.basename(file, '.exe')] ?? 'shells/other.ps1');
      const answer = JSON.stringify({ profile, policy: 'RemoteSigned' });
      return { status: 0, stdout: Buffer.from(answer, 'utf8').toString('base64') };
    },
  });
  box.context.platform = platform;
  box.context.env.PATH = box.at('bin');
  for (const name of Object.keys(SHELLS)) box.write(`bin/${name}${platform === 'win32' ? '.exe' : ''}`, '');
  for (const dir of ['AppData/Roaming', 'Library/Application Support', '.config']) {
    fs.mkdirSync(box.at(`${dir}/Code/User`), { recursive: true });
  }
  box.write('AppData/Local/Microsoft/Windows Terminal/settings.json', '{}\n');
  return box;
}

const themeOf = (name, displayName, accent) => {
  const base = palette(name, displayName);
  return accent ? { ...base, colors: { ...base.colors, accent } } : base;
};
const FIRST = themeOf('fixture', 'Fixture');
const SECOND = themeOf('second', 'Second', '#33AAFF');

/** The settings the app plans on this platform, as paths in the home folder, or undefined if it is not for it. */
function plannedSettings(t, app, platform) {
  const box = installed(t, platform);
  let plan;
  try {
    plan = app.plan(box.context, { palette: FIRST, files: generateThemeFiles(FIRST), slug: FIRST.name });
  } catch (error) {
    if (/ is only for /.test(error.message)) return undefined;
    assert.fail(`${app.id} on ${platform}: "${error.message}". Make it look installed in installed() in this file.`);
  }
  assert.equal(plan.skipped, undefined, `${app.id} on ${platform} skipped itself; see installed() in this file`);
  return (plan.settings ?? []).map(({ path: file, format, keys, value, initial }) => {
    assert.ok(
      Object.hasOwn(STARTING_TEXTS, format),
      `${app.id}: no starting texts for the format "${format}". Add them to STARTING_TEXTS in tests/exact-revert.test.mjs.`,
    );
    // The same edit of the same text is made wherever this matches, whatever the file is called.
    const edit = JSON.stringify([format, keys, value, initial]).replaceAll(JSON.stringify(box.context.home).slice(1, -1), '~');
    return { file: path.relative(box.context.home, file), format, keys, edit };
  });
}

/** How many blank lines the text starts with, and has in all. */
function blankLines(text) {
  const all = text.split('\n').slice(0, -1).map((line) => line.trim() === '');
  return { leading: `${all.indexOf(false)}`, total: all.filter(Boolean).length };
}

/**
 * What went wrong applying the themes over `text` and reverting, or nothing. With `isEdited`, a line is
 * added in between: revert then has to take its own change out, and need only leave the blank lines be.
 */
function roundTrip(t, app, platform, file, text, themes, isEdited = false) {
  const box = installed(t, platform);
  if (file !== undefined) box.write(file, text);
  const before = box.snapshot();
  let applied = false;
  for (const theme of themes) {
    const [result] = applyTheme(box.context, { palette: theme, apps: [app.id] });
    if (result.state === 'done') {
      applied = true;
      if (file !== undefined && box.read(file) === text) return { problem: 'apply did not change the file' };
    } else if (!result.error) {
      return { problem: `apply ended as ${result.state}: ${result.notes.join(' ')}` };
    } else if (!applied) {
      const isUntouched = JSON.stringify(box.snapshot()) === JSON.stringify(before);
      return isUntouched ? { refused: result.error } : { problem: `refused, but changed files: ${result.error}` };
    } else {
      return { problem: `the second theme was refused: ${result.error}` };
    }
  }
  if (isEdited) fs.appendFileSync(box.at(file), '\n');
  const [result] = revertTheme(box.context, { apps: [app.id] });
  if (result.state !== 'done') return { problem: `revert ended as ${result.state}: ${result.error}` };
  const after = box.snapshot();
  if (isEdited) {
    const [had, has] = [blankLines(`${text}\n`), blankLines(box.read(file))];
    const isKept = has.leading === had.leading && has.total >= had.total;
    return isKept ? {} : { problem: `blank lines were lost, leaving ${JSON.stringify(box.read(file))}` };
  }
  const differs = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (name) => before[name] !== after[name],
  );
  const show = (value) => (value === undefined ? 'no file' : JSON.stringify(value));
  const problem = differs.map((name) => `${name} was ${show(before[name])}, is ${show(after[name])}`).join('; ');
  return problem ? { problem } : {};
}

for (const app of APPS.filter(({ plan }) => plan)) {
  test(`${app.label} settings are byte for byte the same after apply and revert`, (t) => {
    const failures = [];
    const checked = new Set();
    let platforms = 0;
    for (const platform of PLATFORMS) {
      const settings = plannedSettings(t, app, platform);
      if (settings === undefined) continue;
      platforms += 1;
      // An app may have only theme files, which revert has to take away all the same.
      for (const { file, format, keys, edit } of settings.length ? settings : [{}]) {
        // Once for each edit: another platform or file with the very same one would only take longer.
        if (checked.has(edit)) continue;
        checked.add(edit);
        const texts = file === undefined ? { 'no settings': '' } : STARTING_TEXTS[format](keys);
        let applied = 0;
        for (const [name, text] of Object.entries(texts)) {
          if (KNOWN.has(`${app.id}: ${name}`)) continue;
          const runs = [{ count: 'one theme', themes: [FIRST] }, { count: 'two themes', themes: [FIRST, SECOND] }];
          // extensions.json is written back the way VS Code writes it, on one line.
          if (format !== 'extensions' && /(^|\n)\r?\n/.test(text)) {
            runs.push({ count: 'edited after apply', themes: [FIRST], isEdited: true });
          }
          for (const { count, themes, isEdited } of runs) {
            const { problem, refused } = roundTrip(t, app, platform, file, text, themes, isEdited);
            if (problem) {
              failures.push(`${app.id} on ${platform}, ${file}, ${name} (${JSON.stringify(text)}), ${count}: ${problem}`);
            } else if (!refused) applied += 1;
          }
        }
        // Refusing everything would otherwise pass.
        assert.ok(applied > 0, `${app.id} on ${platform} refused every starting text for ${file}`);
      }
    }
    assert.ok(platforms > 0, `${app.id} was not checked on any platform`);
    assert.equal(failures.length, 0, failures.join('\n'));
  });
}
