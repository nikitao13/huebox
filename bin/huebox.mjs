#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { APP_NAMES, APPS, isAppName } from '../lib/apps.mjs';
import { COMMANDS, parseArgs, suggest } from '../lib/args.mjs';
import {
  checkNewName,
  checkPalette,
  createTheme,
  DEFAULT_THEME,
  listThemes,
  loadTheme,
  readPalette,
  userThemesDir,
} from '../lib/library.mjs';
import { findContrastWarnings, formatContrastWarnings, resolvePalette } from '../lib/palette.mjs';
import { applyWording, describeResults, NOTHING_TO_REVERT, REVERT_WORDING } from '../lib/report.mjs';
import { colorDepth, printable, swatches } from '../lib/style.mjs';
import { createStudio } from '../lib/studio.mjs';
import { applyTheme, describeValue, findCurrent, getStatus, installThemes, revertTheme } from '../lib/themes.mjs';

const NAMES = APP_NAMES.join(', ');
// The way to run huebox again: with npx, there is no huebox command.
const HUEBOX = process.env.npm_command === 'exec' ? 'npx @nokeeffe/huebox' : 'huebox';

const HELP = `Usage: huebox                       pick a theme from a list
       huebox <theme> [apps]        use that theme
       huebox <command> [options]

  huebox fathom                 everywhere
  huebox fathom claude codex    just in these

Commands:
  apply [theme] [apps]     Use a theme (without one: the theme in use, or ${DEFAULT_THEME})
  install <themes> [apps]  Add themes to switch between inside your apps, keeping the one in use
  revert [apps]            Put your apps back as they were
  status                   Show which apps are using a huebox theme
  list                     Show the themes you can use
  preview [theme]          See and change a theme in the browser
  new <name>               Make a theme of your own to edit

Apps: ${NAMES}
Without any, huebox themes every app it finds except chatgpt, which needs a step by hand.
"antigravity" covers both the CLI and the app; use antigravity-cli or antigravity-app for one.
vscode, iterm2, powershell and chatgpt hold one theme at a time, so install does
not work with them.

Options:
  --all             With install, every theme, yours included
  --theme <name>    The same as naming the theme; for new, the one to copy
  --palette <file>  Use a palette file instead of a named theme
  --dry-run         Show what apply, install or revert would change without changing it
  --no-open         Do not open the browser for preview
  --version, -v     Show the version
  --help, -h        Show this help`;

const themeNames = (context) => listThemes(context).map(({ name }) => name);

/** Lets a theme stand in for the command: `huebox fathom` is `huebox apply fathom`. */
function readCommand(context, options) {
  const { command, args, given, palettePath } = options;
  if (Object.hasOwn(COMMANDS, command)) return options;
  const isThemed = options.themeNames.length > 0 || palettePath !== undefined;
  if (isThemed && (!command || isAppName(command))) {
    return { ...options, command: 'apply', args: command ? [command, ...args] : args };
  }
  if (!command) throw new Error(`${given[0]} does nothing without a command. Run huebox --help to see them.`);
  const themes = themeNames(context);
  if (themes.includes(command)) return { ...options, command: 'apply', args: [command, ...args] };
  if (isAppName(command)) {
    throw new Error(`${command} is an app. Use huebox apply ${command}, or put a theme first: huebox fathom ${command}.`);
  }
  throw new Error(`Unknown command or theme: ${command}. ${suggest(command, [...Object.keys(COMMANDS), ...themes])}`);
}

/** Sorts the words after a command into apps and themes. */
function sortWords(context, { command, args, themeNames: named }) {
  const themes = themeNames(context);
  const apps = [];
  const chosen = [...named];
  for (const word of args) {
    if (command !== 'preview' && isAppName(word)) apps.push(word);
    else if (command !== 'revert' && themes.includes(word)) chosen.push(word);
    else {
      const [noun, known] = {
        revert: ['app', APP_NAMES],
        preview: ['theme', themes],
      }[command] ?? ['app or theme', [...APP_NAMES, ...themes]];
      throw new Error(`Unknown ${noun}: ${word}. ${suggest(word, known, `Choose from ${known.join(', ')}.`)}`);
    }
  }
  return { args: apps, themeNames: [...new Set(chosen)] };
}

