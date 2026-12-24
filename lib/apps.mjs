// The apps huebox themes: where each keeps its files, and what has to be written there.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { findOnPath, holdsOnly, jsonConfig, readText } from './files.mjs';
import { ghostty } from './ghostty.mjs';
import { getJson } from './json-edit.mjs';
import { piThemeNames } from './pi-edit.mjs';
import { powershell } from './powershell.mjs';
import { vscode } from './vscode.mjs';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Codex loads its own theme when a custom one has the same name.
const CODEX_THEMES = `ansi base16 base16-eighties-dark base16-mocha-dark base16-ocean-dark base16-ocean-light base16-256
  catppuccin-frappe catppuccin-latte catppuccin-macchiato catppuccin-mocha coldark-cold coldark-dark dark-neon dracula
  github gruvbox-dark gruvbox-light inspired-github 1337 monokai-extended monokai-extended-bright
  monokai-extended-light monokai-extended-origin nord one-half-dark one-half-light solarized-dark solarized-light
  sublime-snazzy two-dark zenburn`.split(/\s+/);
const ANTIGRAVITY_CLI_THEMES = ['adaptive', 'dark', 'light', 'terminal'];
// Pi reserves `system`; `dark` and `light` are built in and shadow a custom theme of the same name.
const PI_THEMES = ['system', 'dark', 'light'];
// Antigravity App ignores a plugin theme that uses one of these labels.
const ANTIGRAVITY_APP_THEMES = [
  'Default', 'Catppuccin', 'Everforest', 'Gruvbox Material', 'Default Light', 'Legacy Light', 'One Light',
  'Solarized Light', 'Default Dark', 'Legacy Dark', 'Dracula', 'Monokai', 'Nord', 'One Dark Pro', 'Solarized Dark',
  'Tokyo Night', 'Vesper',
];
const WINDOWS_TERMINAL_SCHEMES = [
  'Campbell', 'Campbell Powershell', 'Vintage', 'One Half Dark', 'One Half Light', 'Solarized Dark',
  'Solarized Light', 'Tango Dark', 'Tango Light', 'Dark+', 'CGA', 'IBM 5153', 'Ottosson', 'Dimidium',
  'VSCode Dark Modern', 'VSCode Light Modern',
];

function refuseBuiltInName(app, names, name) {
  if (names.some((builtIn) => builtIn.toLowerCase() === name.toLowerCase())) {
    throw new Error(`${app} already has a built-in theme called "${name}". Rename your palette to use it here.`);
  }
}

const claudeDir = ({ home, env }) => env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');

// Where the mod for the desktop app goes. Its plugin file comes last: without it, Claude Code does not load the folder.
function modPlace(context) {
  const dir = path.join(claudeDir(context), 'skills', 'huebox-theme');
  const parts = [['hooks', 'hooks.json'], ['hooks', 'register.js'], ['.claude-plugin', 'plugin.json']];
  return { dir, paths: parts.map((part) => path.join(dir, ...part)) };
}
const opencodeDir = ({ home, env }) => path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'opencode');
const codexDir = ({ home, env }) => env.CODEX_HOME || path.join(home, '.codex');

// Pi expands a leading ~ in its agent directory setting, on its own platform.
function piDir({ home, env, platform }) {
  const dir = env.PI_CODING_AGENT_DIR;
  if (!dir) return path.join(home, '.pi', 'agent');
  if (dir === '~') return home;
  if (dir.startsWith('~/') || (platform === 'win32' && dir.startsWith('~\\'))) return path.join(home, dir.slice(2));
  return dir;
}
const antigravityCliDir = ({ home }) => path.join(home, '.gemini', 'antigravity-cli');

const localAppData = ({ home, env }) => env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
const itermDir = ({ home }) => path.join(home, 'Library', 'Application Support', 'iTerm2');

