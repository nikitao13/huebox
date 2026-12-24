import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { fromOklch, mix, toOklch } from '../lib/color.mjs';
import { resolvePalette } from '../lib/palette.mjs';
import { buildTheme, generateThemeFiles } from '../scripts/build-theme.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PALETTE_PATH = path.join(ROOT, 'themes/clawd.json');
const MANIFEST_NAME = '.theme-manifest.json';

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function basePalette() {
  return readJson(PALETTE_PATH);
}

// A fixed identity, so these tests keep passing after themes/clawd.json is renamed or re-described.
function fixturePalette() {
  const palette = basePalette();
  palette.name = 'fixture';
  palette.displayName = 'Fixture';
  palette.description = 'A theme used by the tests.';
  palette.plugin.tags = ['charcoal', 'clay'];
  return palette;
}

// Every role gets a different color, so one wired to the wrong palette key cannot go unnoticed.
function uniqueColorPalette() {
  const palette = fixturePalette();
  const resolved = resolvePalette(palette);
  let next = 1;
  const color = (suffix = '') => {
    const value = `#${(next * 0x010203).toString(16).padStart(6, '0').toUpperCase()}${suffix}`;
    next += 1;
    return value;
  };
  // The background is numbered first, which makes it the darkest.
  for (const key of Object.keys(palette.colors)) palette.colors[key] = color();
  for (const section of ['core', 'ui', 'alpha', 'syntax', 'diff', 'shades']) {
    palette.overrides[section] = {};
    for (const key of Object.keys(resolved[section])) {
      if (section === 'core' && ['canvas', 'text', 'accent'].includes(key)) continue;
      palette.overrides[section][key] = color(section === 'alpha' ? '1a' : '');
    }
  }
  return palette;
}

function normalizeEol(value) {
  return value.replaceAll('\r\n', '\n');
}