function checkOptions(context, options) {
  const { command, given, args, palettePath, all } = options;
  const misplaced = given.find((option) => !COMMANDS[command].includes(option));
  if (misplaced) {
    throw new Error(`${misplaced} does not work with ${command}. Run huebox --help to see what does.`);
  }
  if (command === 'new') {
    if (args.length === 0) throw new Error('new needs a name, e.g. huebox new harbor-night.');
    if (args.length > 1) throw new Error('new takes one name. Use hyphens in place of spaces, e.g. harbor-night.');
  } else if (command === 'status' || command === 'list') {
    if (args.length > 0) throw new Error(`${command} does not take a name.`);
  } else {
    Object.assign(options, sortWords(context, options));
  }

  const { themeNames: named } = options;
  if (named.length > 0 && palettePath !== undefined) throw new Error('Use a theme or --palette, not both.');
  if (command === 'install') {
    if (all && named.length > 0) throw new Error('Use --all or name the themes, not both.');
    if (!all && named.length === 0) throw new Error('Say which themes to install: --all, or their names.');
  } else if (named.length > 1) {
    throw new Error(`${command} takes one theme at a time, not ${named.join(' and ')}.`);
  }
  return { ...options, themeName: named[0] };
}

function readPaletteFile(file) {
  const palette = readPalette(file);
  checkPalette(palette, file);
  return palette;
}

function printContrastWarnings(palette) {
  const warnings = findContrastWarnings(palette);
  if (warnings.length > 0) console.error(formatContrastWarnings(warnings));
}

function printResults(results, wording) {
  for (const { label, headline, isFailed, lines } of describeResults(results, wording)) {
    const print = isFailed ? console.error : console.log;
    print([`${label}: ${headline}`, ...lines.map((line) => `  ${line}`)].join('\n'));
    if (isFailed) process.exitCode = 1;
  }
}

const countThemes = ({ length }) => `${length} ${length === 1 ? 'theme' : 'themes'}`;

function describeStatus({ isFound, isManual, theme, active, current, error, installed, problem, file }, repair) {
  if (isManual) return 'set inside the app';
  if (error) return `unknown. ${error}`;
  if (problem) {
    const what = problem === 'missing' ? 'its theme file is missing' : 'its theme file was edited';
    return `${theme} is selected, but ${what} (${file}). Run ${repair} to repair it.`;
  }
  const elsewhere = `but the app is set to ${current === undefined ? 'its default' : describeValue(current)}`;
  if (installed?.length > 0) {
    const count = `${countThemes(installed)} installed`;
    if (active === undefined) return `${count}; choose one inside the app`;
    return active ? `using ${theme} (${count})` : `${count}, ${elsewhere}`;
  }
  if (theme && active === false) return `${theme} is installed, ${elsewhere}`;
  if (theme && active === undefined) return `${theme} is installed; choose it inside the app`;
  if (theme) return `using ${theme}`;
  return isFound ? 'not set up by huebox' : 'not found';
}

function themeInUse(context) {
  const name = findCurrent(getStatus(context));
  if (name && !themeNames(context).includes(name)) {
    throw new Error(`You are using ${name}, which is not in your list of themes. Name a theme, or use --palette <file>.`);
  }
  return name;
}

