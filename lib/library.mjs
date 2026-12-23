/*
 * The themes there are to choose from: the built-in ones in the package's themes/ folder, and the
 * user's own in <huebox home>/themes, one file each, named after the theme.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { suggest } from './args.mjs';
import { hueboxDir } from './files.mjs';
import { isSlug, resolvePalette } from './palette.mjs';

export const DEFAULT_THEME = 'clawd';

const BUILT_IN_DIR = fileURLToPath(new URL('../themes', import.meta.url));

export const userThemesDir = (context) => path.join(hueboxDir(context), 'themes');

export function readPalette(file) {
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

/** Throws, naming the file, unless the palette read from it is valid. */
export function checkPalette(input, file) {
  try {
    return resolvePalette(input);
  } catch (error) {
    throw new Error(`${file}: ${error.message}`);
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

function load({ name, file }) {
  const input = readPalette(file);
  const resolved = checkPalette(input, file);
  if (!isSlug(name)) throw new Error(`${file} needs a simpler file name. Rename it to ${input.name}.json to use it.`);
  if (input.name !== name) {
    throw new Error(`${file} has the name "${input.name}" inside. Change it to "${name}" to match the file name.`);
  }
  return { input, resolved };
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

/** The palette of a theme, as it is in its file. */
export function loadTheme(context, name) {
  const themes = findThemes(context);
  const theme = themes.get(name);
  if (!theme) {
    const names = [...themes.keys()];
    throw new Error(`No theme called "${name}". ${suggest(name, names, `You have: ${names.join(', ')}.`)}`);
  }
  return load(theme).input;
}

/** Writes a new theme of the user's and returns its path. It never replaces a file. */
export function createTheme(context, name, source) {
  // Without a source, only the default theme's colors: its overrides are tuned to its own accent,
  // and would leave that color's shades behind when the user changes the accent.
  const { colors, overrides } = source ?? { colors: readPalette(path.join(BUILT_IN_DIR, `${DEFAULT_THEME}.json`)).colors };
  const theme = { name, colors, overrides };
  resolvePalette(theme);

  const dir = userThemesDir(context);
  const file = path.join(dir, `${name}.json`);
  const taken = `You already have a theme called "${name}": `;
  const existing = findThemes(context).get(name);
  if (existing?.builtIn) throw new Error(`"${name}" is built in. Choose another name.`);
  if (existing) throw new Error(`${taken}${existing.file}`);

  fs.mkdirSync(dir, { recursive: true });
  try {
    fs.writeFileSync(file, `${JSON.stringify(theme, null, 2)}\n`, { flag: 'wx' });
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`${taken}${file}`);
    throw error;
  }
  return file;
}
