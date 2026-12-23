#!/usr/bin/env node
// Draws assets/themes.svg, the picture of every built-in theme in the README.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_THEME, readPalette } from '../lib/library.mjs';
import { resolvePalette } from '../lib/palette.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THEMES_DIR = path.join(REPO_ROOT, 'themes');
const OUTPUT = path.join(REPO_ROOT, 'assets', 'themes.svg');

const WIDTH = 840;
const GAP = 16;
const CARD_WIDTH = (WIDTH - GAP) / 2;
const CARD_HEIGHT = 192;
const PADDING = 20;
// A monospace character is about 0.6em wide, so a line of code has room for 50 of them.
const CODE_SIZE = 12.5;
const INDENT = CODE_SIZE * 0.6 * 2;

const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";

// Each line is a list of [syntax role, text].
const SAMPLE = [
  { code: [['comment', '// nine colors in, one theme out']] },
  {
    code: [
      ['keyword', 'function'], ['function', ' paint'], ['punctuation', '('], ['variable', 'hue'],
      ['punctuation', ': '], ['type', 'Color'], ['punctuation', ') {'],
    ],
  },
  {
    sign: '-',
    code: [
      ['keyword', 'return'], ['function', ' fill'], ['punctuation', '('], ['variable', 'hue'], ['punctuation', ', '],
      ['number', '0.5'], ['punctuation', ');'],
    ],
  },
  {
    sign: '+',
    code: [
      ['keyword', 'return'], ['function', ' tint'], ['punctuation', '('], ['variable', 'hue'], ['punctuation', ', '],
      ['string', '"soft"'], ['punctuation', ', '], ['number', '0.8'], ['punctuation', ');'],
    ],
  },
  { code: [['punctuation', '}']] },
];

// The accent stands a little apart from the six hues.
const SWATCHES = ['accent', 'red', 'yellow', 'green', 'cyan', 'blue', 'purple'];

const escapeXml = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** Every built-in theme, the default one first and the rest by name. */
function builtInThemes() {
  const names = fs
    .readdirSync(THEMES_DIR)
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort((a, b) => Number(b === DEFAULT_THEME) - Number(a === DEFAULT_THEME) || a.localeCompare(b));
  return names.map((name) => {
    const input = readPalette(path.join(THEMES_DIR, `${name}.json`));
    return { input, resolved: resolvePalette(input) };
  });
}

function codeLine({ sign, code }, index, { syntax, diff }) {
  const y = 62 + index * 19;
  const band = sign === '+' ? ['added', diff.addedBg] : sign === '-' ? ['removed', diff.removedBg] : null;
  const indent = index === 2 || index === 3 ? INDENT : 0;
  const spans = code.map(([role, text]) => `<tspan fill="${syntax[role]}">${escapeXml(text)}</tspan>`).join('');
  const parts = [];
  if (band) {
    parts.push(`<rect x="1" y="${y - 13.5}" width="${CARD_WIDTH - 2}" height="19" fill="${band[1]}"/>`);
    parts.push(`<text x="${PADDING - 11}" y="${y}" fill="${diff[band[0]]}">${sign}</text>`);
  }
  parts.push(`<text x="${PADDING + indent}" y="${y}" xml:space="preserve">${spans}</text>`);
  return parts.map((part) => `      ${part}`).join('\n');
}

function card({ input, resolved }, index) {
  const { core } = resolved;
  const x = (index % 2) * (CARD_WIDTH + GAP);
  const y = Math.floor(index / 2) * (CARD_HEIGHT + GAP);
  const swatches = SWATCHES.map((name, step) => {
    const color = input.colors[name];
    return `    <rect x="${PADDING + step * 26 + (step ? 8 : 0)}" y="162" width="18" height="12" rx="4" fill="${color}"/>`;
  }).join('\n');

  return `  <g transform="translate(${x} ${y})">
    <rect x="0.5" y="0.5" width="${CARD_WIDTH - 1}" height="${CARD_HEIGHT - 1}" rx="12" fill="${core.canvas}" stroke="${core.border}"/>
    <text x="${PADDING}" y="31" font-family="${SANS}" font-size="15" font-weight="600" fill="${core.text}">${escapeXml(resolved.displayName)}</text>
    <text x="${CARD_WIDTH - PADDING}" y="31" font-family="${MONO}" font-size="11" text-anchor="end" fill="${core.textMuted}">--theme ${escapeXml(resolved.name)}</text>
    <g font-family="${MONO}" font-size="${CODE_SIZE}">
${SAMPLE.map((line, step) => codeLine(line, step, resolved)).join('\n')}
    </g>
${swatches}
  </g>`;
}

export function buildGallerySvg(themes = builtInThemes()) {
  const height = Math.ceil(themes.length / 2) * (CARD_HEIGHT + GAP) - GAP;
  const title = escapeXml(`huebox themes: ${themes.map(({ resolved }) => resolved.displayName).join(', ')}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" height="${height}" role="img" aria-label="${title}">
  <title>${title}</title>
${themes.map(card).join('\n')}
</svg>
`;
}

function main() {
  try {
    const args = process.argv.slice(2);
    const unknown = args.find((arg) => arg !== '--check');
    if (unknown !== undefined) throw new Error(`Unknown option: ${unknown}. Usage: node scripts/build-gallery.mjs [--check]`);

    const svg = buildGallerySvg();
    const current = fs.existsSync(OUTPUT) ? fs.readFileSync(OUTPUT, 'utf8').replaceAll('\r\n', '\n') : null;
    if (args.includes('--check')) {
      if (current === svg) {
        console.log('The theme gallery is up to date.');
      } else {
        console.error('assets/themes.svg is out of date.');
        console.error('Run: node scripts/build-gallery.mjs');
        process.exitCode = 1;
      }
    } else {
      if (current !== svg) fs.writeFileSync(OUTPUT, svg);
      console.log(`Drew assets/themes.svg${current === svg ? ' (no change)' : ''}.`);
    }
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  }
}

// Compare real paths: Node resolves links in import.meta.url but not in argv[1].
function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main();
}
