// Ghostty as an app: a theme file, and the theme option in the config file that counts. See lib/apps.mjs.
import fs from 'node:fs';
import path from 'node:path';

import { findOnPath, readText } from './files.mjs';
import { getGhostty, readLines, themeNames } from './ghostty-edit.mjs';

// The options a huebox theme sets. In the user's config they win over the theme.
const COLOR_KEYS = [
  'background', 'foreground', 'cursor-color', 'cursor-text', 'selection-background', 'selection-foreground', 'palette',
];

const isSupported = ({ platform }) => platform === 'darwin' || platform === 'linux';

const xdgDir = ({ home, env }) => path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'ghostty');

/** The folders Ghostty looks for a config in. What the later one says wins. */
function configDirs(context) {
  const macDir = path.join(context.home, 'Library', 'Application Support', 'com.mitchellh.ghostty');
  return context.platform === 'darwin' ? [xdgDir(context), macDir] : [xdgDir(context)];
}

function realPath(file) {
  try {
    return fs.realpathSync(file);
  } catch {
    // Not there, or out of reach.
    return undefined;
  }
}

/**
 * Where a `config-file` value leads, and the folder that relative ones in that file start from, or undefined
 * when it names nothing. Ghostty follows the links on the way to a relative one, but not to the others.
 */
function includedFile({ home }, folder, value) {
  const name = value.replace(/^\?/, '').replace(/^"(.*)"$/, '$1');
  if (name === '') return undefined;
  if (name.startsWith('~/') || path.isAbsolute(name)) {
    const file = path.isAbsolute(name) ? path.normalize(name) : path.join(home, name.slice(2));
    return { path: file, folder: path.dirname(file) };
  }
  const named = path.resolve(folder, name);
  const followed = path.resolve(realPath(folder) ?? folder, name);
  const real = realPath(followed);
  // Both are kept as the user would write them, where that leads to the same place.
  const file = realPath(named) === real ? named : followed;
  const start = path.dirname(real ?? followed);
  return { path: file, folder: realPath(path.dirname(file)) === start ? path.dirname(file) : start };
}

/**
 * The config files that exist, as `{ path, text, isIncluded }`, in the order Ghostty reads them: its own,
 * then the ones named by `config-file`, which can name more. One that is read twice is listed where it is
 * read last, as that is when it counts. `read` gives a file's text, or null when it is not there.
 */
export function configFiles(context, read = readText) {
  const found = new Map();
  let queue = [];
  const load = (file, folder, text, isIncluded) => {
    const known = found.get(file);
    found.delete(file);
    found.set(file, known ?? { path: file, text, isIncluded });
    for (const { key, value } of readLines(text)) {
      if (key !== 'config-file') continue;
      const next = includedFile(context, folder, value);
      if (value === '') queue = [];
      else if (next !== undefined) queue.push(next);
    }
  };

  // `config.ghostty` is read by Ghostty 1.3.0 and later.
  const own = configDirs(context).flatMap((dir) => [path.join(dir, 'config'), path.join(dir, 'config.ghostty')]);
  for (const file of own) {
    // Ghostty passes over a folder.
    if (fs.statSync(file, { throwIfNoEntry: false })?.isDirectory()) continue;
    const text = read(file);
    if (text !== null) load(file, path.dirname(file), text, false);
  }
  const included = new Set();
  // Reading a file can add to the queue or empty it with `config-file =`.
  while (queue.length > 0) {
    const { path: file, folder } = queue.shift();
    if (included.has(file)) continue;
    included.add(file);
    let text = null;
    try {
      text = read(file);
    } catch {
      // Ghostty reports it and goes on without it.
    }
    if (text !== null) load(file, folder, text, true);
  }
  return [...found.values()];
}

/** The file to set the theme in: the one whose theme counts now, or else the last of Ghostty's own. */
function themeConfig(context, files) {
  const file =
    files.findLast(({ text }) => getGhostty(text, ['theme']) !== undefined) ??
    files.findLast(({ isIncluded }) => !isIncluded);
  // Every version of Ghostty reads this one.
  return file?.path ?? path.join(xdgDir(context), 'config');
}

function ownColorsNote(files) {
  const keys = files.flatMap(({ text }) => readLines(text).map(({ key }) => key));
  const own = [...new Set(keys.filter((key) => COLOR_KEYS.includes(key)))];
  return own.length ? [`Your Ghostty config sets colors of its own, which win over the theme: ${own.join(', ')}.`] : [];
}

// Ghostty has to be told to reload by the user. Newer versions also do on SIGUSR2, but that signal ends an
// older one, with everything that runs in its terminals, so huebox never sends it.
export const ghostty = {
  id: 'ghostty',
  label: 'Ghostty',
  isLive: true,
  switchNote: 'Set theme = <name> in your Ghostty config, then reload it with Cmd+Shift+, (Ctrl+Shift+, on Linux).',
  isFound: (context) =>
    isSupported(context) &&
    (configDirs(context).some((dir) => fs.existsSync(dir)) || Boolean(findOnPath(context, 'ghostty'))),
  plan(context, { palette, files, slug }) {
    if (!isSupported(context)) throw new Error('Ghostty is only for macOS and Linux.');
    const configs = configFiles(context);
    const reload = context.platform === 'darwin' ? 'Cmd+Shift+,' : 'Ctrl+Shift+,';
    return {
      files: [{ path: path.join(xdgDir(context), 'themes', slug), content: files[`ghostty/${palette.name}`] }],
      settings: [
        {
          path: themeConfig(context, configs),
          format: 'ghostty',
          keys: ['theme'],
          value: slug,
          initial: `theme = ${slug}\n`,
        },
      ],
      notes: [`Press ${reload} in Ghostty to load the new colors.`, ...ownColorsNote(configs)],
    };
  },
  // Ghostty shows an error for a theme that is gone.
  leftovers(context, themes, read) {
    try {
      return configFiles(context, read)
        .filter(({ text }) => themeNames(getGhostty(text, ['theme']) ?? '').some((name) => themes.includes(name)))
        .map(({ path: file }) => `The theme line in ${file} still names a theme that was removed. Choose another there.`);
    } catch {
      // A config that cannot be read must not stop the revert.
      return [];
    }
  },
};
