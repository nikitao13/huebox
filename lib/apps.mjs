import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Codex loads its own theme when a custom one has the same name.
const CODEX_THEMES = `ansi base16 base16-eighties-dark base16-mocha-dark base16-ocean-dark base16-ocean-light base16-256
  catppuccin-frappe catppuccin-latte catppuccin-macchiato catppuccin-mocha coldark-cold coldark-dark dark-neon dracula
  github gruvbox-dark gruvbox-light inspired-github 1337 monokai-extended monokai-extended-bright
  monokai-extended-light monokai-extended-origin nord one-half-dark one-half-light solarized-dark solarized-light
  sublime-snazzy two-dark zenburn`.split(/\s+/);
const ANTIGRAVITY_CLI_THEMES = ['adaptive', 'dark', 'light', 'terminal'];
// Antigravity App ignores a plugin theme that uses one of these labels.
const ANTIGRAVITY_APP_THEMES = [
  'Default', 'Catppuccin', 'Everforest', 'Gruvbox Material', 'Default Light', 'Legacy Light', 'One Light',
  'Solarized Light', 'Default Dark', 'Legacy Dark', 'Dracula', 'Monokai', 'Nord', 'One Dark Pro', 'Solarized Dark',
  'Tokyo Night', 'Vesper',
];

function isOnPath({ env, platform }, command) {
  const extensions = platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  return (env.PATH ?? env.Path ?? '')
    .split(path.delimiter)
    .filter(Boolean)
    .some((dir) => extensions.some((extension) => fs.existsSync(path.join(dir, command + extension))));
}

function refuseBuiltInName(app, names, name) {
  if (names.some((builtIn) => builtIn.toLowerCase() === name.toLowerCase())) {
    throw new Error(`${app} already has a built-in theme called "${name}". Rename your palette to use it here.`);
  }
}

const jsonConfig = (value) => `${JSON.stringify(value, null, 2)}\n`;

const claudeDir = ({ home, env }) => env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
const opencodeDir = ({ home, env }) => path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'opencode');
const codexDir = ({ home, env }) => env.CODEX_HOME || path.join(home, '.codex');
const antigravityCliDir = ({ home }) => path.join(home, '.gemini', 'antigravity-cli');

/*
 * Apps that read a theme file and a setting naming it. `plan` says what both should be:
 *   theme:   { path, content }
 *   setting: { path, format, keys, value, initial }, where `initial` is used when there is no config yet
 */
const claude = {
  id: 'claude',
  label: 'Claude Code',
  isFound: (context) => fs.existsSync(claudeDir(context)) || isOnPath(context, 'claude'),
  plan(context, { palette, files }) {
    const dir = claudeDir(context);
    const value = `custom:${palette.name}`;
    return {
      theme: { path: path.join(dir, 'themes', `${palette.name}.json`), content: files[`claude/${palette.name}.json`] },
      setting: {
        path: path.join(dir, 'settings.json'),
        format: 'json',
        keys: ['theme'],
        value,
        initial: jsonConfig({ theme: value }),
      },
      notes: ['Restart Claude Code to see it.'],
    };
  },
};

const opencode = {
  id: 'opencode',
  label: 'OpenCode',
  isFound: (context) => fs.existsSync(opencodeDir(context)) || isOnPath(context, 'opencode'),
  plan(context, { palette, files }) {
    const { home, env } = context;
    const dir = opencodeDir(context);
    const theme = { path: path.join(dir, 'themes', `${palette.name}.json`), content: files[`opencode/${palette.name}.json`] };
    const config = path.join(dir, 'cli.json');
    const stateDir = env.XDG_STATE_HOME || path.join(home, '.local', 'state');
    const v1Files = [path.join(dir, 'tui.json'), path.join(stateDir, 'opencode', 'kv.json')];

    // OpenCode v2 carries v1 settings over only while cli.json does not exist, so don't create it first.
    if (!fs.existsSync(config) && v1Files.some((file) => fs.existsSync(file))) {
      return { theme, notes: [`Restart OpenCode (v2 or later), run /themes and choose ${palette.name}.`] };
    }
    return {
      theme,
      setting: {
        path: config,
        format: 'json',
        keys: ['theme', 'name'],
        value: palette.name,
        initial: jsonConfig({ $schema: 'https://opencode.ai/v2/cli.json', theme: { name: palette.name } }),
      },
      notes: ['Restart OpenCode (v2 or later) to see it.'],
    };
  },
};