function apply(context, { args, themeName, palettePath, dryRun }) {
  const name = themeName ?? (palettePath === undefined ? themeInUse(context) : undefined) ?? DEFAULT_THEME;
  const palette = palettePath === undefined ? loadTheme(context, name) : readPalette(palettePath);
  const named = args.length ? args : undefined;
  const results = applyTheme(context, { palette, apps: named, dryRun });
  // Only about the user's own palette; a built-in one is not theirs to fix.
  const isBuiltIn = palettePath === undefined && listThemes(context).find((theme) => theme.name === name).builtIn;
  const warn = () => !isBuiltIn && printContrastWarnings(palette);
  if (results.length === 0) {
    warn();
    throw new Error(`No supported apps were found. Name one to theme it anyway: ${NAMES}.`);
  }
  printResults(results, { ...applyWording(palette.name), dryRun });
  if (!named) {
    const again = palettePath === undefined ? `${HUEBOX} ${name} chatgpt` : `${HUEBOX} apply chatgpt --palette <file>`;
    console.log(`\nUsing the ChatGPT app too? Run: ${again}`);
  }
  warn();
}

function install(context, { args, themeNames, all, dryRun }) {
  const themes = listThemes(context);
  const broken = all ? themes.filter(({ error }) => error) : [];
  const names = all ? themes.filter(({ error }) => !error).map(({ name }) => name) : [...new Set(themeNames)];
  const palettes = names.map((name) => loadTheme(context, name));
  const results = installThemes(context, { palettes, apps: args.length ? args : undefined, dryRun, skipRefused: all });
  if (results.length === 0) throw new Error(`No apps that take several themes were found. Name one to use it anyway: ${NAMES}.`);
  printResults(results, {
    done: (result) => `${countThemes(result.themes)} ready`,
    unchanged: 'already has these themes',
    dryRun,
  });
  for (const { name, error } of broken) console.error(printable(`Skipped ${name}: ${error.replace(/\s+/g, ' ')}`));
}

function revert(context, { args, dryRun }) {
  const results = revertTheme(context, { apps: args.length ? args : undefined, dryRun });
  if (results.length === 0) console.log(NOTHING_TO_REVERT);
  printResults(results, { ...REVERT_WORDING, dryRun });
}

/** A theme applied from a palette file is not one that can be named. */
const repairCommand = (context, { id, theme }) =>
  themeNames(context).includes(theme) ? `${HUEBOX} apply ${theme} ${id}` : `${HUEBOX} apply ${id} --palette <file>`;

function status(context) {
  const width = Math.max(...APPS.map(({ label }) => label.length));
  for (const entry of getStatus(context)) {
    const repair = entry.problem && repairCommand(context, entry);
    console.log(`${entry.label.padEnd(width)}  ${describeStatus(entry, repair)}`);
  }
}

function createNew(context, { args: [name], themeName, palettePath }) {
  // Said before the theme to copy is looked for.
  checkNewName(name);
  let source;
  if (themeName !== undefined) source = loadTheme(context, themeName);
  if (palettePath !== undefined) source = readPaletteFile(palettePath);
  const file = createTheme(context, name, source);
  // Copied overrides do not follow the nine colors, which is easy to miss after changing one.
  const note = source?.overrides ? '\nIt also has overrides, which stay as they are when you change the nine colors.' : '';
  console.log(`Created ${file}${note}
Next, edit its nine colors, then:
  ${HUEBOX} preview ${name}
  ${HUEBOX} ${name}`);
}

function list(context) {
  const themes = listThemes(context);
  const current = findCurrent(getStatus(context));
  const depth = colorDepth(process.stdout, process.env);
  const width = (key) => Math.max(...themes.map((theme) => theme[key].length));
  const [nameWidth, displayWidth] = [width('name'), width('displayName')];
  for (const { name, displayName, file, builtIn, error } of themes) {
    const colors = error || depth < 8 ? '' : `${swatches(loadTheme(context, name).colors, depth)}  `;
    // JSON errors can run over several lines.
    const detail = error?.replace(/\s+/g, ' ') ?? (builtIn ? 'built in' : file);
    const note = name === current ? ', in use' : '';
    const [shownName, shownDisplayName] = [name.padEnd(nameWidth), displayName.padEnd(displayWidth)].map(printable);
    console.log(`${shownName}  ${shownDisplayName}  ${colors}${printable(detail)}${note}`);
  }
  console.log(`\nUse one with ${HUEBOX} <name>, or see it first with ${HUEBOX} preview <name>.`);
  console.log(`Your themes are in ${userThemesDir(context)}`);
}