function makeTempDir(prefix = 'huebox-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function removeDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

// The mod is a module of its own, so it is loaded from a file, the way Claude Code loads it.
async function loadMod(source) {
  const dir = makeTempDir();
  try {
    const file = path.join(dir, 'register.mjs');
    fs.writeFileSync(file, source);
    const { register } = await import(pathToFileURL(file).href);
    const hooks = {};
    register((event, hook) => (hooks[event] = hook));
    return hooks;
  } finally {
    removeDir(dir);
  }
}

function customPalette() {
  const palette = fixturePalette();
  palette.name = 'midnight-owl';
  palette.displayName = 'Midnight & Owl';
  palette.description = 'A cool midnight theme with clay highlights.';
  Object.assign(palette.colors, { background: '#101010', text: '#F5F5F5', accent: '#FF8800' });
  Object.assign(palette.overrides.core, {
    surface: '#161616',
    raised: '#242424',
    border: '#202020',
    lineNumber: '#555555',
    textSecondary: '#A0A0A0',
    textMuted: '#707070',
    accentHover: '#CC6600',
    accentSoft: '#FFAA55',
    accentTint: '#FFCC99',
  });
  Object.assign(palette.overrides.ui, {
    link: '#6699FF',
    success: '#44DD88',
    warning: '#FFCC00',
    error: '#FF5566',
    searchActive: '#454545',
  });
  Object.assign(palette.overrides.syntax, {
    keyword: '#00FFAA',
    string: '#AABBCC',
    tag: '#123456',
    attrName: '#654321',
  });
  Object.assign(palette.overrides.diff, {
    added: '#00CC44',
    removed: '#DD2244',
    addedBg: '#003300',
    removedBg: '#330011',
  });
  palette.overrides.shades.gray500 = '#333333';
  return palette;
}

test('checked-in theme files match themes/clawd.json', () => {
  const palette = basePalette();
  const generated = generateThemeFiles(palette);

  for (const [relativePath, expected] of Object.entries(generated)) {
    const absolutePath = path.join(ROOT, relativePath);
    assert.ok(fs.existsSync(absolutePath), `${relativePath} should exist`);
    const actual = fs.readFileSync(absolutePath, 'utf8');
    assert.equal(normalizeEol(actual), normalizeEol(expected), `${relativePath} is out of date`);
  }

  const manifest = readJson(path.join(ROOT, MANIFEST_NAME));
  assert.deepEqual(manifest.files, Object.keys(generated));
  assert.equal(manifest.generatedBy, 'scripts/build-theme.mjs');

  const check = buildTheme({ palette, outDir: ROOT, check: true });
  assert.equal(check.ok, true);
  assert.deepEqual(check.mismatches, []);
});

test('generated files have valid formats and the expected structure', () => {
  const input = fixturePalette();
  const palette = resolvePalette(input);
  const files = generateThemeFiles(input);

  const opencode = JSON.parse(files['opencode/fixture.json']);
  assert.equal(opencode.$schema, 'https://opencode.ai/theme.json');
  assert.equal(opencode.dark.hue.gray[900], palette.core.canvas);
  assert.equal(opencode.dark.hue.orange[400], palette.core.accent);
  assert.equal(opencode.dark.syntax.keyword, palette.syntax.keyword);
  assert.equal(opencode.dark.diff.text.added, palette.diff.added);

  const agCli = JSON.parse(files['antigravity/cli/fixture.json']);
  assert.equal(agCli.name, 'fixture');
  assert.equal(agCli.colors.bg, palette.core.canvas);
  assert.equal(agCli.code.keyword, palette.syntax.keyword);

  const agApp = JSON.parse(files['antigravity/app/themes/fixture-dark.json']);
  assert.equal(agApp.id, 'fixture-dark');
  assert.equal(agApp.label, 'Fixture');
  assert.equal(agApp.seeds.background, palette.core.canvas);
  assert.equal(agApp.seeds.primary, palette.core.accent);
  assert.equal(agApp.seeds.border, palette.alpha.border);
  assert.equal(agApp.syntax.regex, palette.syntax.regex);

  const plugin = JSON.parse(files['antigravity/app/plugin.json']);
  assert.equal(plugin.name, 'fixture-theme');
  assert.equal(plugin.displayName, 'Fixture');
  assert.deepEqual(plugin.keywords, ['theme', 'fixture', 'dark', 'charcoal', 'clay']);

  const tmTheme = files['codex/fixture.tmTheme'];
  assert.match(tmTheme, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(tmTheme, /<key>name<\/key><string>Fixture<\/string>/);
  assert.match(tmTheme, new RegExp(`<key>foreground</key><string>${palette.core.accent}</string>`));
  assert.match(tmTheme, new RegExp(`<key>foreground</key><string>${palette.syntax.keyword}</string>`));
  assert.match(tmTheme, /<\/plist>\n$/);

  const share = files['codex/fixture-theme.txt'];
  const prefix = 'codex-theme-v1:';
  assert.ok(share.startsWith(prefix));
  assert.ok(share.endsWith('\n'));
  const parsedShare = JSON.parse(share.slice(prefix.length));
  assert.equal(parsedShare.codeThemeId, 'codex');
  assert.equal(parsedShare.theme.accent, palette.core.accent);
  assert.equal(parsedShare.theme.surface, palette.core.canvas);
  assert.equal(parsedShare.theme.semanticColors.diffAdded, palette.diff.added);

  const pi = JSON.parse(files['pi/fixture.json']);
  assert.equal(pi.$schema, 'https://pi.dev/schemas/theme.schema.json');
  assert.equal(pi.name, 'fixture');
  assert.equal(pi.appearance, 'dark');
  assert.equal(pi.colors.accent, palette.core.accent);
  assert.equal(pi.colors.syntaxKeyword, palette.syntax.keyword);

  const paletteSvg = files['assets/palette.svg'];
  assert.match(paletteSvg, /aria-label="Fixture core palette"/);
  assert.match(paletteSvg, new RegExp(`fill="${palette.core.accent}"`));
  assert.match(paletteSvg, new RegExp(palette.core.canvas));

  const syntaxSvg = files['assets/syntax.svg'];
  assert.match(syntaxSvg, /aria-label="Fixture syntax colors"/);
  assert.match(syntaxSvg, new RegExp(palette.syntax.keyword));
  assert.match(syntaxSvg, new RegExp(palette.diff.added));
});

test('buildTheme is idempotent and check mode detects drift without writing', () => {
  const palette = fixturePalette();
  const outDir = makeTempDir();
  try {
    const first = buildTheme({ palette, outDir });
    assert.equal(first.ok, true);
    assert.ok(first.written.length > 0);

    const second = buildTheme({ palette, outDir });
    assert.equal(second.ok, true);
    assert.deepEqual(second.written, []);
    assert.deepEqual(second.removed, []);

    const checkClean = buildTheme({ palette, outDir, check: true });
    assert.equal(checkClean.ok, true);

    const target = path.join(outDir, 'opencode/fixture.json');
    const original = fs.readFileSync(target, 'utf8');
    fs.writeFileSync(target, `${original}\n// drift`, 'utf8');

    const checkDrifted = buildTheme({ palette, outDir, check: true });
    assert.equal(checkDrifted.ok, false);
    assert.deepEqual(checkDrifted.mismatches, ['opencode/fixture.json (out of date)']);
    assert.equal(fs.readFileSync(target, 'utf8'), `${original}\n// drift`);

    fs.rmSync(target);
    const checkMissing = buildTheme({ palette, outDir, check: true });
    assert.equal(checkMissing.ok, false);
    assert.ok(checkMissing.mismatches.includes('opencode/fixture.json (missing)'));
  } finally {
    removeDir(outDir);
  }
});

test('a custom palette regenerates every platform and removes stale generated files', () => {
  const outDir = makeTempDir();
  try {
    buildTheme({ palette: fixturePalette(), outDir });

    const palette = customPalette();
    const result = buildTheme({ palette, outDir });
    assert.equal(result.ok, true);

    const stale = [
      'opencode/fixture.json',
      'antigravity/cli/fixture.json',
      'antigravity/app/themes/fixture-dark.json',
      'claude/fixture.json',
      'codex/fixture.tmTheme',
      'codex/fixture-theme.txt',
      'pi/fixture.json',
      'windows-terminal/fixture.json',
      'iterm2/fixture.json',
      'ghostty/fixture',
      'claude/desktop/fixture.js',
      'vscode/fixture-color-theme.json',
      'powershell/fixture.ps1',
    ];
    for (const relativePath of stale) {
      assert.equal(fs.existsSync(path.join(outDir, relativePath)), false, `${relativePath} should be removed`);
      assert.ok(result.removed.includes(relativePath), `${relativePath} should be reported as removed`);
    }

    const newFiles = [
      'opencode/midnight-owl.json',
      'antigravity/cli/midnight-owl.json',
      'antigravity/app/themes/midnight-owl-dark.json',
      'antigravity/app/plugin.json',
      'claude/midnight-owl.json',
      'codex/midnight-owl.tmTheme',
      'codex/midnight-owl-theme.txt',
      'pi/midnight-owl.json',
      'windows-terminal/midnight-owl.json',
      'iterm2/midnight-owl.json',
      'ghostty/midnight-owl',
      'claude/desktop/midnight-owl.js',
      'claude/desktop/plugin.json',
      'claude/desktop/hooks.json',
      'vscode/midnight-owl-color-theme.json',
      'vscode/package.json',
      'powershell/midnight-owl.ps1',
      'assets/palette.svg',
      'assets/syntax.svg',
    ];
    for (const relativePath of newFiles) {
      assert.ok(fs.existsSync(path.join(outDir, relativePath)), `${relativePath} should exist`);
    }

    const opencode = readJson(path.join(outDir, 'opencode/midnight-owl.json'));
    assert.equal(opencode.dark.hue.gray[900], '#101010');
    assert.equal(opencode.dark.hue.gray[500], '#333333');
    assert.equal(opencode.dark.hue.orange[400], '#FF8800');
    assert.equal(opencode.dark.hue.blue[200], '#6699FF');
    assert.equal(opencode.dark.syntax.keyword, '#00FFAA');
    assert.equal(opencode.dark.diff.text.added, '#00CC44');

    const agCli = readJson(path.join(outDir, 'antigravity/cli/midnight-owl.json'));
    assert.equal(agCli.name, 'midnight-owl');
    assert.equal(agCli.colors.bg, '#101010');
    assert.equal(agCli.colors.accent, '#FF8800');
    assert.equal(agCli.colors.linkFg, '#6699FF');
    assert.equal(agCli.colors.searchActiveBg, '#454545');
    assert.equal(agCli.code.keyword, '#00FFAA');
    assert.equal(agCli.code.tag, '#123456');

    const agApp = readJson(path.join(outDir, 'antigravity/app/themes/midnight-owl-dark.json'));
    assert.equal(agApp.id, 'midnight-owl-dark');
    assert.equal(agApp.label, 'Midnight & Owl');
    assert.equal(agApp.seeds.background, '#101010');
    assert.equal(agApp.seeds.primary, '#FF8800');
    assert.equal(agApp.syntax.keyword, '#00FFAA');
    assert.equal(agApp.syntax.attrName, '#654321');

    const plugin = readJson(path.join(outDir, 'antigravity/app/plugin.json'));
    assert.equal(plugin.name, 'midnight-owl-theme');
    assert.equal(plugin.displayName, 'Midnight & Owl');
    assert.equal(plugin.description, 'A cool midnight theme with clay highlights.');
    assert.match(plugin.suggestedPrompts[0], /Midnight & Owl/);
    assert.deepEqual(plugin.keywords, ['theme', 'midnight-owl', 'dark', 'charcoal', 'clay']);

    const tmTheme = fs.readFileSync(path.join(outDir, 'codex/midnight-owl.tmTheme'), 'utf8');
    assert.match(tmTheme, /<key>name<\/key><string>Midnight &amp; Owl<\/string>/);
    assert.match(tmTheme, /<key>foreground<\/key><string>#F5F5F5<\/string>/);
    assert.match(tmTheme, /<key>foreground<\/key><string>#FF8800<\/string>/);
    assert.match(tmTheme, /<key>foreground<\/key><string>#00FFAA<\/string>/);
    assert.match(tmTheme, /<key>foreground<\/key><string>#00CC44<\/string>/);

    const shareRaw = fs.readFileSync(path.join(outDir, 'codex/midnight-owl-theme.txt'), 'utf8');
    const share = JSON.parse(shareRaw.slice('codex-theme-v1:'.length));
    assert.equal(share.theme.accent, '#FF8800');
    assert.equal(share.theme.surface, '#101010');
    assert.equal(share.theme.ink, '#F5F5F5');
    assert.equal(share.theme.semanticColors.diffAdded, '#00CC44');
    assert.equal(share.theme.semanticColors.diffRemoved, '#DD2244');
    assert.equal(share.theme.semanticColors.skill, '#00FFAA');

    const paletteSvg = fs.readFileSync(path.join(outDir, 'assets/palette.svg'), 'utf8');
    assert.match(paletteSvg, /aria-label="Midnight &amp; Owl core palette"/);
    assert.match(paletteSvg, /fill="#FF8800"/);
    assert.match(paletteSvg, /#101010/);

    const syntaxSvg = fs.readFileSync(path.join(outDir, 'assets/syntax.svg'), 'utf8');
    assert.match(syntaxSvg, /aria-label="Midnight &amp; Owl syntax colors"/);
    assert.match(syntaxSvg, /#00FFAA/);
    assert.match(syntaxSvg, /#00CC44/);

    const manifest = readJson(path.join(outDir, MANIFEST_NAME));
    assert.deepEqual(manifest.files, newFiles.sort());
  } finally {
    removeDir(outDir);
  }
});

test('generateThemeFiles reports actionable errors for invalid input', () => {
  assert.throws(() => generateThemeFiles(null), /Palette must be a JSON object/);

  const fails = (change, message) => {
    const palette = basePalette();
    change(palette);
    assert.throws(() => generateThemeFiles(palette), message);
  };
  fails((p) => (p.name = 'Not A Slug'), /palette\.name must be a lowercase slug/);
  fails((p) => (p.displayName = ''), /palette\.displayName/);
  fails((p) => (p.colors.accent = 'orange'), /palette\.colors\.accent must be a #RRGGBB color/);
  fails(
    (p) => (p.overrides.alpha = { border: '#fff' }),
    /palette\.overrides\.alpha\.border must be a #RRGGBB or #RRGGBBAA color/,
  );
  fails((p) => (p.overrides.shades.cyan900 = 'teal'), /palette\.overrides\.shades\.cyan900 must be a #RRGGBB color/);
});

test('the syntax swatch names types only when they share the variable color', () => {
  const shared = fixturePalette();
  assert.match(generateThemeFiles(shared)['assets/syntax.svg'], />Vars \/ types</);

  shared.overrides.syntax.type = '#ABCDEF';
  const svg = generateThemeFiles(shared)['assets/syntax.svg'];
  assert.match(svg, />Variables</);
  assert.doesNotMatch(svg, /Vars \/ types/);
});

test('CLI supports custom output paths and --check', () => {
  const tempDir = makeTempDir();
  try {
    const palettePath = path.join(tempDir, 'palette.json');
    const outDir = path.join(tempDir, 'out');
    fs.writeFileSync(palettePath, JSON.stringify(customPalette()), 'utf8');

    const scriptPath = path.join(ROOT, 'scripts/build-theme.mjs');
    execFileSync(process.execPath, [scriptPath, '--palette', palettePath, '--out', outDir, '--quiet']);

    assert.ok(fs.existsSync(path.join(outDir, 'opencode/midnight-owl.json')));
    assert.ok(fs.existsSync(path.join(outDir, MANIFEST_NAME)));

    execFileSync(process.execPath, [
      scriptPath,
      '--palette',
      palettePath,
      '--out',
      outDir,
      '--check',
      '--quiet',
    ]);
  } finally {
    removeDir(tempDir);
  }
});

function resolveOpencode(theme, reference) {
  let value = reference;
  while (typeof value === 'string' && value.startsWith('$hue.')) {
    const [, name, step] = value.split('.');
    const ramp = theme.hue[name];
    value = typeof ramp === 'string' ? `${ramp}.${step}` : ramp[step];
  }
  return value;
}

test('OpenCode roles use the matching palette colors', () => {
  const input = uniqueColorPalette();
  const palette = resolvePalette(input);
  const { ui: u, syntax: s, diff: d } = palette;
  const { dark } = JSON.parse(generateThemeFiles(input)['opencode/fixture.json']);
  const feedback = Object.fromEntries(
    Object.entries(dark.text.feedback).map(([role, { base }]) => [role, resolveOpencode(dark, base)]),
  );

  assert.deepEqual(feedback, { error: u.error, warning: u.warning, success: u.success, info: u.info });
  assert.equal(resolveOpencode(dark, dark.background.action.destructive.base), u.destructive);
  assert.deepEqual(dark.syntax, {
    comment: s.comment,
    keyword: s.keyword,
    function: s.function,
    variable: s.variable,
    string: s.string,
    number: s.number,
    type: s.type,
    operator: s.operator,
    punctuation: s.punctuation,
  });
  assert.deepEqual([dark.diff.text.added, dark.diff.text.removed], [d.added, d.removed]);
  assert.deepEqual(dark.diff.background, { added: d.addedBg, removed: d.removedBg, context: d.contextBg });
});

test('Antigravity CLI roles use the matching palette colors', () => {
  const input = uniqueColorPalette();
  const palette = resolvePalette(input);
  const { core: c, ui: u, syntax: s, diff: d } = palette;
  const theme = JSON.parse(generateThemeFiles(input)['antigravity/cli/fixture.json']);

  assert.deepEqual(theme.colors, {
    bg: c.canvas,
    fg: c.text,
    accent: c.accent,
    border: c.border,
    userFg: c.text,
    agentFg: u.success,
    addFg: d.added,
    addBg: d.addedBg,
    removeFg: d.removed,
    removeBg: d.removedBg,
    lineNumFg: c.lineNumber,
    toolFg: c.textSecondary,
    taskFg: c.textSecondary,
    errorFg: u.error,
    warningFg: u.warning,
    linkFg: u.link,
    mutedFg: c.textSecondary,
    dimFg: c.textMuted,
    hoverBg: c.hover,
    searchBg: u.search,
    searchActiveBg: u.searchActive,
  });
  assert.deepEqual(theme.code, {
    comment: s.comment,
    keyword: s.keyword,
    string: s.string,
    number: s.number,
    type: s.type,
    func: s.function,
    atom: s.number,
    variable: s.variable,
    builtin: s.function,
    operator: s.operator,
    meta: s.comment,
    property: s.tag,
    tag: s.tag,
  });
});

test('Antigravity CLI theme is dark and paints the terminal background', () => {
  const theme = JSON.parse(generateThemeFiles(fixturePalette())['antigravity/cli/fixture.json']);
  assert.equal(theme.light, false);
  assert.equal(theme.paintScreen, true);
});

test('Antigravity App roles use the matching palette colors', () => {
  const input = uniqueColorPalette();
  const palette = resolvePalette(input);
  const { core: c, ui: u, syntax: s, diff: d } = palette;
  const theme = JSON.parse(generateThemeFiles(input)['antigravity/app/themes/fixture-dark.json']);

  assert.deepEqual(
    [theme.seeds.success, theme.seeds.warning, theme.seeds.error, theme.seeds.link, theme.seeds.sidebar],
    [u.success, u.warning, u.error, u.link, c.surface],
  );
  assert.deepEqual(theme.syntax, {
    comment: s.comment,
    punctuation: s.punctuation,
    property: s.tag,
    deleted: d.removed,
    inserted: d.added,
    tag: s.tag,
    constant: s.number,
    number: s.number,
    string: s.string,
    attrName: s.attrName,
    builtin: s.function,
    operator: s.operator,
    variable: s.variable,
    attrValue: s.string,
    keyword: s.keyword,
    function: s.function,
    className: s.type,
    regex: s.regex,
  });
});

test('Claude Code roles use the matching palette colors', () => {
  const input = uniqueColorPalette();
  const palette = resolvePalette(input);
  const { core: c, ui: u, syntax: s, diff: d } = palette;
  const x = palette.shades;
  const theme = JSON.parse(generateThemeFiles(input)['claude/fixture.json']);

  assert.equal(theme.name, 'Fixture');
  assert.equal(theme.base, 'dark');
  assert.deepEqual(theme.overrides, {
    claude: c.accent,
    claudeShimmer: c.accentSoft,
    text: c.text,
    inverseText: c.canvas,
    inactive: c.textSecondary,
    inactiveShimmer: c.text,
    subtle: c.lineNumber,
    suggestion: u.link,
    permission: u.info,
    permissionShimmer: u.link,
    remember: u.link,
    success: u.success,
    error: u.error,
    warning: u.warning,
    warningShimmer: x.yellow200,
    merged: x.purple300,
    promptBorder: c.lineNumber,
    promptBorderShimmer: c.textSecondary,
    planMode: x.cyan300,
    autoAccept: x.purple300,
    bashBorder: s.tag,
    ide: u.info,
    fastMode: c.accent,
    fastModeShimmer: c.accentSoft,
    diffAdded: d.addedBg,
    diffRemoved: d.removedBg,
    diffAddedDimmed: d.addedLineNumberBg,
    diffRemovedDimmed: d.removedLineNumberBg,
    diffAddedWord: x.green500,
    diffRemovedWord: x.red500,
    userMessageBackground: c.raised,
    userMessageBackgroundHover: u.searchActive,
    bashMessageBackgroundColor: c.card,
    memoryBackgroundColor: c.card,
    selectionBg: x.accent600,
    composerSidebarBackground: c.surface,
    rate_limit_fill: c.accent,
    rate_limit_empty: x.gray500,
    briefLabelYou: u.link,
    briefLabelClaude: c.accent,
    red_FOR_SUBAGENTS_ONLY: u.error,
    blue_FOR_SUBAGENTS_ONLY: u.info,
    green_FOR_SUBAGENTS_ONLY: u.success,
    yellow_FOR_SUBAGENTS_ONLY: u.warning,
    purple_FOR_SUBAGENTS_ONLY: x.purple300,
    orange_FOR_SUBAGENTS_ONLY: c.accent,
    cyan_FOR_SUBAGENTS_ONLY: x.cyan300,
  });
});

test('Pi roles use the matching palette colors', () => {
  const input = uniqueColorPalette();
  const palette = resolvePalette(input);
  const { core: c, ui: u, syntax: s, diff: d, shades: x } = palette;
  const theme = JSON.parse(generateThemeFiles(input)['pi/fixture.json']);

  assert.equal(theme.$schema, 'https://pi.dev/schemas/theme.schema.json');
  assert.equal(theme.name, 'fixture');
  assert.equal(theme.appearance, 'dark');
  assert.deepEqual(theme.colors, {
    accent: c.accent,
    border: c.lineNumber,
    borderAccent: c.accent,
    borderMuted: x.gray500,
    success: u.success,
    error: u.error,
    warning: u.warning,
    muted: c.textSecondary,
    dim: c.textMuted,
    text: c.text,
    thinkingText: c.textSecondary,
    scrollbarTrack: x.gray500,
    scrollbarThumb: c.lineNumber,
    selectedBg: c.raised,
    searchMatchBg: x.yellow600,
    searchMatchText: c.text,
    userMessageBg: c.raised,
    userMessageText: c.text,
    customMessageBg: x.accent700,
    customMessageText: c.text,
    customMessageLabel: c.accent,
    toolPendingBg: c.card,
    toolSuccessBg: x.green700,
    toolErrorBg: x.red700,
    toolTitle: c.text,
    toolOutput: c.textSecondary,
    mdHeading: s.type,
    mdLink: u.link,
    mdLinkUrl: c.textSecondary,
    mdCode: s.keyword,
    mdCodeBlock: s.string,
    mdCodeBlockBorder: c.lineNumber,
    mdQuote: c.textSecondary,
    mdQuoteBorder: c.lineNumber,
    mdHr: c.lineNumber,
    mdListBullet: s.keyword,
    toolDiffAdded: d.added,
    toolDiffRemoved: d.removed,
    toolDiffContext: d.context,
    syntaxComment: s.comment,
    syntaxKeyword: s.keyword,
    syntaxFunction: s.function,
    syntaxVariable: s.variable,
    syntaxString: s.string,
    syntaxNumber: s.number,
    syntaxType: s.type,
    syntaxOperator: s.operator,
    syntaxPunctuation: s.punctuation,
    thinkingOff: c.lineNumber,
    thinkingMinimal: c.textMuted,
    thinkingLow: u.info,
    thinkingMedium: x.purple300,
    thinkingHigh: s.keyword,
    thinkingXhigh: s.tag,
    thinkingMax: u.error,
    bashMode: u.success,
  });
  assert.deepEqual(theme.export, { pageBg: c.canvas, cardBg: c.card, infoBg: u.search });
});

test('Codex CLI scopes use the matching palette colors', () => {
  const input = uniqueColorPalette();
  const palette = resolvePalette(input);
  const { core: c, syntax: s, diff: d } = palette;
  const tmTheme = generateThemeFiles(input)['codex/fixture.tmTheme'];

  const colors = {};
  const rule =
    /<key>scope<\/key><string>([^<]+)<\/string>\s*<key>settings<\/key><dict>\s*<key>foreground<\/key><string>([^<]+)<\/string>(?:\s*<key>background<\/key><string>([^<]+)<\/string>)?/g;
  for (const [, scopes, foreground, background] of tmTheme.matchAll(rule)) {
    for (const scope of scopes.split(', ')) {
      colors[scope] = background ? [foreground, background] : foreground;
    }
  }

  assert.deepEqual(colors, {
    'codex.accent': c.accent,
    comment: s.comment,
    'punctuation.definition.comment': s.comment,
    string: s.string,
    'punctuation.definition.string': s.string,
    keyword: s.keyword,
    storage: s.keyword,
    'markup.heading': s.keyword,
    'support.type': s.type,
    'support.class': s.type,
    'entity.name.type': s.type,
    'support.variable': s.variable,
    constant: s.number,
    'constant.numeric': s.number,
    punctuation: s.punctuation,
    'keyword.operator': s.operator,
    'entity.name.function': s.function,
    'support.function': s.function,
    'meta.function-call': s.function,
    variable: s.variable,
    'variable.parameter': s.variable,
    'variable.other': s.variable,
    'entity.name.tag': s.tag,
    'meta.tag': s.tag,
    'markup.inserted': [d.added, d.addedBg],
    'markup.deleted': [d.removed, d.removedBg],
  });
});

test('CLI builds when it is run through a linked folder', () => {
  const tempDir = makeTempDir();
  try {
    const linkedRoot = path.join(tempDir, 'linked');
    const outDir = path.join(tempDir, 'out');
    fs.symlinkSync(ROOT, linkedRoot, 'junction');

    execFileSync(process.execPath, [path.join(linkedRoot, 'scripts/build-theme.mjs'), '--out', outDir, '--quiet']);

    assert.ok(fs.existsSync(path.join(outDir, MANIFEST_NAME)));
  } finally {
    removeDir(tempDir);
  }
});

test('a failed build leaves the previous theme untouched', () => {
  const outDir = makeTempDir();
  const listFiles = () => fs.readdirSync(outDir, { recursive: true }).map(String).sort();
  try {
    buildTheme({ palette: fixturePalette(), outDir });
    // A folder where a new theme file has to go makes the build fail part-way.
    fs.mkdirSync(path.join(outDir, 'opencode/midnight-owl.json'));
    const before = listFiles();

    assert.throws(() => buildTheme({ palette: customPalette(), outDir }));

    assert.deepEqual(listFiles(), before);
  } finally {
    removeDir(outDir);
  }
});

test('a build that cannot swap a file in keeps the old theme and cleans up', (t) => {
  const outDir = makeTempDir();
  try {
    buildTheme({ palette: fixturePalette(), outDir });
    t.mock.method(fs, 'renameSync', () => {
      throw new Error('file is locked');
    });

    assert.throws(() => buildTheme({ palette: customPalette(), outDir }), /file is locked/);

    const files = fs.readdirSync(outDir, { recursive: true }).map(String);
    assert.ok(fs.existsSync(path.join(outDir, 'opencode/fixture.json')));
    assert.deepEqual(files.filter((file) => file.endsWith('.tmp')), []);
  } finally {
    removeDir(outDir);
  }
});

const ANSI = ['black', 'red', 'green', 'yellow', 'blue', 'purple', 'cyan', 'white'];
const BRIGHT = ANSI.map((name) => `bright${name[0].toUpperCase()}${name.slice(1)}`);

// The terminal colors by name, written out here so both terminal themes are held to the same list.
function expectedTerminalColors({ core: c }, colors) {
  const lighter = (name) => {
    const [lightness, chroma, hue] = toOklch(colors[name]);
    return fromOklch(lightness + 0.03, chroma * 1.15, hue);
  };
  return {
    black: c.raised,
    red: colors.red,
    green: colors.green,
    yellow: colors.yellow,
    blue: colors.blue,
    purple: colors.purple,
    cyan: colors.cyan,
    white: mix(c.textSecondary, c.text, 0.5),
    brightBlack: c.textMuted,
    brightRed: lighter('red'),
    brightGreen: lighter('green'),
    brightYellow: lighter('yellow'),
    brightBlue: lighter('blue'),
    brightPurple: lighter('purple'),
    brightCyan: lighter('cyan'),
    brightWhite: c.text,
  };
}

test('Windows Terminal roles use the matching palette colors', () => {
  const input = uniqueColorPalette();
  const palette = resolvePalette(input);
  const { core: c, shades: x } = palette;

  assert.deepEqual(JSON.parse(generateThemeFiles(input)['windows-terminal/fixture.json']), {
    schemes: [
      {
        name: 'Fixture',
        background: c.canvas,
        foreground: c.text,
        cursorColor: c.accent,
        selectionBackground: x.accent600,
        ...expectedTerminalColors(palette, input.colors),
      },
    ],
  });
});

test('iTerm2 roles use the matching palette colors', () => {
  const input = uniqueColorPalette();
  const palette = resolvePalette(input);
  const { core: c, ui: u, shades: x } = palette;
  const { Profiles } = JSON.parse(generateThemeFiles(input)['iterm2/fixture.json']);
  assert.equal(Profiles.length, 1);
  const { Name, Guid, 'Use Separate Colors for Light and Dark Mode': separate, ...colors } = Profiles[0];
  assert.deepEqual([Name, Guid, separate], ['Fixture', 'huebox', false]);

  const toHex = (color) => {
    assert.equal(color['Alpha Component'], 1);
    assert.equal(color['Color Space'], 'sRGB');
    const bytes = ['Red', 'Green', 'Blue'].map((channel) => {
      const value = color[`${channel} Component`];
      const byte = Math.round(value * 255);
      assert.equal(value, Number((byte / 255).toFixed(6)));
      return byte.toString(16).padStart(2, '0');
    });
    return `#${bytes.join('').toUpperCase()}`;
  };
  const terminal = expectedTerminalColors(palette, input.colors);
  const expected = {
    ...Object.fromEntries([...ANSI, ...BRIGHT].map((name, index) => [`Ansi ${index} Color`, terminal[name]])),
    'Foreground Color': c.text,
    'Background Color': c.canvas,
    'Cursor Color': c.accent,
    'Cursor Text Color': c.canvas,
    'Selection Color': x.accent600,
    'Selected Text Color': c.text,
    'Bold Color': c.text,
    'Link Color': u.link,
  };
  assert.deepEqual(
    Object.fromEntries(Object.entries(colors).map(([key, value]) => [key, toHex(value)])),
    Object.fromEntries(Object.entries(expected).map(([key, hex]) => [key, hex.toUpperCase()])),
  );
});

test('the desktop mod sets the theme when a session starts and does nothing else', async () => {
  const hooks = await loadMod(generateThemeFiles(fixturePalette())['claude/desktop/fixture.js']);
  assert.deepEqual(Object.keys(hooks), ['session.start']);
  const calls = [];
  const $ = { theme: { set: async (look) => calls.push(look) } };
  const result = await hooks['session.start']($, 'event', async (e) => `next:${e}`);
  assert.equal(result, 'next:event');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].overrideColorScheme, 'dark');
  assert.equal(calls[0].colors.v, 1);
  assert.equal(calls[0].colors.id, 'huebox-fixture');
  assert.equal(calls[0].colors.label, 'huebox Fixture');
  assert.deepEqual(Object.keys(calls[0].colors.inputs), ['dark']);
});

test('a session still starts when the desktop theme cannot be set', async () => {
  const hooks = await loadMod(generateThemeFiles(fixturePalette())['claude/desktop/fixture.js']);
  const $ = {
    theme: {
      set: async () => {
        throw new Error('too old');
      },
    },
  };
  assert.equal(await hooks['session.start']($, 'event', async () => 'started'), 'started');
});

test('a long name with quotes still makes a working desktop mod', async () => {
  const palette = { ...fixturePalette(), displayName: `"Quoted" \`name\` ${'x'.repeat(80)}` };
  const hooks = await loadMod(generateThemeFiles(palette)['claude/desktop/fixture.js']);
  let label;
  await hooks['session.start']({ theme: { set: async (look) => (label = look.colors.label) } }, 'e', async () => {});
  assert.ok(label.length <= 64 && label.startsWith('huebox "Quoted"'));
});

test('the Ghostty theme holds only colors', () => {
  const lines = generateThemeFiles({ ...fixturePalette(), displayName: 'command = evil' })['ghostty/fixture'].trimEnd().split('\n');
  assert.equal(lines[0], '# Colors for Ghostty, by huebox (https://github.com/nikitao13/huebox).');
  const options = lines.slice(1);
  assert.deepEqual(options.slice(0, 6).map((line) => line.split(' = ')[0]), [
    'background', 'foreground', 'cursor-color', 'cursor-text', 'selection-background', 'selection-foreground',
  ]);
  assert.equal(options.length, 22);
  options.slice(6).forEach((line, index) => assert.match(line, new RegExp(`^palette = ${index}=#[0-9A-Fa-f]{6}$`)));
  for (const line of options.slice(0, 6)) assert.match(line, / = #[0-9A-Fa-f]{6}$/);
});
