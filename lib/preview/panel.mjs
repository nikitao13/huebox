/* The studio's controls: the panel beside the sample on a page that can change things. */
import { COLOR_NAMES, OVERRIDE_KEYS } from '../palette.mjs';
import { escapeHtml } from './html.mjs';

const SECTION_TITLES = {
  core: 'Surfaces and text',
  ui: 'Status and links',
  alpha: 'See-through borders',
  syntax: 'Code',
  diff: 'Diffs',
  shades: 'Shades',
};

// textSecondary reads as "text secondary", accent100 as "accent 100".
const readableName = (key) =>
  key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([a-z])(\d)/i, '$1 $2').toLowerCase();

/** One color: a picker and a hex field for the same value. `isSet` is left out for the nine colors. */
function colorRow({ section, key, value, label, isSet }) {
  const id = `bad-${section}-${key}`;
  const names = `aria-label="${escapeHtml(label)}`;
  const isOverride = isSet !== undefined;
  const state = isOverride
    ? `<span class="state"><span class="auto"${isSet ? ' hidden' : ''}>auto</span><button type="button" class="reset" aria-label="Reset ${escapeHtml(label)} to automatic"${isSet ? '' : ' hidden'}>Reset</button></span>`
    : '';
  const example = section === 'alpha' ? '#1a2b3c or #1a2b3c80' : '#1a2b3c';
  return `<li class="pick" data-section="${section}" data-key="${key}"${isOverride ? ` data-set="${isSet}"` : ''}>
<input type="color" value="${escapeHtml(value.slice(0, 7).toLowerCase())}" ${names}, color picker">
<span class="key" title="${key}">${readableName(key)}</span>${state}
<input type="text" class="hex" value="${escapeHtml(value)}" ${names}, hex" aria-describedby="${id}" autocomplete="off" autocapitalize="off" spellcheck="false">
<p class="bad" id="${id}" hidden>Type a color such as ${example}.</p>
</li>`;
}

const countSet = (overrides, section) => Object.keys(overrides[section] ?? {}).length;

function fineTune(palette, overrides) {
  const sections = Object.entries(OVERRIDE_KEYS).map(([section, keys]) => {
    const rows = keys.map((key) => {
      const typed = overrides[section]?.[key];
      const label = `${SECTION_TITLES[section]}: ${readableName(key)}`;
      return colorRow({ section, key, value: typed ?? palette[section][key], label, isSet: typed !== undefined });
    });
    const count = countSet(overrides, section);
    return `<details class="section" id="fine-${section}">
<summary>${SECTION_TITLES[section]} <span class="count">${count ? `${count} set` : ''}</span></summary>
<ul class="picks">${rows.join('')}</ul>
</details>`;
  });
  const total = Object.keys(OVERRIDE_KEYS).reduce((sum, section) => sum + countSet(overrides, section), 0);
  return `<details class="fine" id="fine">
<summary>Fine-tune <span class="count">${total ? `${total} set by hand` : ''}</span></summary>
${sections.join('\n')}
</details>
<div class="all-auto" id="all-auto"${total ? '' : ' hidden'}>
<p>Colors set by hand don't follow the colors above.</p>
${button('reset-all', 'Reset all to auto')}
</div>`;
}

const button = (id, text, extra = '') => `<button type="button" id="${id}"${extra}>${text}</button>`;

function actions(canSave) {
  const save = canSave
    ? `${button('save', 'Save', ' disabled')}${button('copy', 'Duplicate')}`
    : button('copy', 'Save as new theme');
  return `<div class="actions">
<div id="conflict" class="ask" role="alert" hidden><p></p>
<div class="buttons">${button('load-file', 'Load the file')}${button('keep-mine', 'Keep mine')}${button('save-copy', 'Save as new theme')}${button('reload-page', 'Reload the page')}</div></div>
<div id="results" class="outcome" tabindex="0" role="region" aria-label="What happened to your apps"></div>
<div class="buttons">${save}${button('undo', 'Undo changes', ' hidden')}
${button('apply', 'Apply to my apps', ' class="primary" aria-describedby="reason"')}
${button('revert', 'Revert my apps', ' class="quiet" title="Puts your apps back as they were before huebox"')}</div>
<p id="reason" class="hint" hidden></p>
<p id="message" role="status"></p>
</div>`;
}

function nameDialog(suggestion, canSave) {
  return `<dialog id="name-dialog" aria-labelledby="name-title">
<h2 id="name-title">${canSave ? 'Duplicate this theme' : 'Save as a new theme'}</h2>
<label for="new-name">Name</label>
<input type="text" id="new-name" value="${escapeHtml(suggestion)}" aria-describedby="name-rule" autocomplete="off" autocapitalize="off" spellcheck="false">
<p class="hint" id="name-rule">Lowercase letters, numbers and hyphens.</p>
<p class="hint" id="name-hint" aria-live="polite"></p>
<p class="bad" id="name-error" role="alert"></p>
<div class="buttons">${button('cancel', 'Cancel')}${button('create', 'Create', ' class="primary"')}</div>
</dialog>`;
}

/**
 * `palette` is the resolved theme of `input`. `warnings` is the finished list of hard to read colors and
 * `command` what does the same as Apply in a terminal.
 */
export function studioPanel({ input, palette, canSave, warnings, command }) {
  const nine = COLOR_NAMES.map((name) =>
    colorRow({ section: 'colors', key: name, value: input.colors[name], label: name }),
  );
  const suggestion = canSave ? `${palette.name}-2` : `my-${palette.name}`;
  return `<aside class="panel" aria-label="Theme studio">
<div id="editor">
<section aria-labelledby="colors-heading"><h2 id="colors-heading">Colors</h2>
<ul class="picks">${nine.join('')}</ul></section>
${fineTune(palette, input.overrides ?? {})}
</div>
<div id="warnings" aria-live="polite">${warnings}</div>
${actions(canSave)}
<p class="run">or run: <code>${escapeHtml(command)}</code></p>
${nameDialog(suggestion, canSave)}
</aside>`;
}
