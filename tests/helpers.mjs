// Shared by the tests that run huebox against a throwaway home folder.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const BIN = path.join(ROOT, 'bin/huebox.mjs');

export function palette(name = 'fixture', displayName = 'Fixture') {
  return { ...JSON.parse(fs.readFileSync(path.join(ROOT, 'themes/clawd.json'), 'utf8')), name, displayName };
}

// A throwaway home folder, with no real app or config in reach.
export function sandbox(t, { env = {}, run } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'huebox-home-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const calls = [];
  const context = {
    home,
    env: { PATH: '', ...env },
    platform: process.platform,
    run: (command, args, options) => {
      calls.push([command, ...args]);
      return run ? run(command, args, options) : { status: 0, stdout: '', stderr: '' };
    },
  };
  const at = (relativePath) => path.join(home, relativePath);
  return {
    context,
    calls,
    at,
    exists: (relativePath) => fs.existsSync(at(relativePath)),
    read: (relativePath) => fs.readFileSync(at(relativePath), 'utf8'),
    write: (relativePath, content) => {
      fs.mkdirSync(path.dirname(at(relativePath)), { recursive: true });
      fs.writeFileSync(at(relativePath), content);
    },
    // Everything in the home folder apart from huebox's own records.
    snapshot: () =>
      Object.fromEntries(
        fs
          .readdirSync(home, { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile())
          .map((entry) => path.join(entry.parentPath ?? entry.path, entry.name))
          .filter((file) => !file.startsWith(path.join(home, '.huebox')))
          .sort()
          .map((file) => [path.relative(home, file).replaceAll('\\', '/'), fs.readFileSync(file, 'utf8')]),
      ),
  };
}

export const CONFIGS = {
  '.claude/settings.json': '{\n  "theme": "dark",\n  "model": "opus"\n}\n',
  '.config/opencode/cli.json': '{\n  // mine\n  "theme": { "name": "nord", "mode": "dark" }\n}\n',
  '.codex/config.toml': 'model = "x" # mine\n\n[tui]\nnotifications = true\n',
  '.gemini/antigravity-cli/settings.json': '{\n  "colorScheme": "tokyo night",\n  "editor": "vim"\n}\n',
  '.pi/agent/settings.json': '{\n  "theme": "system",\n  "defaultModel": "opus"\n}\n',
};

export function writeConfigs(box) {
  for (const [file, content] of Object.entries(CONFIGS)) box.write(file, content);
}

/*
 * Windows Terminal is found in %LOCALAPPDATA%, and the settings of VS Code and its relatives in %APPDATA%, so
 * a command run by a test must never see the real ones.
 * Windows ignores the case of variable names, so every spelling is dropped before setting ours.
 */
export function sandboxAppData(env, home) {
  for (const name of Object.keys(env)) {
    if (['APPDATA', 'LOCALAPPDATA'].includes(name.toUpperCase())) delete env[name];
  }
  env.APPDATA = path.join(home, 'AppData', 'Roaming');
  env.LOCALAPPDATA = path.join(home, 'AppData', 'Local');
  return env;
}

export function cliEnv(box) {
  const env = { ...process.env, HOME: box.context.home, USERPROFILE: box.context.home, PATH: '' };
  for (const name of [
    'CODEX_HOME', 'XDG_CONFIG_HOME', 'XDG_STATE_HOME', 'HUEBOX_HOME', 'CLAUDE_CONFIG_DIR', 'PI_CODING_AGENT_DIR',
  ]) {
    delete env[name];
  }
  // Anything the test set on the sandbox applies to the command too.
  return { ...sandboxAppData(env, box.context.home), ...box.context.env };
}

export function cli(box, ...args) {
  return spawnSync(process.execPath, [BIN, ...args], { env: cliEnv(box), encoding: 'utf8' });
}

/** For a command that keeps running. */
export function startCli(box, ...args) {
  return spawn(process.execPath, [BIN, ...args], { env: cliEnv(box) });
}