/**
 * A file path as it can be pasted into a command. It is only shown if every character in it is taken
 * literally by bash, PowerShell and cmd, at least inside double quotes.
 */
function commandPath(file) {
  if (/^[\w.:/\\-]+$/.test(file)) return file;
  return /^[\p{L}\p{M}\p{N} _.,:/\\()[\]{}'&+=@#~^-]+$/u.test(file) ? `"${file}"` : '<your file>';
}

async function preview(context, { themeName, palettePath, noOpen }) {
  let requested;
  if (palettePath !== undefined) {
    // A file that is there but wrong is shown on the page, which recovers once it is fixed.
    if (!fs.existsSync(palettePath)) readPalette(palettePath);
    requested = {
      name: path.basename(palettePath, '.json'),
      file: path.resolve(palettePath),
      isFile: true,
      load: () => readPaletteFile(palettePath),
      applyCommand: `${HUEBOX} apply --palette ${commandPath(palettePath)}`,
    };
  } else {
    const name = themeName ?? DEFAULT_THEME;
    const theme = listThemes(context).find((entry) => entry.name === name);
    // For an unknown name, this throws the message that lists the themes there are.
    if (!theme) loadTheme(context, name);
    requested = { name, file: theme.builtIn ? undefined : theme.file, load: () => loadTheme(context, name) };
  }

  const { startPreview, openInBrowser } = await import('../lib/preview.mjs');
  const { url } = await startPreview({
    studio: createStudio(context, requested),
    applyCommand: requested.applyCommand,
    list: () => listThemes(context),
    load: (name) => (name === undefined ? requested.load() : loadTheme(context, name)),
  });
  console.log(`Previewing ${printable(requested.name)} at ${url}`);
  console.log(
    requested.file
      ? `Change its colors on the page, or save ${printable(requested.file)}, and it updates.`
      : 'Change its colors on the page and save them as a theme of your own.',
  );
  console.log('Press Ctrl+C to stop.');
  if (!noOpen) openInBrowser(url, context.platform);
}

/** Opens the list of themes, then applies the one picked to every app found. */
async function pick(context) {
  const statuses = getStatus(context);
  const apps = statuses.filter(({ isFound, isManual }) => isFound && !isManual).map(({ label }) => label);
  if (apps.length === 0) throw new Error(`No supported apps were found. Name one to theme it anyway, e.g. ${HUEBOX} fathom claude.`);

  const themes = listThemes(context)
    .filter(({ error }) => !error)
    .map(({ name }) => {
      const input = loadTheme(context, name);
      return { name, colors: input.colors, palette: resolvePalette(input) };
    });
  const current = findCurrent(statuses);
  const { pickTheme } = await import('../lib/picker.mjs');
  const { stdin, stdout, env } = process;
  // Nothing in use yet: start at the default.
  const themeName = await pickTheme({ stdin, stdout, themes, current, start: DEFAULT_THEME, apps, depth: colorDepth(stdout, env) });
  if (themeName === undefined) console.log('Nothing changed.');
  else apply(context, { args: [], themeName });
}

const RUN = { apply, install, revert, status, new: createNew, list, preview };

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.version) {
    console.log(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
    return;
  }
  const canPick = !options.command && options.given.length === 0 && process.stdin.isTTY && process.stdout.isTTY;
  if (options.help || (!options.command && options.given.length === 0 && !canPick)) {
    console.log(HELP);
    return;
  }

  const context = {
    home: os.homedir(),
    env: process.env,
    platform: process.platform,
    run: (file, args, opts) => spawnSync(file, args, { encoding: 'utf8', timeout: 60_000, windowsHide: true, ...opts }),
  };
  if (canPick) {
    await pick(context);
    return;
  }
  const checked = checkOptions(context, readCommand(context, options));
  await RUN[checked.command](context, checked);
}

try {
  await main();
} catch (error) {
  console.error(`Error: ${printable(error.message)}`);
  process.exitCode = 1;
}