const codex = {
  id: 'codex',
  label: 'Codex CLI',
  isFound: (context) => fs.existsSync(codexDir(context)) || isOnPath(context, 'codex'),
  plan(context, { palette, files }) {
    refuseBuiltInName('Codex CLI', CODEX_THEMES, palette.name);
    const dir = codexDir(context);
    return {
      theme: { path: path.join(dir, 'themes', `${palette.name}.tmTheme`), content: files[`codex/${palette.name}.tmTheme`] },
      setting: {
        path: path.join(dir, 'config.toml'),
        format: 'toml',
        keys: ['tui', 'theme'],
        value: palette.name,
        initial: `[tui]\ntheme = "${palette.name}"\n`,
      },
      notes: ['Restart Codex CLI to see it.'],
    };
  },
};

const antigravityCli = {
  id: 'antigravity-cli',
  label: 'Antigravity CLI',
  isFound: (context) => fs.existsSync(antigravityCliDir(context)) || isOnPath(context, 'agy'),
  plan(context, { palette, files }) {
    refuseBuiltInName('Antigravity CLI', ANTIGRAVITY_CLI_THEMES, palette.name);
    const dir = antigravityCliDir(context);
    return {
      theme: {
        path: path.join(dir, 'themes', `${palette.name}.json`),
        content: files[`antigravity/cli/${palette.name}.json`],
      },
      setting: {
        path: path.join(dir, 'settings.json'),
        format: 'json',
        keys: ['colorScheme'],
        value: palette.name,
        initial: jsonConfig({ colorScheme: palette.name }),
      },
      notes: ['Restart Antigravity CLI to see it. It also recolors your terminal while it is open.'],
    };
  },
};

function runPluginCommand({ run }, ...args) {
  const result = run('agy', ['plugin', ...args]);
  if (result.error?.code === 'ENOENT') {
    throw new Error('The agy command was not found. Install Antigravity CLI, which adds plugins to the app.');
  }
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error((result.stderr || result.stdout).trim() || `agy exited with ${result.status}`);
}

/*
 * Apps with their own way of installing a theme. `apply` returns what `revert` needs to know,
 * and is given the record of the theme it replaces, if any.
 */
const antigravityApp = {
  id: 'antigravity-app',
  label: 'Antigravity App',
  isFound: (context) => fs.existsSync(path.join(context.home, '.gemini', 'antigravity')),
  describe: ({ palette }) => [{ action: 'install', path: `${palette.name}-theme (Antigravity plugin)` }],
  check: ({ palette }) => refuseBuiltInName('Antigravity App', ANTIGRAVITY_APP_THEMES, palette.displayName),
  apply(context, { palette, files }, previous) {
    const plugin = `${palette.name}-theme`;
    const wasInstalled =
      previous?.plugin === plugin
        ? previous.wasInstalled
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
    if (previous && previous.plugin !== plugin && !previous.wasInstalled) {
      runPluginCommand(context, 'uninstall', previous.plugin);
    }
    return {
      record: { plugin, wasInstalled },
      notes: [`In the app, open Settings > Appearance > Preset, choose ${palette.displayName} and click Apply.`],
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

export const APPS = [claude, opencode, codex, antigravityCli, antigravityApp, chatgpt];

// The names people use. One name can cover several apps; each app's own id works too.
const GROUPS = { antigravity: [antigravityCli, antigravityApp] };
export const APP_NAMES = ['claude', 'opencode', 'codex', 'antigravity', 'chatgpt'];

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