// The Store version, its preview, then installs that are not packaged. Someone can have several. They are
// one app with several settings: as separate apps they would fight over the one scheme file.
function windowsTerminalSettings(context) {
  const base = localAppData(context);
  return [
    ['Packages', 'Microsoft.WindowsTerminal_8wekyb3d8bbwe', 'LocalState'],
    ['Packages', 'Microsoft.WindowsTerminalPreview_8wekyb3d8bbwe', 'LocalState'],
    ['Microsoft', 'Windows Terminal'],
  ]
    .map((folders) => path.join(base, ...folders, 'settings.json'))
    .filter((file) => fs.existsSync(file));
}

/** What the user's settings say that matters here. Settings that cannot be read are reported when they are edited. */
function readWindowsTerminalSettings(file) {
  try {
    const text = readText(file) ?? '';
    const list = (keys) => {
      const value = getJson(text, keys);
      return Array.isArray(value) ? value : [];
    };
    return { schemes: list(['schemes']), profiles: list(['profiles', 'list']) };
  } catch {
    return { schemes: [], profiles: [] };
  }
}

function ownSchemeNote(profiles) {
  const own = profiles.filter((profile) => profile?.colorScheme !== undefined);
  if (own.length === 0) return [];
  const names = own.map(({ name }) => name ?? 'unnamed').join(', ');
  return own.length === 1
    ? [`1 profile has a color scheme of its own and keeps it: ${names}.`]
    : [`${own.length} profiles have color schemes of their own and keep them: ${names}.`];
}

/*
 * Apps that read a theme file and a setting naming it. `plan` says what both should be, for a theme
 * that goes by `slug` in the app:
 *   files:     [{ path, content, folder }], the theme file first. An app that takes several themes has only
 *              that one. `folder` is huebox's own: revert deletes what huebox put there, and the folder
 *              when it is left empty.
 *   settings:  [{ path, format, keys, value, initial, registers }], where `initial` is used when there is no
 *              config yet, and null means to leave it that way. An app installed more than once has one for
 *              each; the value is the same. With `registers`, the setting makes the app load the theme
 *              rather than choose it. Where the user has a theme for light mode and one for dark, `value`
 *              takes the place of the dark one. `isOwn(value)`, which is not recorded, says that only huebox sets
 *              this value, so it is never one to put back.
 *   unlist:    [{ path, keys }], JSON lists of what the app is about to delete, to take huebox's entry off
 *   skipped:   instead of all the above, why the app is left as it is
 *   keepsRest: part of the app is skipped, so recorded settings that are not planned stay as they are
 *   notes:     what to do to see it; `liveNotes` is for when open windows change by themselves
 * `revertNotes`: what to do after reverting, when an open window may keep the removed colors.
 * `switchNote` tells how to switch between installed themes; an app without one `holdsOne` theme.
 * An `isLive` app reloads the theme file in use, but not the setting, so `apply` always uses one file.
 * An app that `watchesSettings` reloads everything when its settings file is touched.
 * Tried on 2026-12-23 with Claude Code 2.1.356, Antigravity CLI 1.6.3, VS Code 1.151.1 and OpenCode 2.6.7, which
 * follows its setting, but only to a theme it loaded when it started. For Windows Terminal it is from its source.
 * For Pi 1.11.0 it is from its docs and source.
 * `isGone(context, file)` says that the copy of the app a theme file was for is no longer there, for an app
 * that can be installed more than once with a theme file for each.
 * `leftovers(context, names, read)` has a note for each place that still names a theme revert is removing.
 * `read` gives a file as revert will leave it.
 * `mod` lists the files of a plugin that themes what the theme file cannot reach, in a folder of its own.
 */
