#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

import { APP_NAMES, APPS, isAppName } from '../lib/apps.mjs';
import { findContrastWarnings, formatContrastWarnings } from '../lib/palette.mjs';
import { applyTheme, getStatus, revertTheme } from '../lib/themes.mjs';

const DEFAULT_PALETTE = fileURLToPath(new URL('../palette.json', import.meta.url));
const NAMES = APP_NAMES.join(', ');

const HELP = `Usage: huebox <command> [apps] [options]

Commands:
  apply     Install the theme and switch your apps to it
  revert    Put your apps back as they were
  status    Show which apps are using a huebox theme

Apps: ${NAMES}
Name one or more to apply or revert just those, e.g. huebox apply claude opencode
Name none and apply themes every app it finds except chatgpt, and revert undoes all of them.
"antigravity" covers both the CLI and the app; use antigravity-cli or antigravity-app for one.

Options:
  --palette <file>  Apply your own palette instead of the default theme
  --dry-run         Show what would change without changing it
  --help, -h        Show this help`;

function parseArgs(argv) {
  const options = { apps: [], dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--palette') {
      i += 1;
      if (!argv[i]) throw new Error('--palette needs a file.');
      options.palettePath = argv[i];
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (!options.command) {
      options.command = arg;
    } else if (isAppName(arg)) {
      options.apps.push(arg);
    } else {
      throw new Error(`Unknown app: ${arg}. Choose from ${NAMES}.`);
    }
  }
  return options;
}

function readPalette(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    throw new Error(`Could not read ${file}: ${error.code === 'ENOENT' ? 'the file does not exist' : error.message}.`);
  }
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`Could not read ${file}: ${error.message}`);
  }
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
    const finished = result.needsChoice ? needsChoice : done;
    console.log(`${label}: ${isUnchanged ? unchanged : dryRun ? 'would change' : finished}`);
    if (dryRun) for (const { action, path } of changes) console.log(`  ${action} ${path}`);
    for (const note of notes) console.log(`  ${note}`);
  }
}

function describeStatus({ isFound, isManual, theme, active, current, error }) {
  if (isManual) return 'set inside the app';
  if (error) return `unknown. ${error}`;
  if (theme && active === false) return `${theme} is installed, but the app is set to ${current ?? 'its default'}`;
  if (theme && active === undefined) return `${theme} is installed; choose it inside the app`;
  if (theme) return `using ${theme}`;
  return isFound ? 'not set up by huebox' : 'not found';
}

function main() {
  const { command, apps, palettePath, dryRun, help } = parseArgs(process.argv.slice(2));
  if (help || !command) {
    console.log(HELP);
    return;
  }

  const context = {
    home: os.homedir(),
    env: process.env,
    platform: process.platform,
    run: (file, args, options) => spawnSync(file, args, { encoding: 'utf8', timeout: 60_000, windowsHide: true, ...options }),
  };
  const named = apps.length ? apps : undefined;

  if (command === 'apply') {
    const palette = readPalette(palettePath ?? DEFAULT_PALETTE);
    const results = applyTheme(context, { palette, apps: named, dryRun });
    // Only about the user's own palette; the built-in one is not theirs to fix.
    const warn = () => palettePath && printContrastWarnings(palette);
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
  } else if (command === 'revert') {
    const results = revertTheme(context, { apps: named, dryRun });
    if (results.length === 0) console.log('Nothing to revert.');
    printResults(results, { done: 'reverted', unchanged: 'nothing to revert', dryRun });
  } else if (command === 'status') {
    const width = Math.max(...APPS.map(({ label }) => label.length));
    for (const entry of getStatus(context)) console.log(`${entry.label.padEnd(width)}  ${describeStatus(entry)}`);
  } else {
    throw new Error(`Unknown command: ${command}. Run huebox --help to see them all.`);
  }
}

try {
  main();
} catch (error) {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
}
