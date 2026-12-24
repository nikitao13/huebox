/*
 * VS Code as an app: an extension folder with the color theme, its entry in the list of extensions, and
 * the setting that chooses it. See lib/apps.mjs for what an app is.
 * Not `code --install-extension`, as the command is often not on the PATH and huebox could not undo or
 * recover it with the rest; not `workbench.colorCustomizations`, which puts hundreds of lines in the
 * user's settings and collides with colors of their own.
 */
import fs from 'node:fs';
import path from 'node:path';

import { isLink, jsonConfig, readText } from './files.mjs';
import { getJson } from './json-edit.mjs';
import { EXTENSION, THEME_PATH } from './vscode-theme.mjs';

const EXTENSION_ID = `${EXTENSION.publisher}.${EXTENSION.name}`;
const FOLDER = `${EXTENSION_ID}-${EXTENSION.version}`;
// Settings that may name the theme too, chosen by the user in VS Code.
const PREFERRED = ['workbench.preferredDarkColorTheme', 'workbench.preferredLightColorTheme'];

// The folder for settings and the folder in the home folder, of the regular build and the preview one.
// Only tried in VS Code on Windows. Cursor and Windsurf are left out, as they could not be tested.
const BUILDS = [['Code', '.vscode'], ['Code - Insiders', '.vscode-insiders']];

// Where VS Code keeps the user's settings.
function dataBase({ home, env, platform }) {
  if (platform === 'win32') return env.APPDATA || path.join(home, 'AppData', 'Roaming');
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support');
  return env.XDG_CONFIG_HOME || path.join(home, '.config');
}

/** The builds that are there, as where their settings and extensions are. */
function findInstalls(context) {
  return BUILDS
    .map(([data, homeFolder]) => ({
      settings: path.join(dataBase(context), data, 'User', 'settings.json'),
      extensions: path.join(context.home, homeFolder, 'extensions'),
    }))
    .filter(({ settings }) => fs.existsSync(path.dirname(settings)));
}

function readValue(file, key) {
  try {
    return getJson(readText(file) ?? '', [key]);
  } catch {
    // Settings that cannot be read are reported when they are edited.
    return undefined;
  }
}

/** Whether VS Code picks its theme by the light or dark mode of the system, not by the theme setting. */
const followsSystem = (file) => readValue(file, 'window.autoDetectColorScheme') === true;

export const vscode = {
  id: 'vscode',
  label: 'VS Code',
  isLive: true,
  holdsOne: true,
  isFound: (context) => findInstalls(context).length > 0,
  isGone: (context, file) => !findInstalls(context).some(({ extensions }) => file.startsWith(extensions + path.sep)),
  plan(context, { palette, files }) {
    const installs = findInstalls(context);
    if (installs.length === 0) {
      throw new Error('VS Code was not found. Open it once so it creates its settings, then run this again.');
    }
    const linked = installs.map(({ extensions }) => path.join(extensions, FOLDER)).find(isLink);
    if (linked) {
      throw new Error(`${linked} is a link, so huebox does not write there. Remove the link, then run this again.`);
    }
    const notes = ['Open windows change by themselves. If one does not, restart it.'];
    if (installs.some(({ settings }) => followsSystem(settings))) {
      notes.push(
        'VS Code follows the light or dark mode of your system. ' +
          'Choose huebox once with Preferences: Color Theme to use it there too.',
      );
    }
    return {
      // The theme goes first, so the manifest never names a file that is missing.
      files: installs.flatMap(({ extensions }) => {
        const folder = path.join(extensions, FOLDER);
        return [
          { path: path.join(folder, THEME_PATH), content: files[`vscode/${palette.name}-color-theme.json`], folder },
          { path: path.join(folder, 'package.json'), content: files['vscode/package.json'], folder },
        ];
      }),
      // Uninstalled in VS Code and not yet cleaned up, it would be deleted again at the next start.
      unlist: installs.map(({ extensions }) => ({ path: path.join(extensions, '.obsolete'), keys: [FOLDER] })),
      settings: installs.flatMap(({ settings, extensions }) => [
        // A folder that an existing list does not name is never loaded, so the entry goes in.
        // Without the list VS Code finds the folder by itself, and making one would hide its other extensions.
        {
          path: path.join(extensions, 'extensions.json'),
          format: 'extensions',
          keys: [EXTENSION_ID, extensions],
          value: FOLDER,
          initial: null,
          registers: true,
          // No one but huebox adds its own extension.
          isOwn: () => true,
        },
        // Last, so that nothing names the theme before it can be loaded.
        {
          path: settings,
          format: 'json',
          keys: ['workbench.colorTheme'],
          value: 'huebox',
          initial: jsonConfig({ 'workbench.colorTheme': 'huebox' }),
          isOwn: (value) => value === 'huebox',
        },
      ]),
      notes,
      liveNotes: notes,
    };
  },
  // Choices huebox asked for in its notes, so did not record. VS Code falls back to a theme of its own.
  leftovers(context, themes) {
    if (!themes.includes('huebox')) return [];
    return findInstalls(context).flatMap(({ settings }) =>
      PREFERRED.filter((key) => readValue(settings, key) === 'huebox').map(
        (key) => `${key} in ${settings} still says huebox, which was removed. Choose another theme there.`,
      ),
    );
  },
};