const claude = {
  id: 'claude',
  label: 'Claude Code',
  isLive: true,
  switchNote: 'Switch themes with /theme. If they are not listed, restart Claude Code once.',
  isFound: (context) => fs.existsSync(claudeDir(context)) || Boolean(findOnPath(context, 'claude')),
  plan(context, { palette, files, slug }) {
    const dir = claudeDir(context);
    const value = `custom:${slug}`;
    const theme = JSON.parse(files[`claude/${palette.name}.json`]);
    // Told apart in /theme from the same theme added by `install`.
    if (slug !== palette.name) theme.name = `${slug} (${palette.displayName})`;
    return {
      files: [{ path: path.join(dir, 'themes', `${slug}.json`), content: jsonConfig(theme) }],
      settings: [
        {
          path: path.join(dir, 'settings.json'),
          format: 'json',
          keys: ['theme'],
          value,
          initial: jsonConfig({ theme: value }),
        },
      ],
      notes: ['Restart Claude Code once if it is open. After that, open sessions change by themselves.'],
      liveNotes: ['Open sessions change by themselves.'],
    };
  },
  // A plugin in the skills folder, which Claude Code loads by itself. It colors the Code tab of the desktop app.
  mod(context, { palette, files }) {
    const { dir, paths } = modPlace(context);
    const sources = ['hooks.json', `${palette.name}.js`, 'plugin.json'];
    return { dir, files: paths.map((file, i) => ({ path: file, content: files[`claude/desktop/${sources[i]}`] })) };
  },
  /*
   * The mod's files, when the folder shows by itself that huebox made it: its plugin, its code and nothing
   * else. There may be no record of it, after an install by hand or a run of an older huebox.
   */
  foundMod(context) {
    const { dir, paths } = modPlace(context);
    const [, register, plugin] = paths;
    try {
      const isOurs =
        holdsOnly(dir, paths) &&
        readText(register)?.startsWith('// Written by huebox (') &&
        JSON.parse(readText(plugin)).name === 'huebox-theme';
      return isOurs ? paths.filter((file) => fs.existsSync(file)) : [];
    } catch {
      return [];
    }
  },
};

const opencode = {
  id: 'opencode',
  label: 'OpenCode',
  switchNote: 'Restart OpenCode (v2 or later), then switch themes with /themes.',
  isFound: (context) => fs.existsSync(opencodeDir(context)) || Boolean(findOnPath(context, 'opencode')),
  plan(context, { palette, files }) {
    const { home, env } = context;
    const dir = opencodeDir(context);
    const theme = { path: path.join(dir, 'themes', `${palette.name}.json`), content: files[`opencode/${palette.name}.json`] };
    const config = path.join(dir, 'cli.json');
    const stateDir = env.XDG_STATE_HOME || path.join(home, '.local', 'state');
    const v1Files = [path.join(dir, 'tui.json'), path.join(stateDir, 'opencode', 'kv.json')];

    // OpenCode v2 carries v1 settings over only while cli.json does not exist, so don't create it first.
    if (!fs.existsSync(config) && v1Files.some((file) => fs.existsSync(file))) {
      return { files: [theme], notes: [`Restart OpenCode (v2 or later), run /themes and choose ${palette.name}.`] };
    }
    return {
      files: [theme],
      settings: [
        {
          path: config,
          format: 'json',
          keys: ['theme', 'name'],
          value: palette.name,
          initial: jsonConfig({ $schema: 'https://opencode.ai/v2/cli.json', theme: { name: palette.name } }),
        },
      ],
      notes: ['Restart OpenCode (v2 or later) to see it.'],
      liveNotes: ['Open windows change by themselves. If one does not, restart it.'],
    };
  },
};

const codex = {
  id: 'codex',
  label: 'Codex CLI',
  switchNote: 'Restart Codex CLI, then switch themes with /theme.',
  isFound: (context) => fs.existsSync(codexDir(context)) || Boolean(findOnPath(context, 'codex')),
  plan(context, { palette, files }) {
    refuseBuiltInName('Codex CLI', CODEX_THEMES, palette.name);
    const dir = codexDir(context);
    return {
      files: [{ path: path.join(dir, 'themes', `${palette.name}.tmTheme`), content: files[`codex/${palette.name}.tmTheme`] }],
      settings: [
        {
          path: path.join(dir, 'config.toml'),
          format: 'toml',
          keys: ['tui', 'theme'],
          value: palette.name,
          initial: `[tui]\ntheme = "${palette.name}"\n`,
        },
      ],
      notes: ['Restart Codex CLI to see it.'],
    };
  },
};

