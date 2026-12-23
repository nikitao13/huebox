import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildTheme, generateThemeFiles, validatePalette } from '../scripts/build-theme.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PALETTE_PATH = path.join(ROOT, 'palette.json');
const MANIFEST_NAME = '.theme-manifest.json';

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function basePalette() {
  return readJson(PALETTE_PATH);
}

function normalizeEol(value) {
  return value.replaceAll('\r\n', '\n');
}

function makeTempDir(prefix = 'clawd-theme-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function removeDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function customPalette() {
  const palette = structuredClone(basePalette());
  palette.name = 'midnight-owl';
  palette.displayName = 'Midnight & Owl';
  palette.description = 'A cool midnight theme with clay highlights.';
  palette.core.canvas = '#101010';
  palette.core.surface = '#161616';
  palette.core.raised = '#242424';
  palette.core.border = '#202020';
  palette.core.lineNumber = '#555555';
  palette.core.text = '#F5F5F5';
  palette.core.textSecondary = '#A0A0A0';
  palette.core.textMuted = '#707070';
  palette.core.accent = '#FF8800';
  palette.core.accentHover = '#CC6600';
  palette.core.accentSoft = '#FFAA55';
  palette.core.accentTint = '#FFCC99';
  palette.ui.link = '#6699FF';
  palette.ui.success = '#44DD88';
  palette.ui.warning = '#FFCC00';
  palette.ui.error = '#FF5566';
  palette.ui.searchActive = '#454545';
  palette.syntax.keyword = '#00FFAA';
  palette.syntax.string = '#AABBCC';
  palette.syntax.tag = '#123456';
  palette.syntax.attrName = '#654321';
  palette.diff.added = '#00CC44';
  palette.diff.removed = '#DD2244';
  palette.diff.addedBg = '#003300';
  palette.diff.removedBg = '#330011';
  palette.opencode.hueExtras.gray500 = '#333333';
  return palette;
}

