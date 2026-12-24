// The user documentation has to match what huebox does. These tests read the docs for names, paths,
// commands and links, not for wording, so that a sentence can be rewritten freely.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { APPS, isAppName } from '../lib/apps.mjs';
import { COMMANDS, FLAGS, parseArgs, VALUES } from '../lib/args.mjs';
import { applyTheme } from '../lib/themes.mjs';
import { cli, palette, ROOT, sandbox } from './helpers.mjs';

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').replaceAll('\r\n', '\n');
const manifest = JSON.parse(read('package.json'));
const USER_DOCS = ['README.md', 'docs/install-by-hand.md'];

const gitFiles = (...args) =>
  execFileSync('git', ['ls-files', '-z', ...args], { cwd: ROOT, encoding: 'utf8' })
    .split('\0')
    // A file that was deleted and not yet committed is still listed.
    .filter((file) => file && fs.existsSync(path.join(ROOT, file)));
const TRACKED = new Set(gitFiles());
const MARKDOWN = [...TRACKED].filter((file) => file.endsWith('.md'));
const foldersOf = (files) => {
  const folders = new Set(['.']);
  for (const file of files) {
    for (let dir = path.posix.dirname(file); dir !== '.'; dir = path.posix.dirname(dir)) folders.add(dir);
  }
  return folders;
};
const TRACKED_FOLDERS = foldersOf(TRACKED);

/** A markdown text as its fenced blocks, and the lines outside them. */
function splitMarkdown(text) {
  const prose = [];
  const fences = [];
  let open;
  for (const line of text.split('\n')) {
    const mark = /^\s*(`{3,}|~{3,})\s*([\w-]*)/.exec(line);
    if (!open && mark) open = { mark: mark[1], language: mark[2], lines: [] };
    else if (open && mark && mark[1].startsWith(open.mark) && mark[2] === '') {
      fences.push(open);
      open = undefined;
    } else if (open) open.lines.push(line);
    else prose.push(line);
  }
  return { prose, fences };
}

const codeSpans = (lines) => lines.flatMap((line) => [...line.matchAll(/(`+)(.+?)\1/g)].map((match) => match[2].trim()));
/** Every piece of code: the lines of the fences and the spans in the text. */
function codeOf(text) {
  const { prose, fences } = splitMarkdown(text);
  return [...fences.flatMap(({ lines }) => lines.map((line) => line.trim())), ...codeSpans(prose)];
}

const nothing = (problems) => assert.deepEqual(problems, [], `\n${problems.join('\n')}\n`);

/** The lines of one section of the help, up to the next empty line. */
function helpSection(help, title) {
  const lines = help.replaceAll('\r\n', '\n').split('\n');
  const start = lines.indexOf(`${title}:`);
  assert.notEqual(start, -1, `huebox --help has no ${title}: section`);
  const end = lines.indexOf('', start);
  return lines.slice(start + 1, end === -1 ? undefined : end);
}

test('huebox --help lists every command and every option', (t) => {
  const result = cli(sandbox(t), '--help');
  assert.equal(result.status, 0, result.stderr);
  const commands = helpSection(result.stdout, 'Commands').map((line) => /^ {2}([a-z][\w-]*)/.exec(line)?.[1]).filter(Boolean);
  // The names are what comes before the two spaces in front of the description.
  const options = helpSection(result.stdout, 'Options').flatMap(
    (line) => line.trim().split(/ {2,}/)[0].match(/(?<![\w-])--?[a-z][\w-]*/g) ?? [],
  );
  assert.deepEqual(commands.sort(), Object.keys(COMMANDS).sort(), 'the Commands section of huebox --help differs from COMMANDS');
  assert.deepEqual(
    options.sort(),
    [...Object.keys(FLAGS), ...Object.keys(VALUES)].sort(),
    'the Options section of huebox --help differs from the options in lib/args.mjs',
  );
});

