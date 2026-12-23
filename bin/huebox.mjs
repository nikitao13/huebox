#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { APP_NAMES, APPS, isAppName } from '../lib/apps.mjs';
import {
  checkPalette,
  createTheme,
  DEFAULT_THEME,
  listThemes,
  loadTheme,
  readPalette,
  userThemesDir,
} from '../lib/library.mjs';
import { findContrastWarnings, formatContrastWarnings } from '../lib/palette.mjs';
import { applyTheme, describeValue, getStatus, installThemes, revertTheme } from '../lib/themes.mjs';

const NAMES = APP_NAMES.join(', ');
const PACKAGE = 'npx @nokeeffe/huebox';

// The options each command takes. --help works everywhere.
const COMMANDS = {
  apply: ['--theme', '--palette', '--dry-run'],
  install: ['--theme', '--all', '--dry-run'],
  revert: ['--dry-run'],
  status: ['--dry-run'],
  new: ['--theme', '--palette'],
  list: ['--dry-run'],
  preview: ['--theme', '--palette', '--no-open'],
};

const HELP = `Usage: huebox <command> [options]

Commands:
  apply [apps]    Switch your apps to a theme
  install [apps]  Add themes to switch between inside your apps, keeping the one in use
  revert [apps]   Put your apps back as they were
  status          Show which apps are using a huebox theme
  new <name>      Make a theme of your own to edit
  list            Show the themes you can use
  preview         See a theme in the browser while you edit it

Apps: ${NAMES}
Name one or more to change just those, e.g. huebox apply claude opencode
Name none and apply themes every app it finds except chatgpt, and revert undoes all of them.
install works with every app but iterm2 and chatgpt, which take one theme at a time.
"antigravity" covers both the CLI and the app; use antigravity-cli or antigravity-app for one.

Options:
  --theme <name>    Theme to apply or preview, or for new to copy (default: ${DEFAULT_THEME})
                    With install, repeat it to add several
  --all             Install every theme, yours included
  --palette <file>  Use a palette file instead of a named theme
  --dry-run         Show what apply, install or revert would change without changing it
  --no-open         Do not open the browser for preview
  --help, -h        Show this help`;

function parseArgs(argv) {
  const options = { args: [], given: [], themeNames: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }
    if (!arg.startsWith('-')) {
      if (options.command) options.args.push(arg);
      else options.command = arg;
      continue;
    }
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--all') {
      options.all = true;
    } else if (arg === '--no-open') {
      options.noOpen = true;
    } else if (arg === '--palette') {
      i += 1;
      if (!argv[i]) throw new Error('--palette needs a file.');
      options.palettePath = argv[i];
    } else if (arg === '--theme') {
      i += 1;
      if (!argv[i]) throw new Error('--theme needs a name. See them with huebox list.');
      options.themeName = argv[i];
      options.themeNames.push(argv[i]);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
    options.given.push(arg);
  }
  return options;
}

