/*
 * The themes there are to choose from: the built-in ones in the package's themes/ folder, and the
 * user's own in <huebox home>/themes, one file each, named after the theme.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { isAppName } from './apps.mjs';
import { COMMANDS, suggest } from './args.mjs';
import { hueboxDir, readText, replaceFiles } from './files.mjs';
import { getJson, removeJson, setJson } from './json-edit.mjs';
import { isSlug, resolvePalette } from './palette.mjs';

export const DEFAULT_THEME = 'clawd';
const MAX_NAME_LENGTH = 64;
// A file of one of these names cannot be made on Windows, whatever its extension.
const WINDOWS_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

const BUILT_IN_DIR = fileURLToPath(new URL('../themes', import.meta.url));

export const userThemesDir = (context) => path.join(hueboxDir(context), 'themes');

// The code says what kind of mistake it is, for callers that answer with more than the message.
const fail = (code, message) => Object.assign(new Error(message), { code });

const revisionOf = (text) => createHash('sha256').update(text).digest('hex');

function readThemeText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    throw new Error(`Could not read ${file}: ${error.code === 'ENOENT' ? 'the file does not exist' : error.message}.`);
  }
}

function parseTheme(text, file) {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw fail('INVALID', `Could not read ${file}: ${error.message}`);
  }
}

export const readPalette = (file) => parseTheme(readThemeText(file), file);

/** Throws, naming the file, unless the palette read from it is valid. */
export function checkPalette(input, file) {
  try {
    return resolvePalette(input);
  } catch (error) {
    throw fail('INVALID', `${file}: ${error.message}`);
  }
}