const pi = {
  id: 'pi',
  label: 'Pi',
  isLive: true,
  switchNote: 'Restart Pi or run /reload, then choose a theme in /settings.',
  revertNotes: ['Restart Pi or run /reload if it is still showing the old colors.'],
  isFound: (context) => fs.existsSync(piDir(context)) || Boolean(findOnPath(context, 'pi')),
  plan(context, { palette, files, slug }) {
    refuseBuiltInName('Pi', PI_THEMES, slug);
    const dir = piDir(context);
    // The setting and the file share the name inside the theme, so Pi finds it again on reload.
    const theme = { ...JSON.parse(files[`pi/${palette.name}.json`]), name: slug };
    return {
      files: [{ path: path.join(dir, 'themes', `${slug}.json`), content: jsonConfig(theme) }],
      settings: [
        {
          path: path.join(dir, 'settings.json'),
          format: 'pi',
          keys: ['theme'],
          value: slug,
          initial: jsonConfig({ theme: slug }),
        },
      ],
      notes: ['Restart Pi or run /reload if it is open. After that, open sessions change by themselves.'],
      liveNotes: ['Open sessions change by themselves.'],
    };
  },
  // A pair left pointing at a theme that is gone should not pass in silence.
  leftovers(context, themes, read) {
    try {
      const file = path.join(piDir(context), 'settings.json');
      const value = getJson(read(file) ?? '', ['theme']);
      if (!piThemeNames(value).some((name) => themes.includes(name))) return [];
      return [`The theme setting in ${file} still names a theme that was removed. Choose another in /settings.`];
    } catch {
      return [];
    }
  },
};

const antigravityCli = {
  id: 'antigravity-cli',
  label: 'Antigravity CLI',
  isLive: true,
  switchNote: 'Restart Antigravity CLI, then switch themes with /theme.',
  isFound: (context) => fs.existsSync(antigravityCliDir(context)) || Boolean(findOnPath(context, 'agy')),
  plan(context, { palette, files, slug }) {
    refuseBuiltInName('Antigravity CLI', ANTIGRAVITY_CLI_THEMES, slug);
    const dir = antigravityCliDir(context);
    const theme = { ...JSON.parse(files[`antigravity/cli/${palette.name}.json`]), name: slug };
    return {
      files: [{ path: path.join(dir, 'themes', `${slug}.json`), content: jsonConfig(theme) }],
      settings: [
        {
          path: path.join(dir, 'settings.json'),
          format: 'json',
          keys: ['colorScheme'],
          value: slug,
          initial: jsonConfig({ colorScheme: slug }),
        },
      ],
      notes: ['Restart Antigravity CLI once if it is open. It also recolors your terminal while it is open.'],
      liveNotes: ['Open windows change by themselves. Code colors may need a restart.'],
    };
  },
};

