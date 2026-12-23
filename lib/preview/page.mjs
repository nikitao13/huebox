/* The HTML of the preview page and of its error pages. */
import { COLOR_NAMES, findContrastWarnings, OVERRIDE_KEYS, resolvePalette } from '../palette.mjs';
import { SCRIPT } from './client.mjs';
import { escapeHtml } from './html.mjs';
import { PANEL_STYLE } from './panel-style.mjs';
import { studioPanel } from './panel.mjs';
import { session } from './sample.mjs';
import { PLAIN_STYLE, STYLE } from './style.mjs';

const COMMAND = 'npx @nokeeffe/huebox apply';

const hrefFor = (name) => escapeHtml(`/${encodeURIComponent(name)}`);

function htmlPage(title, style, body, { head = '', attributes = '' } = {}) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="icon" href="data:,">${head}
<style>${style}</style>
</head>
<body data-version=""${attributes}>
${body}
<script>${SCRIPT}</script>
</body>
</html>
`;
}

function errorPage(title, message, note) {
  return htmlPage(
    title,
    PLAIN_STYLE,
    `<main><h1>${escapeHtml(title)}</h1>
<pre>${escapeHtml(message)}</pre>
<p>${note}</p></main>`,
  );
}

export const notFoundPage = () =>
  errorPage('Nothing here', 'There is no page or saved theme by that name.', '<a href="/">Go to the preview</a>');

export const loadErrorPage = (message) =>
  errorPage('This theme needs a fix', message, 'Fix the file and save it. This page reloads by itself.');

/** The page's CSS custom properties that come from a theme, by name. */
export function cssVariables(palette) {
  const sections = ['core', 'ui', 'alpha', 'syntax', 'diff'];
  const declared = sections.flatMap((section) =>
    Object.entries(palette[section]).map(([role, color]) => [`--${section}-${role}`, color]),
  );
  declared.push(
    ['--word-added', palette.shades.green500],
    ['--word-removed', palette.shades.red500],
    ['--selection', palette.shades.accent600],
  );
  return Object.fromEntries(declared);
}

/** The colors in the sections that a theme can override. */
export const resolvedColors = (palette) =>
  Object.fromEntries(Object.keys(OVERRIDE_KEYS).map((section) => [section, palette[section]]));

function variables(palette) {
  const declared = Object.entries(cssVariables(palette)).map(([name, color]) => `${name}:${color}`);
  const syntaxRules = Object.keys(palette.syntax).map((role) => `.s-${role}{color:var(--syntax-${role})}`);
  return `:root{${declared.join(';')}}\n${syntaxRules.join('\n')}`;
}

function colorList(input) {
  const items = COLOR_NAMES.map((name) => {
    const hex = escapeHtml(input.colors[name]);
    return `<li><span class="chip" style="background:${hex}"></span><span>${name}</span> <code>${hex}</code></li>`;
  });
  const count = Object.values(input.overrides ?? {}).reduce((sum, section) => sum + Object.keys(section).length, 0);
  const note =
    count === 0 ? '' : `<p class="note">${count} ${count === 1 ? 'color is' : 'colors are'} set by hand with overrides.</p>`;
  return `<section aria-labelledby="colors-heading"><h2 id="colors-heading">Nine colors</h2>
<ul class="colors">${items.join('')}</ul>${note}</section>`;
}

export function warningList(warnings) {
  if (warnings.length === 0) {
    return '<section><p class="note">All text colors you typed are readable.</p></section>';
  }
  const items = warnings.map(({ key, color, background, backgroundColor, ratio, target }) => {
    // Rounded down, as the commands print it, so a color just short of its target does not look there.
    const shown = (Math.floor(ratio * 10) / 10).toFixed(1);
    return `<li><span class="sample" style="color:${color};background:${backgroundColor}">The quick brown fox, 0123</span>
<p><code>${escapeHtml(key)}</code><br>${shown}:1 on ${background}, aim for ${target}:1</p></li>`;
  });
  return `<section aria-labelledby="hard-heading"><h2 id="hard-heading">Hard to read</h2>