test('the README commands table has exactly the commands there are', () => {
  const readme = read('README.md');
  const start = readme.indexOf('\n## commands');
  assert.notEqual(start, -1, 'README.md has no "## commands" section');
  const section = readme.slice(start + 1).split(/\n##+ /)[0];
  const named = [...section.matchAll(/^\| *`huebox(?: +([^`\s]+))?[^`]*` *\|/gm)]
    .map((match) => match[1])
    // Bare `huebox` and `huebox <theme>` are not commands of their own.
    .filter((word) => word !== undefined && word !== '<theme>');
  assert.deepEqual(named.sort(), Object.keys(COMMANDS).sort(), 'README.md: the commands table differs from COMMANDS');
});

const THEMES = fs.readdirSync(path.join(ROOT, 'themes')).map((file) => path.basename(file, '.json'));
// The theme the README has the reader make.
const EXAMPLE_THEME = 'harbor-night';
const PLACEHOLDER = '<placeholder>';

/** What is wrong with a `huebox ...` line from the docs, or undefined when it would be accepted. */
function commandProblem(line) {
  const words = line
    .replace(/\s+#.*$/, '')
    .replace(/^(npx @nokeeffe\/huebox|huebox)/, '')
    // An optional option is still checked; an optional word such as [apps] stands for anything.
    .replace(/\[(-[^\]]*)\]/g, '$1')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/<[^>]*>/g, PLACEHOLDER)
    .split(/\s+/)
    .filter(Boolean);
  let options;
  try {
    options = parseArgs(words);
  } catch (error) {
    return error.message;
  }
  const { command: first, given, args } = options;
  if (first === undefined && given.length === 0) return undefined;
  const isCommand = Object.hasOwn(COMMANDS, first ?? '');
  const command = isCommand ? first : 'apply';
  const misplaced = given.find((option) => !COMMANDS[command].includes(option));
  if (misplaced) return `${misplaced} does not work with ${command}`;
  const isTheme = (word) => THEMES.includes(word) || word === EXAMPLE_THEME;
  const named = options.themeNames.find((name) => name !== PLACEHOLDER && !isTheme(name));
  if (named) return `there is no theme called ${named}`;
  // Without a command, the first word is a theme, or an app when --theme or --palette names the theme.
  const rest = isCommand || first === undefined ? args : [first, ...args];
  const takes = {
    new: () => true,
    status: () => false,
    list: () => false,
    revert: isAppName,
    preview: isTheme,
  }[command] ?? ((word) => isAppName(word) || isTheme(word));
  const unknown = rest.find((word) => word !== PLACEHOLDER && !takes(word));
  return unknown && `${command} does not know the word ${unknown}`;
}

for (const doc of USER_DOCS) {
  test(`every huebox command in ${doc} is one huebox accepts`, () => {
    const lines = codeOf(read(doc)).filter((line) => /^(npx @nokeeffe\/huebox|huebox)(\s|$)/.test(line));
    assert.ok(lines.length > 0, `${doc} shows no huebox command, so this test checks nothing`);
    nothing(lines.filter(commandProblem).map((line) => `${doc}: \`${line}\`: ${commandProblem(line)}`));
  });
}

