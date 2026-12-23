// Rules about the repository itself: what it ships, what it must never hold, and what its git hooks let through.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ROOT } from './helpers.mjs';

// a git hook that runs the tests sets variables that would point git somewhere else
const gitless = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));

const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, env: gitless(), encoding: 'utf8' })
  .split('\0')
  // a tracked file may be deleted in the working tree
  .filter((file) => file && fs.existsSync(path.join(ROOT, file)));

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const manifest = JSON.parse(read('package.json'));

test('huebox has no dependencies and only imports node: or its own files', () => {
  const declared = Object.keys(manifest).filter((key) => /dependencies/i.test(key));
  assert.deepEqual(declared, [], 'package.json must not declare dependencies');

  const scripts = tracked.filter((file) => /^(bin|lib|scripts)\/.*\.[cm]?js$/.test(file));
  assert.ok(scripts.includes('bin/huebox.mjs'));
  const forms = [
    /(?:^|;)\s*(?:import|export)\b[^'"`;()=]*?\bfrom\s*(['"])(.*?)\1/gm,
    /(?:^|;)\s*import\s*(['"])(.*?)\1/gm,
    // a specifier that is not a plain string can't be checked, so it fails too
    /\b(?:import|require)\s*\(\s*(['"]?)([^'")]*)\1/g,
  ];
  const foreign = scripts.flatMap((file) =>
    forms.flatMap((form) =>
      [...read(file).matchAll(form)]
        .filter(([, quote, specifier]) => !quote || !/^(node:|\.\.?\/)/.test(specifier))
        .map(([, , specifier]) => `${file}: ${specifier}`),
    ),
  );
  assert.deepEqual(foreign, []);
});

test('package.json has no script that runs when huebox is installed', () => {
  const lifecycle = ['preinstall', 'install', 'postinstall', 'prepare'];
  assert.deepEqual(lifecycle.filter((name) => name in (manifest.scripts ?? {})), []);
});

test('no .env file, .npmrc or credential is tracked', () => {
  const secretFiles = tracked.filter((file) => /^(\.env.*|\.npmrc)$/i.test(path.basename(file)));
  assert.deepEqual(secretFiles, []);

  // each prefix is split from its body so that this file does not match itself
  const shapes = {
    'npm token': new RegExp('npm' + '_[A-Za-z0-9]{36}'),
    'GitHub token': new RegExp('gh' + '[pousr]_[A-Za-z0-9]{36}|github' + '_pat_[A-Za-z0-9_]{22,}'),
    'Anthropic key': new RegExp('sk-' + 'ant-[A-Za-z0-9_-]{32,}'),
    'OpenAI key': new RegExp('(?<![A-Za-z0-9])sk-' + '(?:(?:proj|svcacct)-[A-Za-z0-9_-]{40,}|[A-Za-z0-9]{48})'),
    'AWS access key': new RegExp('\\b(?:AKIA|ASIA)' + '[0-9A-Z]{16}\\b'),
    'AWS secret key': new RegExp('aws_secret_access_key' + '["\']?\\s*[:=]\\s*["\']?[A-Za-z0-9/+]{40}', 'i'),
    'private key': new RegExp('-----BEGIN ' + '(?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----'),
  };
  const found = tracked.flatMap((file) => {
    const content = fs.readFileSync(path.join(ROOT, file));
    if (content.includes(0)) return []; // binary
    const text = content.toString('utf8');
    // the matched text stays out of the report, which may end up in a public CI log
    return Object.keys(shapes)
      .filter((name) => shapes[name].test(text))
      .map((name) => `${file}: ${name}`);
  });
  assert.deepEqual(found, []);
});

test('workflows never use an npm token', () => {
  const workflows = tracked.filter((file) => /^\.github\/workflows\/.*\.ya?ml$/.test(file));
  assert.ok(workflows.length > 0);
  const found = workflows.filter((file) => /NODE_AUTH_TOKEN|NPM_TOKEN|_authToken/i.test(read(file)));
  assert.deepEqual(found, []);
});

// Git for Windows ships sh but does not always put it on PATH.
function findShell() {
  const works = (shell) => spawnSync(shell, ['-c', 'exit 0']).status === 0;
  if (works('sh')) return 'sh';
  let folder = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim();
  while (folder !== path.dirname(folder)) {
    folder = path.dirname(folder);
    for (const candidate of ['usr/bin/sh.exe', 'bin/sh.exe']) {
      const shell = path.join(folder, candidate);
      if (fs.existsSync(shell) && works(shell)) return shell;
    }
  }
  throw new Error('these tests run the git hooks and need sh: none on PATH or beside `git --exec-path`');
}

// Runs a sh script with `first` and then sh's own folder (for grep) at the front of PATH.
const shell = findShell();

function sh(script, { args = [], cwd = ROOT, env = {}, first = [], input = '' } = {}) {
  const merged = { ...gitless(), ...env };
  const pathNames = Object.keys(merged).filter((name) => name.toUpperCase() === 'PATH');
  const current = merged[pathNames[0]] ?? '';
  for (const name of pathNames) delete merged[name];
  const own = path.isAbsolute(shell) ? [path.dirname(shell)] : [];
  merged.PATH = [...first, ...own, current].join(path.delimiter);
  const result = spawnSync(shell, ['-c', script, 'sh', ...args], { cwd, env: merged, input, encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

function tempFolder(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'huebox-rules-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  return folder;
}

const hook = (name) => path.join(ROOT, '.githooks', name).replaceAll('\\', '/');

const workflowPatterns = (file) =>
  [...read(`.github/workflows/${file}`).matchAll(/grep -Eq '([^']+)'/g)].map(([, source]) => new RegExp(source));

// One sh process for the whole table: it prints the exit status of the hook for each commit message.
function commitStatuses(t, messages) {
  const folder = tempFolder(t);
  messages.forEach((message, index) => fs.writeFileSync(path.join(folder, `${index}`), message));
  const { stdout } = sh(
    'i=0; while [ $i -lt "$2" ]; do sh "$1" $i >/dev/null 2>&1; echo $?; i=$((i+1)); done',
    { args: [hook('commit-msg'), `${messages.length}`], cwd: folder },
  );
  return stdout.trim().split('\n').map(Number);
}

test('the pre-push hook and the branch-name workflow agree on branch names', () => {
  const branches = {
    'feat/new-theme': true,
    'fix/windows-terminal-fragment': true,
    'chore/a': true,
    'docs/read_me': true,
    'refactor/v1.2': true,
    'test/9': true,
    'release/0.7.0': true,
    'dependabot/github_actions/actions/checkout-7': true,
    'my-branch': false,
    'perf/faster': false,
    'feature/new-theme': false,
    'feat/': false,
    'feat/New-Theme': false,
    'feat/-lead': false,
    'feat/a/b': false,
    'Feat/thing': false,
    'wip/feat/thing': false,
  };
  const names = Object.keys(branches);
  const zero = '0'.repeat(40);
  const { stdout } = sh(
    `while read -r b; do echo "refs/heads/x ${'1'.repeat(40)} refs/heads/$b ${zero}" | sh "$1" >/dev/null 2>&1; echo $?; done`,
    { args: [hook('pre-push')], input: `${names.join('\n')}\n` },
  );
  const patterns = workflowPatterns('branch-name.yml');
  assert.equal(patterns.length, 1);
  const accepted = stdout.trim().split('\n').map((status) => status === '0');
  assert.deepEqual(Object.fromEntries(names.map((name, i) => [name, accepted[i]])), branches, 'pre-push');
  assert.deepEqual(Object.fromEntries(names.map((name) => [name, patterns[0].test(name)])), branches, 'workflow');
});

test('the commit-msg hook and the pr-title workflow agree on titles', (t) => {
  const titles = {
    'feat: add nine themes': true,
    'fix(windows-terminal): keep existing defaults': true,
    'chore(deps/dev_1.x): bump': true,
    'docs: README wording': false,
    'docs: fix the README': true,
    'refactor: 2 helpers': true,
    'test: cover sh': true,
    'release: 0.7.0': true,
    'add nine themes': false,
    'release 0.7.0': false,
    'perf: faster': false,
    'Feat: add themes': false,
    'feat: Add themes': false,
    'feat:add themes': false,
    'feat : add themes': false,
    'feat(): add themes': false,
    'feat(Windows): add themes': false,
    'feat!: add themes': false,
    'feat: add themes.': false,
    'feat: ': false,
  };
  const names = Object.keys(titles);
  const statuses = commitStatuses(t, names.map((title) => `${title}\n`));
  const [form, period, ...others] = workflowPatterns('pr-title.yml');
  assert.ok(form && period && others.length === 0, 'pr-title.yml should hold two patterns');
  assert.deepEqual(Object.fromEntries(names.map((name, i) => [name, statuses[i] === 0])), titles, 'commit-msg');
  const workflow = (name) => form.test(name) && !period.test(name);
  assert.deepEqual(Object.fromEntries(names.map((name) => [name, workflow(name)])), titles, 'workflow');
});

test('the commit-msg hook lets git write its own subjects and skips comments', (t) => {
  const messages = {
    "Merge branch 'main' into feat/x\n": 0,
    'Revert "feat: add themes"\n': 0,
    'fixup! feat: add themes\n': 0,
    'squash! feat: add themes\n': 0,
    'amend! feat: add themes\n': 0,
    '\n# Please enter the commit message.\n\nfeat: add themes\n\nAny Body.\n': 0,
    'feat: add themes\r\n': 0,
    'feat: add themes': 0,
    '# feat: add themes\nAdd themes\n': 1,
    'Add themes\n\nfeat: add themes\n': 1,
    'feat: add themes. \n': 1,
    '': 1,
  };
  const statuses = commitStatuses(t, Object.keys(messages));
  assert.deepEqual(Object.fromEntries(Object.keys(messages).map((m, i) => [m, statuses[i]])), messages);
});

test('the pre-push hook runs the CI checks before main is pushed, and only then', (t) => {
  const folder = tempFolder(t);
  const bin = path.join(folder, 'bin');
  const repo = path.join(folder, 'repo');
  fs.mkdirSync(bin);
  execFileSync('git', ['init', '--quiet', repo], { env: gitless() });
  // the stub logs its arguments and any git variable that reached it, and fails on request
  fs.writeFileSync(
    path.join(bin, 'npm'),
    '#!/bin/sh\necho "$*${GIT_DIR:+ GIT_DIR}" >> "$NPM_LOG"\n[ "$*" != "$NPM_FAIL" ]\n',
    { mode: 0o755 },
  );
  const log = path.join(folder, 'log');
  const push = (refs, fail = '') => {
    fs.writeFileSync(log, '');
    const { status } = sh('sh "$1"', {
      args: [hook('pre-push')],
      cwd: repo,
      env: { GIT_DIR: path.join(repo, '.git'), NPM_LOG: log.replaceAll('\\', '/'), NPM_FAIL: fail },
      first: [bin],
      input: refs.map(([ref, sha]) => `refs/heads/x ${sha} ${ref} ${'0'.repeat(40)}\n`).join(''),
    });
    return { passed: status === 0, ran: fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) };
  };
  const main = ['refs/heads/main', '1'.repeat(40)];
  const branch = ['refs/heads/feat/x', '1'.repeat(40)];
  const all = ['run check', 'test', 'pack --dry-run'];

  assert.deepEqual(push([main]), { passed: true, ran: all });
  assert.deepEqual(push([main, branch, main]), { passed: true, ran: all }, 'once, however many refs');
  all.forEach((command, i) => {
    assert.deepEqual(push([main], command), { passed: false, ran: all.slice(0, i + 1) }, `npm ${command} fails`);
  });
  assert.deepEqual(push([branch]), { passed: true, ran: [] });
  assert.deepEqual(push([['refs/tags/v1.0.0', '1'.repeat(40)]]), { passed: true, ran: [] });
  assert.deepEqual(push([['refs/heads/main', '0'.repeat(40)]]), { passed: true, ran: [] }, 'deleting main');
  assert.deepEqual(push([main, ['refs/heads/bad', '1'.repeat(40)]]), { passed: false, ran: [] }, 'bad name first');
});

// docs/developing.md points at these headers instead of listing the files
test('every file in lib/ starts with a comment that says what it is for', () => {
  const sources = tracked.filter((file) => /^lib\/(preview\/)?[^/]+\.mjs$/.test(file));
  assert.ok(sources.includes('lib/apps.mjs') && sources.includes('lib/preview/page.mjs'));
  const bare = sources.filter((file) => !/^\s*\/[/*]/.test(read(file)));
  assert.deepEqual(bare, []);
});