const windowsTerminal = {
  id: 'windows-terminal',
  label: 'Windows Terminal',
  switchNote: 'Restart Windows Terminal, then switch themes in Settings > Defaults > Appearance > Color scheme.',
  watchesSettings: true,
  isFound: (context) => context.platform === 'win32' && windowsTerminalSettings(context).length > 0,
  plan(context, { palette, files }) {
    if (context.platform !== 'win32') throw new Error('Windows Terminal is only for Windows.');
    const settings = windowsTerminalSettings(context);
    if (settings.length === 0) {
      throw new Error(
        'Windows Terminal settings were not found. Open Windows Terminal once so it creates them, then run this again.',
      );
    }
    const { displayName } = palette;
    refuseBuiltInName('Windows Terminal', WINDOWS_TERMINAL_SCHEMES, displayName);
    const profiles = [];
    for (const file of settings) {
      const found = readWindowsTerminalSettings(file);
      profiles.push(...found.profiles);
      if (found.schemes.some((scheme) => String(scheme?.name).toLowerCase() === displayName.toLowerCase())) {
        throw new Error(
          `${file} already has a color scheme called "${displayName}". Rename your palette or that scheme, then run this again.`,
        );
      }
    }
    const fragments = path.join(localAppData(context), 'Microsoft', 'Windows Terminal', 'Fragments', 'huebox');
    return {
      // Written before the setting: Windows Terminal reloads when settings.json changes.
      files: [{ path: path.join(fragments, `${palette.name}.json`), content: files[`windows-terminal/${palette.name}.json`] }],
      settings: settings.map((file) => ({
        path: file,
        format: 'json',
        keys: ['profiles', 'defaults', 'colorScheme'],
        value: displayName,
        initial: jsonConfig({ profiles: { defaults: { colorScheme: displayName } } }),
      })),
      notes: [
        'Open a new tab to see it. If the colors have not changed, restart Windows Terminal.',
        ...ownSchemeNote(profiles),
      ],
    };
  },
  // Windows Terminal shows a warning for a profile whose color scheme is gone.
  leftovers(context, schemes) {
    const profiles = windowsTerminalSettings(context).flatMap((file) => readWindowsTerminalSettings(file).profiles);
    return profiles
      .filter((profile) => [profile?.colorScheme, ...Object.values(profile?.colorScheme ?? {})].some((name) => schemes.includes(name)))
      .map(({ name }) => `The ${name ?? 'unnamed'} profile still uses a color scheme that was removed. Choose another for it.`);
  },
};

const iterm2 = {
  id: 'iterm2',
  label: 'iTerm2',
  holdsOne: true,
  isFound: (context) => context.platform === 'darwin' && fs.existsSync(itermDir(context)),
  plan(context, { palette, files }) {
    if (context.platform !== 'darwin') throw new Error('iTerm2 is only for macOS.');
    return {
      // One file for every theme, to go with the one Guid in it.
      files: [
        {
          path: path.join(itermDir(context), 'DynamicProfiles', 'huebox.json'),
          content: files[`iterm2/${palette.name}.json`],
        },
      ],
      notes: [
        `In iTerm2, open Settings > Profiles, select ${palette.displayName}, then Other Actions > Set as Default. ` +
          'You only need to do this once; later huebox themes update the same profile.',
      ],
    };
  },
};

function runPluginCommand({ run }, ...args) {
  const result = run('agy', ['plugin', ...args]);
  if (result.error?.code === 'ENOENT') {
    throw new Error('The agy command was not found. Install Antigravity CLI, which adds plugins to the app.');
  }
  if (result.error) throw result.error;
  const message = (result.stderr || result.stdout || '').trim();
  // Removed by the user in the meantime, which is what was asked for.
  if (result.status !== 0 && args[0] === 'uninstall' && /is not installed/.test(message)) return;
  if (result.status !== 0) throw new Error(message || `agy exited with ${result.status}`);
}

/*
 * Apps with their own way of installing a theme. `apply` returns what `revert` needs to know,
 * and is given huebox's record of the app, if any. `add` does so without replacing the applied theme.
 */