/** The anchor GitHub gives a heading, without the number added to a repeated one. */
const slug = (heading) =>
  heading
    .replace(/<[^>]*>/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replaceAll(' ', '-');

function anchorsIn(text) {
  const { prose } = splitMarkdown(text);
  const anchors = new Set();
  const seen = new Map();
  for (const line of prose) {
    const heading = /^ {0,3}#{1,6}\s+(.*?)(?:\s+#+)?\s*$/.exec(line) ?? /<h[1-6][^>]*>(.*?)<\/h[1-6]>/.exec(line);
    if (heading) {
      const base = slug(heading[1]);
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      anchors.add(count ? `${base}-${count}` : base);
    }
    for (const [, id] of line.matchAll(/<a\s[^>]*?\b(?:id|name)="([^"]+)"/g)) anchors.add(id);
  }
  return anchors;
}

function linksIn(text) {
  const prose = splitMarkdown(text).prose.map((line) => line.replace(/(`+).+?\1/g, 'code'));
  const patterns = [/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, /\b(?:href|src)="([^"]+)"/g, /^ {0,3}\[[^\]^]+\]:\s*<?([^\s>]+)/g];
  return prose.flatMap((line) => patterns.flatMap((pattern) => [...line.matchAll(pattern)].map((match) => match[1])));
}

test('every relative link and anchor in the markdown files leads somewhere', () => {
  // Also files not added yet, so that a link to a new one works. The case has to match, as it does on GitHub.
  const files = new Set([...TRACKED, ...gitFiles('--others', '--exclude-standard')]);
  const folders = foldersOf(files);
  const problems = [];
  for (const doc of MARKDOWN) {
    for (const link of linksIn(read(doc))) {
      // External links are not fetched.
      if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(link)) continue;
      const [location, anchor] = link.split('#');
      const file = decodeURIComponent(location.split('?')[0]);
      let target = doc;
      if (file) {
        const from = file.startsWith('/') ? '.' : path.posix.dirname(doc);
        target = path.posix.join(from, file).replace(/\/$/, '') || '.';
      }
      if (!files.has(target) && !folders.has(target)) {
        problems.push(`${doc}: the link ${link} points at ${target}, which is not there`);
      } else if (anchor && target.endsWith('.md')) {
        const anchors = anchorsIn(read(target));
        const name = decodeURIComponent(anchor);
        // GitHub puts user-content- before every id, and takes the name with or without it.
        if (!anchors.has(name) && !anchors.has(name.replace(/^user-content-/, ''))) {
          problems.push(`${doc}: the link ${link} names the anchor #${name}, which ${target} does not have`);
        }
      }
    }
  }
  nothing(problems);
});