function checkArgs({ command, args, given, themeName, palettePath, all }) {
  if (!Object.hasOwn(COMMANDS, command)) {
    throw new Error(`Unknown command: ${command}. Run huebox --help to see them all.`);
  }
  const misplaced = given.find((option) => !COMMANDS[command].includes(option));
  if (misplaced) {
    throw new Error(`${misplaced} does not work with ${command}. Run huebox --help to see what does.`);
  }
  if (themeName !== undefined && palettePath !== undefined) throw new Error('Use --theme or --palette, not both.');

  if (command === 'apply' || command === 'install' || command === 'revert') {
    const unknown = args.find((arg) => !isAppName(arg));
    const hint = command === 'install' ? ` For a theme, use --theme ${unknown}.` : '';
    if (unknown !== undefined) throw new Error(`Unknown app: ${unknown}. Choose from ${NAMES}.${hint}`);
    if (all && themeName !== undefined) throw new Error('Use --all or --theme, not both.');
    if (command === 'install' && !all && themeName === undefined) {
      throw new Error('Say which themes to install: --all, or --theme <name>.');
    }
  } else if (command === 'new') {
    if (args.length === 0) throw new Error('new needs a name, e.g. huebox new harbor-night.');
    if (args.length > 1) throw new Error('new takes one name. Use hyphens in place of spaces, e.g. harbor-night.');
  } else if (args.length > 0) {
    const hint = command === 'preview' ? ` Use huebox preview --theme ${args[0]}.` : '';
    throw new Error(`${command} does not take a name.${hint}`);
  }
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

function printResults(results, { done, needsChoice, unchanged, dryRun }) {
  for (const { label, state, changes, notes, error, ...result } of results) {
    if (state === 'failed') {
      console.error(`${label}: failed\n  ${error}`);
      process.exitCode = 1;
      continue;
    }
    const isUnchanged = state === 'nothing' || (changes.length === 0 && notes.length === 0);
    const finished = result.needsChoice ? needsChoice : typeof done === 'function' ? done(result) : done;
    console.log(`${label}: ${isUnchanged ? unchanged : dryRun ? 'would change' : finished}`);
    if (dryRun) for (const { action, path } of changes) console.log(`  ${action} ${path}`);
    for (const note of notes) console.log(`  ${note}`);
  }
}

const countThemes = ({ length }) => `${length} ${length === 1 ? 'theme' : 'themes'}`;

function describeStatus({ isFound, isManual, theme, active, current, error, installed }) {
  if (isManual) return 'set inside the app';
  if (error) return `unknown. ${error}`;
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

function apply(context, { args, themeName, palettePath, dryRun }) {
  const name = themeName ?? DEFAULT_THEME;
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
  printResults(results, {
    done: `now using ${palette.name}`,
    needsChoice: `added ${palette.name}, one step left`,
    unchanged: `already has ${palette.name}`,
    dryRun,
  });
  if (!named) console.log('\nUsing the ChatGPT app too? Run the same command with "chatgpt" after apply.');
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
  for (const { name, error } of broken) console.error(`Skipped ${name}: ${error.replace(/\s+/g, ' ')}`);
}

function revert(context, { args, dryRun }) {
  const results = revertTheme(context, { apps: args.length ? args : undefined, dryRun });
  if (results.length === 0) console.log('Nothing to revert.');
  printResults(results, { done: 'reverted', unchanged: 'nothing to revert', dryRun });
}

function status(context) {
  const width = Math.max(...APPS.map(({ label }) => label.length));
  for (const entry of getStatus(context)) console.log(`${entry.label.padEnd(width)}  ${describeStatus(entry)}`);
}

function createNew(context, { args: [name], themeName, palettePath }) {
  let source;
  if (themeName !== undefined) source = loadTheme(context, themeName);
  if (palettePath !== undefined) source = readPaletteFile(palettePath);
  const file = createTheme(context, name, source);
  // Copied overrides do not follow the nine colors, which is easy to miss after changing one.
  const note = source?.overrides ? '\nIt also has overrides, which stay as they are when you change the nine colors.' : '';
  console.log(`Created ${file}${note}
Next, edit its nine colors, then:
  ${PACKAGE} preview --theme ${name}
  ${PACKAGE} apply --theme ${name}`);
}

function list(context) {
  const themes = listThemes(context);
  const width = (key) => Math.max(...themes.map((theme) => theme[key].length));
  const [nameWidth, displayWidth] = [width('name'), width('displayName')];
  for (const { name, displayName, file, builtIn, error } of themes) {
    // JSON errors can run over several lines.
    const detail = error?.replace(/\s+/g, ' ') ?? (builtIn ? 'built in' : file);
    console.log(`${name.padEnd(nameWidth)}  ${displayName.padEnd(displayWidth)}  ${detail}`);
  }
  console.log(`Your themes are in ${userThemesDir(context)}`);
}

async function preview(context, { themeName, palettePath, noOpen }) {
  let requested;
  if (palettePath !== undefined) {
    // A file that is there but wrong is shown on the page, which recovers once it is fixed.
    if (!fs.existsSync(palettePath)) readPalette(palettePath);
    requested = {
      name: path.basename(palettePath, '.json'),
      file: path.resolve(palettePath),
      load: () => readPaletteFile(palettePath),
      applyCommand: `${PACKAGE} apply --palette ${/^[\w.:/\\-]+$/.test(palettePath) ? palettePath : `"${palettePath}"`}`,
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
    applyCommand: requested.applyCommand,
    list: () => listThemes(context),
    load: (name) => (name === undefined ? requested.load() : loadTheme(context, name)),
  });
  console.log(`Previewing ${requested.name} at ${url}`);
  if (requested.file) console.log(`Save ${requested.file} to see changes.`);
  console.log('Press Ctrl+C to stop.');
  if (!noOpen) openInBrowser(url, context.platform);
}

const RUN = { apply, install, revert, status, new: createNew, list, preview };

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help || !options.command) {
    console.log(HELP);
    return;
  }
  checkArgs(options);

  const context = {
    home: os.homedir(),
    env: process.env,
    platform: process.platform,
    run: (file, args, opts) => spawnSync(file, args, { encoding: 'utf8', timeout: 60_000, windowsHide: true, ...opts }),
  };
  await RUN[options.command](context, options);
}

try {
  await main();
} catch (error) {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
}