function themesIn(dir, builtIn) {
  let files;
  try {
    files = fs.readdirSync(dir);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  return (
    files
      .filter((file) => file.endsWith('.json'))
      .map((file) => ({ name: file.slice(0, -'.json'.length), file: path.join(dir, file), builtIn }))
      // stat follows links, so a theme kept in a dotfiles folder counts.
      .filter(({ file }) => !fs.statSync(file, { throwIfNoEntry: false })?.isDirectory())
  );
}

// A Map, so that only a theme that exists can be found, whatever name is asked for. The user's come
// last and win: a theme added in a later huebox version can never take over one of theirs.
function findThemes(context) {
  const themes = [...themesIn(BUILT_IN_DIR, true), ...themesIn(userThemesDir(context), false)];
  return new Map(themes.sort((a, b) => a.name.localeCompare(b.name)).map((theme) => [theme.name, theme]));
}

// What a saved theme has to be: a valid palette, under the same name as its file.
function checkTheme(input, name, file) {
  const resolved = checkPalette(input, file);
  if (!isSlug(name)) {
    throw fail('INVALID', `${file} needs a simpler file name. Rename it to ${input.name}.json to use it.`);
  }
  if (input.name !== name) {
    throw fail('INVALID', `${file} has the name "${input.name}" inside. Change it to "${name}" to match the file name.`);
  }
  return resolved;
}

function load({ name, file }) {
  const text = readThemeText(file);
  const input = parseTheme(text, file);
  return { input, text, resolved: checkTheme(input, name, file) };
}

/** Every theme, sorted by name. A broken one is listed with its `error` instead of stopping the list. */
export function listThemes(context) {
  return [...findThemes(context).values()].map((theme) => {
    const { name, file, builtIn } = theme;
    try {
      return { name, displayName: load(theme).resolved.displayName, file, builtIn };
    } catch (error) {
      return { name, displayName: name, file, builtIn, error: error.message };
    }
  });
}

/**
 * A theme's palette as it is in its file, where that file is, and a `revision` of its text, all from one
 * read, so that a later save can tell whether the file is still the one that was shown.
 */
export function openTheme(context, name) {
  const themes = findThemes(context);
  const theme = themes.get(name);
  if (!theme) {
    const names = [...themes.keys()];
    throw fail('UNKNOWN', `No theme called "${name}". ${suggest(name, names, `You have: ${names.join(', ')}.`)}`);
  }
  const { input, text } = load(theme);
  return { input, file: theme.file, builtIn: theme.builtIn, revision: revisionOf(text) };
}

/** The same for a palette file of any name, which is not one of the saved themes. */
export function openPaletteFile(file) {
  const text = readThemeText(file);
  const input = parseTheme(text, file);
  checkPalette(input, file);
  return { input, revision: revisionOf(text) };
}

/** The palette of a theme, as it is in its file. */
export const loadTheme = (context, name) => openTheme(context, name).input;

const isSameColor = (a, b) => typeof a === 'string' && a.toLowerCase() === b.toLowerCase();

// JSON lets a key be written twice, and the other one would take over from a removed one.
function removeAll(text, path) {
  let next = text;
  while (getJson(next, path) !== undefined) next = removeJson(next, path);
  return next;
}

/** The text with the colors that differ changed, and every other character as it was. */
function editColors(text, before, { colors, overrides }) {
  let next = text;
  for (const [key, value] of Object.entries(colors)) {
    if (!isSameColor(before.colors?.[key], value)) next = setJson(next, ['colors', key], value);
  }

  let hasRemoved = false;
  const sections = new Set([...Object.keys(before.overrides ?? {}), ...Object.keys(overrides)]);
  for (const section of sections) {
    const old = before.overrides?.[section] ?? {};
    const wanted = overrides[section] ?? {};
    for (const [key, value] of Object.entries(wanted)) {
      if (!isSameColor(old[key], value)) next = setJson(next, ['overrides', section, key], value);
    }
    const dropped = Object.keys(old).filter((key) => !Object.hasOwn(wanted, key));
    if (dropped.length === 0) continue;
    hasRemoved = true;
    for (const key of dropped) next = removeAll(next, ['overrides', section, key]);
    if (Object.keys(wanted).length === 0) next = removeAll(next, ['overrides', section]);
  }
  const isEmpty = Object.values(overrides).every((values) => Object.keys(values).length === 0);
  return hasRemoved && isEmpty ? removeAll(next, ['overrides']) : next;
}

/**
 * Writes new colors into one of the user's own themes and returns its new revision. `revision` is the
 * one from openTheme: a file that changed since is left alone. Nothing is written unless all of it is valid.
 */
export function saveTheme(context, name, { colors, overrides = {} }, revision) {
  // Looked up by exact name, so that no name can lead to another file.
  const theme = findThemes(context).get(name);
  if (theme?.builtIn) throw fail('BUILT_IN', `"${name}" is built in. Save it as a new theme instead.`);
  const text = theme ? readText(theme.file) : null;
  if (text === null || revisionOf(text) !== revision) {
    throw fail('CHANGED', `${name} changed on disk since it was opened, so it was not saved. Reload to see it as it is now.`);
  }
  // The draft is checked by itself first: applying only what differs would not show a color that is missing.
  try {
    resolvePalette({ name: 'draft', colors, overrides });
  } catch (error) {
    throw fail('INVALID', error.message);
  }

  const next = editColors(text, parseTheme(text, theme.file), { colors, overrides });
  if (next === text) return revision;
  checkTheme(parseTheme(next, theme.file), name, theme.file);
  replaceFiles([[theme.file, next]]);
  return revisionOf(next);
}

/** Throws if a new theme cannot have this name, as a file or as a word on the command line. */
export function checkNewName(name) {
  if (name.length > MAX_NAME_LENGTH) {
    throw fail('INVALID', `A theme name can be at most ${MAX_NAME_LENGTH} characters. Choose a shorter one.`);
  }
  if (WINDOWS_NAMES.test(name)) {
    throw fail('INVALID', `"${name}" is a name Windows keeps for itself. Choose another name.`);
  }
  if (Object.hasOwn(COMMANDS, name) || isAppName(name) || name === 'huebox') {
    throw fail('INVALID', `"${name}" means something else to huebox. Choose another name.`);
  }
}

/** Writes a new theme of the user's and returns its path. It never replaces a file. */
export function createTheme(context, name, source) {
  checkNewName(name);
  // Without a source, only the default theme's colors: its overrides are tuned to its own accent,
  // and would leave that color's shades behind when the user changes the accent.
  const { colors, overrides } = source ?? { colors: readPalette(path.join(BUILT_IN_DIR, `${DEFAULT_THEME}.json`)).colors };
  const theme = { name, colors, overrides };
  try {
    resolvePalette(theme);
  } catch (error) {
    throw fail('INVALID', error.message);
  }

  const dir = userThemesDir(context);
  const file = path.join(dir, `${name}.json`);
  const taken = `You already have a theme called "${name}": `;
  const existing = findThemes(context).get(name);
  if (existing?.builtIn) throw fail('TAKEN', `"${name}" is built in. Choose another name.`);
  if (existing) throw fail('TAKEN', `${taken}${existing.file}`);

  fs.mkdirSync(dir, { recursive: true });
  try {
    fs.writeFileSync(file, `${JSON.stringify(theme, null, 2)}\n`, { flag: 'wx' });
  } catch (error) {
    if (error.code === 'EEXIST') throw fail('TAKEN', `${taken}${file}`);
    throw error;
  }
  return file;
}