const REPO_URL = /https:\/\/(?:raw\.githubusercontent\.com\/nikitao13\/huebox\/main|github\.com\/nikitao13\/huebox\/(blob|tree)\/main)\/([^\s"'`<>()[\]|\\]*)/g;

/** Each address of a file or folder of this repository in a text, including ones put together in a shell. */
function repoPaths(text) {
  const clean = (file) => file.split(/[?#]/)[0].replace(/[.,;:!]+$/, '').replace(/\/$/, '');
  const found = [];
  let rest = text;
  for (const { lines } of splitMarkdown(text).fences) {
    let block = lines.join('\n');
    rest = rest.replace(block, '');
    // `raw=https://...` in a shell and `$raw = "https://..."` in PowerShell, then `$raw/file`.
    const assignment = /^[ \t]*\$?(\w+)[ \t]*=[ \t]*["']?(https:\/\/[^\s"']+)["']?[ \t]*$/gm;
    for (const [line, name, value] of [...block.matchAll(assignment)]) {
      const base = [...value.matchAll(REPO_URL)][0];
      if (!base) continue;
      found.push({ file: clean(base[2]), isFolder: true });
      block = block.replace(line, '').replace(new RegExp(`\\$\\{?${name}\\b\\}?`, 'g'), value.replace(/\/$/, ''));
    }
    rest += `\n${block}`;
  }
  for (const [, kind, file] of rest.matchAll(REPO_URL)) found.push({ file: clean(file), isFolder: kind === 'tree' });
  return found;
}

test('every address of a file of this repository in the markdown files is of a file that is tracked', () => {
  const problems = MARKDOWN.flatMap((doc) =>
    repoPaths(read(doc))
      .filter(({ file, isFolder }) => !(isFolder ? TRACKED_FOLDERS : TRACKED).has(file))
      .map(({ file, isFolder }) => `${doc}: no tracked ${isFolder ? 'folder' : 'file'} ${file} for its GitHub address`),
  );
  nothing(problems);
});

test('the README names the Node.js version package.json asks for', () => {
  const needed = /^>=(\d+)$/.exec(manifest.engines.node)?.[1];
  assert.ok(needed, `package.json engines.node is ${manifest.engines.node}; this test expects the form >=22`);
  const named = [...read('README.md').matchAll(/\bNode(?:\.js)?(?:\]\([^)]*\))?\s+v?(\d+)/g)].map((match) => match[1]);
  assert.ok(named.length > 0, 'README.md does not say which Node.js version is needed');
  assert.deepEqual([...new Set(named)], [needed], `README.md: the Node.js version differs from engines.node ${manifest.engines.node}`);
});

test('the docs run and install the package by the name in package.json', () => {
  const command = /\b(npx|npm (?:install|i) (?:-g|--global))\s+((?:-\S+\s+)*)([^\s-]\S*)/g;
  const found = MARKDOWN.flatMap((doc) =>
    codeOf(read(doc)).flatMap((line) =>
      [...line.matchAll(command)].map(([, how, , target]) => ({ doc, how, target })),
    ),
  ).filter(({ target }) => target.includes('huebox'));
  for (const how of ['npx', 'npm']) {
    assert.ok(
      found.some((entry) => entry.doc === 'README.md' && entry.how.startsWith(how)),
      `README.md no longer shows how to use the package with ${how}`,
    );
  }
  nothing(
    found
      .filter(({ target }) => target.replace(/(?<=.)@[^/@]*$/, '') !== manifest.name)
      .map(({ doc, how, target }) => `${doc}: \`${how} ${target}\` should name ${manifest.name}`),
  );
});

/*
 * Install by hand. huebox is run on an empty home folder, and the doc has to name the places it wrote to.
 * The doc installs Clawd under its own name, where huebox uses `huebox` for apps that reload the file.
 */
const HAND = 'docs/install-by-hand.md';

/** The part of the doc about one app. Backslashes and the ways to say home are made one. */
function handSection(anchor) {
  const text = read(HAND);
  const start = text.indexOf(`<a id="user-content-install-${anchor}"></a>`);
  assert.notEqual(start, -1, `${HAND} has no anchor user-content-install-${anchor}`);
  const next = text.indexOf('<a id="user-content-install-', start + 1);
  return text
    .slice(start, next === -1 ? undefined : next)
    .replaceAll('\\ ', ' ')
    .replaceAll('\\', '/')
    .replace(/\$env:LOCALAPPDATA|%LOCALAPPDATA%/g, '~/AppData/Local')
    .replace(/\$HOME\b/g, '~');
}

/** Runs apply for one app in an empty home, and returns the new files as paths in it with their text. */
function written(t, id, { platform, before = {} }) {
  const box = sandbox(t);
  box.context.platform = platform;
  for (const [file, content] of Object.entries(before)) box.write(file, content);
  const [result] = applyTheme(box.context, { palette: palette('clawd', 'Clawd'), apps: [id] });
  assert.equal(result.state, 'done', `could not apply to ${id}: ${JSON.stringify(result)}`);
  const files = Object.fromEntries(Object.entries(box.snapshot()).filter(([file, content]) => before[file] !== content));
  return { files, calls: box.calls };
}

/** The value a settings file huebox made gives to a setting. */
function valueOf(text, keys, file) {
  if (file.endsWith('.json')) return keys.reduce((value, key) => value?.[key], JSON.parse(text));
  return new RegExp(`^${keys.at(-1)} *= *"?([^"\\n]+)"?$`, 'm').exec(text)?.[1];
}

/** The settings a section shows, in its code blocks and spans, as `[dotted.key, value]`. */
function settingsShown(section) {
  const { prose, fences } = splitMarkdown(section);
  const leaves = (value, keys) =>
    value && typeof value === 'object'
      ? Object.entries(value).flatMap(([key, inner]) => leaves(inner, [...keys, key]))
      : [[keys.join('.'), value]];
  const fromFences = fences.flatMap(({ language, lines }) => {
    if (language === 'json') return leaves(JSON.parse(lines.join('\n')), []);
    let table = '';
    return lines.flatMap((line) => {
      table = /^\[([\w.-]+)\]$/.exec(line)?.[1] ?? table;
      const pair = /^([\w-]+) *= *"?([^"]+?)"?$/.exec(line);
      return pair ? [[table ? `${table}.${pair[1]}` : pair[1], pair[2]]] : [];
    });
  });
  const spans = codeSpans(prose);
  const fromSpans = spans.flatMap((span) => {
    const pair = /^"([\w.]+)": *"([^"]+)"$/.exec(span);
    return pair ? [[pair[1], pair[2]]] : [];
  });
  return { pairs: [...fromFences, ...fromSpans], spans };
}

