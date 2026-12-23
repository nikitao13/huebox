/*
 * VS Code and the editors built from it, as apps: an extension folder with the color theme, its entry in
 * the list of extensions, and the setting that chooses it. See lib/apps.mjs for what an app is.
 */
import fs from 'node:fs';
import path from 'node:path';

import { isLink, jsonConfig, readText } from './files.mjs';
import { getJson } from './json-edit.mjs';
import { EXTENSION, THEME_PATH } from './vscode-theme.mjs';

const EXTENSION_ID = `${EXTENSION.publisher}.${EXTENSION.name}`;
const FOLDER = `${EXTENSION_ID}-${EXTENSION.version}`;
// Settings that may name the theme too, chosen by the user in the editor.
const PREFERRED = ['workbench.preferredDarkColorTheme', 'workbench.preferredLightColorTheme'];

// Where the editors keep the user's settings.
function dataBase({ home, env, platform }) {
  if (platform === 'win32') return env.APPDATA || path.join(home, 'AppData', 'Roaming');
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support');
  return env.XDG_CONFIG_HOME || path.join(home, '.config');
}

/** The installs of an editor that are there, as where their settings and extensions are. */
function findInstalls(context, variants) {
  return variants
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

/** Whether the editor picks its theme by the light or dark mode of the system, not by the theme setting. */
const followsSystem = (file) => readValue(file, 'window.autoDetectColorScheme') === true;

/** `variants` are [folder for settings, folder in the home folder], for each build of the editor. */
function editor(id, label, variants) {
  return {
    id,
    label,
    isLive: true,
    holdsOne: true,
    isFound: (context) => findInstalls(context, variants).length > 0,
    plan(context, { palette, files }) {
      const installs = findInstalls(context, variants);
      if (installs.length === 0) {
        throw new Error(`${label} was not found. Open it once so it creates its settings, then run this again.`);
      }
      const linked = installs.map(({ extensions }) => path.join(extensions, FOLDER)).find(isLink);
      if (linked) {
        throw new Error(`${linked} is a link, so huebox does not write there. Remove the link, then run this again.`);
      }
      const notes = ['Open windows change by themselves. If one does not, restart it.'];
      if (installs.some(({ settings }) => followsSystem(settings))) {
        notes.push(
          `${label} follows the light or dark mode of your system. ` +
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
        // Uninstalled in the editor and not yet cleaned up, it would be deleted again at the next start.
        unlist: installs.map(({ extensions }) => ({ path: path.join(extensions, '.obsolete'), keys: [FOLDER] })),
        settings: installs.flatMap(({ settings, extensions }) => [
          // Without the list the editor finds the folder by itself, and making one would hide its other extensions.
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
    // Choices huebox asked for in its notes, so did not record. The editor falls back to a theme of its own.
    leftovers(context, themes) {
      if (!themes.includes('huebox')) return [];
      return findInstalls(context, variants).flatMap(({ settings }) =>
        PREFERRED.filter((key) => readValue(settings, key) === 'huebox').map(
          (key) => `${key} in ${settings} still says huebox, which was removed. Choose another theme there.`,
        ),
      );
    },
  };
}

export const EDITOR_APPS = [
  editor('vscode', 'VS Code', [['Code', '.vscode'], ['Code - Insiders', '.vscode-insiders']]),
  editor('cursor', 'Cursor', [['Cursor', '.cursor']]),
  // Windsurf is now Devin Desktop, and moved its folders. Someone can have both.
  editor('windsurf', 'Windsurf / Devin Desktop', [['Devin', '.devin'], ['Windsurf', '.windsurf']]),
];