<ul class="fix">${items.join('')}</ul></section>`;
}

/** What applying or reverting did, app by app, or `empty` when there was nothing to tell about. */
export function resultList(entries, empty) {
  if (entries.length === 0) return `<p>${escapeHtml(empty)}</p>`;
  const items = entries.map(({ label, headline, isFailed, lines }) => {
    const detail = lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('');
    return `<li${isFailed ? ' class="failed"' : ''}><p><b>${escapeHtml(label)}</b> ${escapeHtml(headline)}</p>
${detail && `<ul>${detail}</ul>`}</li>`;
  });
  return `<ul class="results">${items.join('')}</ul>`;
}

// What the studio's script needs to know about the page it is on. Only a page with a studio has it.
function studioMarkup({ token, theme, revision, canSave }) {
  return {
    head: `\n<meta name="huebox-token" content="${escapeHtml(token)}">`,
    attributes: ` data-theme="${escapeHtml(theme)}" data-revision="${escapeHtml(revision)}" data-can-save="${canSave}"`,
  };
}

// Theme names come from file names, so one that a shell could misread is not put in a command.
const commandName = (name) => (/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) ? name : '<name>');

function commandFor({ input, themes, isRequested, name, applyCommand }) {
  if (!isRequested) return `${COMMAND} --theme ${commandName(name)}`;
  if (applyCommand) return applyCommand;
  if (themes.some((theme) => theme.name === input.name)) return `${COMMAND} --theme ${commandName(input.name)}`;
  return `${COMMAND} --palette <your file>`;
}

function themeNav({ themes, current, isRequested, applyCommand }) {
  const links = themes.map((theme) => {
    const marker = theme.name === current ? ' aria-current="page"' : '';
    const broken = theme.error ? ' <span class="broken">needs a fix</span>' : '';
    return `<li><a href="${hrefFor(theme.name)}"${marker}>${escapeHtml(theme.displayName || theme.name)}${broken}</a></li>`;
  });
  // A palette file is not among the saved themes, so it needs its own way back.
  if (!isRequested && applyCommand) links.unshift('<li><a href="/">Your palette file</a></li>');
  const hasOthers = links.length > 1 || themes.some((theme) => theme.name !== current);
  return hasOthers ? `<nav aria-label="Themes"><ul>${links.join('')}</ul></nav>` : '';
}

/**
 * The preview of one theme. `name` is the saved theme being shown when it is not the requested one;
 * `applyCommand` replaces the command shown for the requested theme; `studio` is
 * `{ token, theme, revision, canSave }` for a page that can change things. Throws on a bad palette.
 */
export function renderPreview({ input, themes, isRequested, name, applyCommand, notice, studio }) {
  const palette = resolvePalette(input);
  // A theme opened from a file of its own may share its name with a saved one that differs.
  const current = isRequested ? (applyCommand ? undefined : palette.name) : name;
  const command = commandFor({ input, themes, isRequested, name, applyCommand });

  const header = `<header>
<div class="title"><h1>${escapeHtml(palette.displayName)}</h1><code class="slug">${escapeHtml(palette.name)}</code></div>
${themeNav({ themes, current, isRequested, applyCommand })}
</header>
${notice ? `<p class="notice">${escapeHtml(notice)}</p>` : ''}`;
  const sample = session(palette.displayName);
  const warnings = warningList(findContrastWarnings(input));
  const footer = `<footer><p>This is a sketch drawn with the theme’s colors. Each app lays things out in its own way, and some use only part of the theme: Claude Code and Codex CLI keep your terminal’s background, unless you theme the terminal too.</p></footer>`;

  // With a studio the controls come before the sample, so that a narrow window shows them first.
  const body = studio
    ? `<div class="page studio">
<div class="head">${header}</div>
${studioPanel({ input, palette, canSave: studio.canSave, warnings, command })}
<main class="sample-area">${sample}</main>
</div>
${footer}`
    : `<div class="page">
${header}
<main class="layout">
${sample}
<aside class="side">
${colorList(input)}
${warnings}
<section aria-labelledby="apply-heading"><h2 id="apply-heading">Apply it</h2>
<code class="command">${escapeHtml(command)}</code>
<p class="note">Run this in a terminal. The page itself changes nothing.</p></section>
</aside>
</main>
${footer}
</div>`;

  const markup = studio && studioMarkup(studio);
  const style = `${variables(palette)}\n${STYLE}${studio ? PANEL_STYLE : ''}`;
  return htmlPage(`${palette.displayName} preview`, style, body, markup);
}