const WT_SETTINGS = 'AppData/Local/Packages/Microsoft.WindowsTerminal_8wekyb3d8bbwe/LocalState/settings.json';

const BY_HAND = {
  claude: { anchor: 'claude-code', platform: 'linux', folder: '.claude/themes', settings: '.claude/settings.json', keys: ['theme'] },
  opencode: {
    anchor: 'opencode', platform: 'linux', folder: '.config/opencode/themes',
    settings: '.config/opencode/cli.json', keys: ['theme', 'name'],
  },
  codex: { anchor: 'codex-cli', platform: 'linux', folder: '.codex/themes', settings: '.codex/config.toml', keys: ['tui', 'theme'] },
  pi: { anchor: 'pi', platform: 'linux', folder: '.pi/agent/themes', settings: '.pi/agent/settings.json', keys: ['theme'] },
  'antigravity-cli': {
    anchor: 'antigravity-cli', platform: 'linux', folder: '.gemini/antigravity-cli/themes',
    settings: '.gemini/antigravity-cli/settings.json', keys: ['colorScheme'],
  },
  'windows-terminal': {
    anchor: 'windows-terminal', platform: 'win32', folder: 'AppData/Local/Microsoft/Windows Terminal/Fragments/huebox',
    settings: WT_SETTINGS, keys: ['profiles', 'defaults', 'colorScheme'],
    // Where it is depends on how Windows Terminal was installed, so the doc only names the file.
    shownAs: 'settings.json',
  },
  iterm2: { anchor: 'iterm2', platform: 'darwin', folder: 'Library/Application Support/iTerm2/DynamicProfiles' },
  ghostty: { anchor: 'ghostty', platform: 'linux', folder: '.config/ghostty/themes', settings: '.config/ghostty/config', keys: ['theme'] },
};
// Checked by tests of their own below, or not at all.
const OTHERWISE = [
  'antigravity-app', 'vscode',
  // huebox writes into the profile itself; by hand there is a file of the reader's naming beside it.
  'powershell',
  // Pasted into the app by the reader either way.
  'chatgpt',
];

test('every app is either compared with the install-by-hand doc or left out on purpose', () => {
  assert.deepEqual([...Object.keys(BY_HAND), ...OTHERWISE].sort(), APPS.map(({ id }) => id).sort());
});

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

for (const [id, app] of Object.entries(BY_HAND)) {
  test(`install by hand puts the ${id} theme where huebox does`, (t) => {
    // An empty settings file that is already there, so that huebox adds the setting to it, as it does for most people.
    const before = app.settings ? { [app.settings]: app.settings.endsWith('.json') ? '{}\n' : '' } : {};
    const { files } = written(t, id, { ...app, before });
    const section = handSection(app.anchor);
    const theme = Object.keys(files).find((file) => path.posix.dirname(file) === app.folder);
    assert.ok(theme, `huebox no longer writes the ${id} theme into ~/${app.folder}; update BY_HAND and ${HAND}`);

    // Every path under the home folder to the theme file, by either name, has to be in that folder.
    const extension = path.posix.extname(theme);
    const paths = [...section.matchAll(new RegExp(`~/[^"'\`\\n]*?/(?:clawd|huebox)${escape(extension)}(?![\\w./-])`, 'g'))];
    assert.ok(paths.length > 0, `${HAND} (${id}) does not show a theme file in ~/${app.folder}`);
    for (const [shown] of paths) {
      assert.equal(path.posix.dirname(shown), `~/${app.folder}`, `${HAND} (${id}) puts the theme file at ${shown}`);
    }

    if (!app.settings) return;
    const shownAs = app.shownAs ?? `~/${app.settings}`;
    assert.ok(section.includes(shownAs), `${HAND} (${id}) does not name ${shownAs}, which huebox changes`);
    const value = valueOf(files[app.settings], app.keys, app.settings);
    assert.equal(typeof value, 'string', `huebox no longer sets ${app.keys.join('.')} in ${app.settings}`);
    // The same shape, such as custom:<name>, with the doc's name for the theme.
    const shape = new RegExp(`^${escape(value).replace(/clawd|huebox/i, '(?:[Cc]lawd|huebox)')}$`);
    const key = app.keys.join('.');
    const { pairs, spans } = settingsShown(section);
    const elsewhere = pairs.filter(([name, shown]) => name !== key && shape.test(shown)).map(([name]) => name);
    assert.deepEqual(elsewhere, [], `${HAND} (${id}) gives the theme to another setting than ${key}`);
    const isShown =
      pairs.some(([name, shown]) => name === key && shape.test(shown)) ||
      (spans.includes(key) && spans.some((span) => shape.test(span)));
    assert.ok(isShown, `${HAND} (${id}) does not show the setting ${key} with a value like ${value}`);
  });
}