test('checked-in theme files match palette.json', () => {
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
  const palette = basePalette();
  const files = generateThemeFiles(palette);

  const opencode = JSON.parse(files['opencode/clawd.json']);
  assert.equal(opencode.$schema, 'https://opencode.ai/theme.json');
  assert.equal(opencode.dark.hue.gray[900], palette.core.canvas);
  assert.equal(opencode.dark.hue.orange[400], palette.core.accent);
  assert.equal(opencode.dark.syntax.keyword, palette.syntax.keyword);
  assert.equal(opencode.dark.diff.text.added, palette.diff.added);

  const agCli = JSON.parse(files['antigravity/cli/clawd.json']);
  assert.equal(agCli.name, 'clawd');
  assert.equal(agCli.colors.bg, palette.core.canvas);
  assert.equal(agCli.code.keyword, palette.syntax.keyword);

  const agApp = JSON.parse(files['antigravity/app/themes/clawd-dark.json']);
  assert.equal(agApp.id, 'clawd-dark');
  assert.equal(agApp.label, 'Clawd');
  assert.equal(agApp.seeds.background, palette.core.canvas);
  assert.equal(agApp.seeds.primary, palette.core.accent);
  assert.equal(agApp.seeds.border, palette.alpha.border);
  assert.equal(agApp.syntax.regex, palette.syntax.regex);

  const plugin = JSON.parse(files['antigravity/app/plugin.json']);
  assert.equal(plugin.name, 'clawd-theme');
  assert.equal(plugin.displayName, 'Clawd');
  assert.deepEqual(plugin.keywords, ['theme', 'clawd', 'dark', 'charcoal', 'clay']);

  const tmTheme = files['codex/clawd.tmTheme'];
  assert.match(tmTheme, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(tmTheme, /<key>name<\/key><string>Clawd<\/string>/);
  assert.match(tmTheme, new RegExp(`<key>foreground</key><string>${palette.core.accent}</string>`));
  assert.match(tmTheme, new RegExp(`<key>foreground</key><string>${palette.syntax.keyword}</string>`));
  assert.match(tmTheme, /<\/plist>\n$/);

  const share = files['codex/clawd-theme.txt'];
  const prefix = 'codex-theme-v1:';
  assert.ok(share.startsWith(prefix));
  assert.ok(share.endsWith('\n'));
  const parsedShare = JSON.parse(share.slice(prefix.length));
  assert.equal(parsedShare.codeThemeId, 'codex');
  assert.equal(parsedShare.theme.accent, palette.core.accent);
  assert.equal(parsedShare.theme.surface, palette.core.canvas);
  assert.equal(parsedShare.theme.semanticColors.diffAdded, palette.diff.added);

  const paletteSvg = files['assets/palette.svg'];
  assert.match(paletteSvg, /aria-label="Clawd core palette"/);
  assert.match(paletteSvg, new RegExp(`fill="${palette.core.accent}"`));
  assert.match(paletteSvg, new RegExp(palette.core.canvas));

  const syntaxSvg = files['assets/syntax.svg'];
  assert.match(syntaxSvg, /aria-label="Clawd syntax colors"/);
  assert.match(syntaxSvg, new RegExp(palette.syntax.keyword));
  assert.match(syntaxSvg, new RegExp(palette.diff.added));
});

test('buildTheme is idempotent and check mode detects drift without writing', () => {
  const palette = basePalette();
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

    const target = path.join(outDir, 'opencode/clawd.json');
    const original = fs.readFileSync(target, 'utf8');
    fs.writeFileSync(target, `${original}\n// drift`, 'utf8');

    const checkDrifted = buildTheme({ palette, outDir, check: true });
    assert.equal(checkDrifted.ok, false);
    assert.deepEqual(checkDrifted.mismatches, ['opencode/clawd.json (out of date)']);
    assert.equal(fs.readFileSync(target, 'utf8'), `${original}\n// drift`);

    fs.rmSync(target);
    const checkMissing = buildTheme({ palette, outDir, check: true });
    assert.equal(checkMissing.ok, false);
    assert.ok(checkMissing.mismatches.includes('opencode/clawd.json (missing)'));
  } finally {
    removeDir(outDir);
  }
});

test('a custom palette regenerates every platform and removes stale generated files', () => {
  const outDir = makeTempDir();
  try {
    buildTheme({ palette: basePalette(), outDir });

    const palette = customPalette();
    const result = buildTheme({ palette, outDir });
    assert.equal(result.ok, true);

    const stale = [
      'opencode/clawd.json',
      'antigravity/cli/clawd.json',
      'antigravity/app/themes/clawd-dark.json',
      'codex/clawd.tmTheme',
      'codex/clawd-theme.txt',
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
      'codex/midnight-owl.tmTheme',
      'codex/midnight-owl-theme.txt',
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

test('validatePalette reports actionable errors for invalid input', () => {
  assert.throws(() => validatePalette(null), /Palette must be a JSON object/);

  const badSlug = basePalette();
  badSlug.name = 'Not A Slug';
  assert.throws(() => validatePalette(badSlug), /palette\.name must be a lowercase slug/);

  const missingDisplayName = basePalette();
  delete missingDisplayName.displayName;
  assert.throws(() => validatePalette(missingDisplayName), /palette\.displayName/);

  const badColor = basePalette();
  badColor.core.accent = 'orange';
  assert.throws(() => validatePalette(badColor), /palette\.core\.accent must be a #RRGGBB color/);

  const badAlpha = basePalette();
  badAlpha.alpha.border = '#fff';
  assert.throws(() => validatePalette(badAlpha), /palette\.alpha\.border must be a #RRGGBB or #RRGGBBAA color/);

  const missingHue = basePalette();
  delete missingHue.opencode.hueExtras.cyan900;
  assert.throws(
    () => validatePalette(missingHue),
    /palette\.opencode\.hueExtras\.cyan900 must be a #RRGGBB color/,
  );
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