const antigravityApp = {
  id: 'antigravity-app',
  label: 'Antigravity App',
  switchNote: 'In the app, switch themes in Settings > Appearance > Preset.',
  isFound: (context) => fs.existsSync(path.join(context.home, '.gemini', 'antigravity')),
  describe: ({ palette }) => [{ action: 'install', path: `${palette.name}-theme (Antigravity plugin)` }],
  check: ({ palette }) => refuseBuiltInName('Antigravity App', ANTIGRAVITY_APP_THEMES, palette.displayName),
  add(context, { palette, files }, previous) {
    const plugin = `${palette.name}-theme`;
    const known = [previous, ...Object.values(previous?.installed ?? {})].find((theme) => theme?.plugin === plugin);
    const wasInstalled = known
      ? known.wasInstalled
      : fs.existsSync(path.join(context.home, '.gemini', 'config', 'plugins', plugin));

    const source = fs.mkdtempSync(path.join(os.tmpdir(), 'huebox-plugin-'));
    try {
      for (const [file, content] of Object.entries(files)) {
        if (!file.startsWith('antigravity/app/')) continue;
        const target = path.join(source, file.slice('antigravity/app/'.length));
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content);
      }
      const { logo } = JSON.parse(files['antigravity/app/plugin.json']);
      fs.mkdirSync(path.dirname(path.join(source, logo)), { recursive: true });
      fs.copyFileSync(path.join(PACKAGE_ROOT, 'antigravity', 'app', logo), path.join(source, logo));
      runPluginCommand(context, 'install', source);
    } finally {
      fs.rmSync(source, { recursive: true, force: true });
    }
    return { plugin, wasInstalled };
  },
  apply(context, theme, previous) {
    const record = this.add(context, theme, previous);
    const isReplaced = previous?.plugin && previous.plugin !== record.plugin && !previous.installed?.[previous.theme];
    if (isReplaced && !previous.wasInstalled) runPluginCommand(context, 'uninstall', previous.plugin);
    return {
      record,
      notes: [`In the app, open Settings > Appearance > Preset, choose ${theme.palette.displayName} and click Apply.`],
    };
  },
  revert(context, { plugin, wasInstalled }) {
    if (wasInstalled) return { notes: [`Kept the ${plugin} plugin, which was installed before huebox.`] };
    runPluginCommand(context, 'uninstall', plugin);
    return { notes: ['If the app still shows the theme, open Settings > Appearance > Preset and choose Default.'] };
  },
};

function copyToClipboard({ platform, run }, text) {
  const commands = {
    win32: [['clip']],
    darwin: [['pbcopy']],
  }[platform] ?? [['wl-copy'], ['xclip', '-selection', 'clipboard']];
  return commands.some(([command, ...args]) => {
    const result = run(command, args, { input: text, stdio: ['pipe', 'ignore', 'ignore'] });
    return !result.error && result.status === 0;
  });
}

// ChatGPT only takes a theme through its own import box, so there is nothing for huebox to record.
const chatgpt = {
  id: 'chatgpt',
  label: 'ChatGPT app',
  isManual: true,
  holdsOne: true,
  describe: () => [{ action: 'copy', path: 'the import text to your clipboard' }],
  apply(context, { palette, files }) {
    const text = files[`codex/${palette.name}-theme.txt`].trim();
    const steps = 'In the app, open Settings > Appearance, switch to Dark, choose Import theme and paste';
    return copyToClipboard(context, text)
      ? { notes: ['Copied the import text to your clipboard.', `${steps}.`] }
      : { notes: [`${steps} this text:`, text] };
  },
  revert: () => ({ notes: ['In the app, open Settings > Appearance and choose a built-in preset.'] }),
};

export const APPS = [
  claude, opencode, codex, antigravityCli, antigravityApp, pi, vscode, windowsTerminal, iterm2, ghostty, powershell,
  chatgpt,
];

// The names people use. One name can cover several apps; each app's own id works too.
const GROUPS = { antigravity: [antigravityCli, antigravityApp] };
export const APP_NAMES = [
  'claude', 'opencode', 'codex', 'antigravity', 'pi', 'vscode', 'windows-terminal', 'iterm2', 'ghostty', 'powershell',
  'chatgpt',
];

export const isAppName = (name) => APP_NAMES.includes(name) || APPS.some(({ id }) => id === name);

/** The apps behind the given names. For a group, just those that `isRelevant`, or all if none are. */
export function findApps(names, isRelevant) {
  const chosen = names.flatMap((name) => {
    if (!GROUPS[name]) return APPS.filter(({ id }) => id === name);
    const relevant = GROUPS[name].filter(isRelevant);
    return relevant.length ? relevant : GROUPS[name];
  });
  return APPS.filter((app) => chosen.includes(app));
}