/**
 * Each code block that writes into the folder a shell variable names has to write exactly these files, so
 * that the steps for one shell cannot fall behind the steps for another.
 */
function assertBlocksWrite(section, variable, names) {
  const blocks = splitMarkdown(section)
    .fences.map(({ lines }) => [...lines.join('\n').matchAll(new RegExp(`\\$${variable}/([\\w./-]+)`, 'g'))])
    // Folders are named too; only files have an extension.
    .map((matches) => [...new Set(matches.map((match) => match[1]).filter((name) => /[^/]\.\w+$/.test(name)))])
    .filter((found) => found.length > 0);
  assert.ok(blocks.length > 0, `${HAND} has no code block that writes into $${variable}`);
  for (const found of blocks) {
    assert.deepEqual(found.sort(), [...names].sort(), `${HAND}: the files put into $${variable} differ from the ones huebox writes`);
  }
}

test('install by hand gives the Claude desktop app mod the files huebox gives it', (t) => {
  const { files } = written(t, 'claude', BY_HAND.claude);
  const folder = '.claude/skills/huebox-theme';
  const names = Object.keys(files)
    .filter((file) => file.startsWith(`${folder}/`))
    .map((file) => file.slice(folder.length + 1));
  assert.ok(names.length > 0, `huebox no longer writes into ~/${folder}; update this test and ${HAND}`);
  const section = handSection('claude-code');
  const assigned = [...section.matchAll(/^\$?mod *= *"?([^"\n]+?)"?$/gm)].map((match) => match[1]);
  assert.ok(assigned.length > 0, `${HAND} no longer sets mod to the mod's folder`);
  for (const shown of assigned) assert.equal(shown, `~/${folder}`, `${HAND} puts the mod in another folder than huebox`);
  assertBlocksWrite(section, 'mod', names);
});

// The doc installs from a folder of the reader's own, so only what is inside it can be compared.
test('install by hand lays out the VS Code extension as huebox does', (t) => {
  const settings = '.config/Code/User/settings.json';
  const { files } = written(t, 'vscode', { platform: 'linux', before: { [settings]: '{}\n' } });
  const names = Object.keys(files)
    .map((file) => /^\.vscode\/extensions\/[^/]+\/(.+)$/.exec(file)?.[1])
    // The list of extensions is VS Code's own.
    .filter((name) => name && name !== 'extensions.json');
  assert.ok(names.length > 0, 'huebox no longer writes a VS Code extension folder');
  const section = handSection('vs-code');
  assertBlocksWrite(section, 'dir', names);
  const chosen = JSON.parse(files[settings])['workbench.colorTheme'];
  assert.ok(section.includes(`**${chosen}**`), `${HAND} does not say to choose **${chosen}** as the color theme`);
});

test('install by hand adds the Antigravity App plugin the way huebox does', (t) => {
  const { calls } = written(t, 'antigravity-app', { platform: 'linux' });
  const ran = calls.find(([command]) => command === 'agy');
  assert.ok(ran, 'huebox no longer runs agy to add the plugin');
  const command = ran.slice(0, -1).join(' ');
  const shown = new RegExp(`^${escape(command)} \\./huebox/(\\S+)$`, 'm').exec(handSection('antigravity-app'));
  assert.ok(shown, `${HAND} does not show \`${command} ./huebox/<folder>\``);
  assert.ok(TRACKED.has(`${shown[1]}/plugin.json`), `${HAND} installs ${shown[1]}, which has no plugin.json`);
});
