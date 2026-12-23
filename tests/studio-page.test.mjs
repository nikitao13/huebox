import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { OVERRIDE_KEYS, resolvePalette } from '../lib/palette.mjs';
import { renderPreview, startPreview } from '../lib/preview.mjs';
import { SCRIPT } from '../lib/preview/client.mjs';
import {
  buttonsFor,
  describeOutcome,
  isChanged,
  latestOnly,
  parseHex,
  pickerValue,
  slugFrom,
  withAlpha,
  withColor,
  withoutOverride,
  withoutOverrides,
} from '../lib/preview/logic.mjs';
import { PANEL_STYLE } from '../lib/preview/panel-style.mjs';
import { palette } from './helpers.mjs';

const BASE = palette('mine', 'Mine');
const theme = (extra = {}) => ({ name: 'mine', displayName: 'Mine', colors: { ...BASE.colors }, ...extra });

test('the message after an action says what was saved, also when an app failed', () => {
  const say = (action, hasSaved, hasFailed) => describeOutcome({ action, hasSaved, hasFailed });
  assert.equal(say('apply', false, false), 'Applied.');
  assert.equal(say('apply', true, false), 'Saved. Applied.');
  assert.equal(say('apply', false, true), 'Some apps failed. See the list.');
  assert.equal(say('apply', true, true), 'Saved. Some apps failed. See the list.');
  assert.equal(say('revert', false, false), 'Reverted.');
});

const page = (input = theme(), { canSave = true, studio = true, ...options } = {}) =>
  renderPreview({
    input,
    themes: [],
    isRequested: true,
    studio: studio ? { token: 'tok', theme: '', revision: 'rev', canSave } : undefined,
    ...options,
  });

const markup = (html) => html.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>/g, '');
const rowOf = (html, section, key) =>
  html.match(new RegExp(`<li class="pick" data-section="${section}" data-key="${key}"[\\s\\S]*?</li>`))?.[0];
const buttonsOn = (html) => [...markup(html).matchAll(/<button[^>]* id="([^"]+)"/g)].map((match) => match[1]);

test('there is a picker and a hex field, both labelled, for the nine colors and every override', () => {
  const html = page();
  for (const [name, hex] of Object.entries(BASE.colors)) {
    const row = rowOf(html, 'colors', name);
    assert.match(row, new RegExp(`<input type="color" value="${hex.toLowerCase()}" aria-label="${name}, color picker">`));
    assert.match(row, new RegExp(`value="${hex}" aria-label="${name}, hex"`));
    assert.doesNotMatch(row, /reset|data-set/);
  }
  for (const [section, keys] of Object.entries(OVERRIDE_KEYS)) {
    for (const key of keys) {
      const row = rowOf(html, section, key);
      assert.ok(row, `${section}.${key}`);
      assert.match(row, /aria-label="[^"]+, color picker"/);
      assert.match(row, /aria-label="[^"]+, hex"/);
    }
  }
  assert.match(rowOf(html, 'core', 'textSecondary'), /title="textSecondary">text secondary</);
  assert.match(rowOf(html, 'shades', 'accent100'), />accent 100</);
  for (const title of ['Surfaces and text', 'Status and links', 'See-through borders', 'Code', 'Diffs', 'Shades']) {
    assert.match(html, new RegExp(`<summary>${title} `));
  }
  assert.doesNotMatch(html, /<details[^>]* open/);
});

test('a color huebox worked out is marked auto, and one set by hand can be reset', () => {
  const html = page(theme({ overrides: { core: { surface: '#123456' }, alpha: { border: '#FFFFFF33' } } }));
  const set = rowOf(html, 'core', 'surface');
  assert.match(set, /data-set="true"/);
  assert.match(set, /class="auto" hidden/);
  assert.doesNotMatch(set, /class="reset"[^>]* hidden/);
  assert.match(set, /value="#123456"/);

  const auto = rowOf(html, 'core', 'raised');
  assert.match(auto, /data-set="false"/);
  assert.match(auto, /class="auto">auto</);
  assert.match(auto, /class="reset"[^>]* hidden/);
  assert.ok(auto.includes(`value="${resolvePalette(theme()).core.raised}"`));

  // The picker shows the color, the field keeps how see-through it is.
  assert.match(rowOf(html, 'alpha', 'border'), /type="color" value="#ffffff"[\s\S]*value="#FFFFFF33"/);
  assert.match(html, /2 set by hand/);
  assert.match(html, /See-through borders <span class="count">1 set</);
});

test('colors set by hand come with a way to reset them all, shown only while there are some', () => {
  const hint = /<div class="all-auto" id="all-auto">\n<p>Colors set by hand don't follow the colors above\.<\/p>\n<button type="button" id="reset-all">Reset all to auto</;
  const set = page(theme({ overrides: { core: { surface: '#123456' } } }));
  assert.match(set, hint);
  // Outside the closed <details>, or it would not be seen.
  assert.match(set, /<\/details>\n<div class="all-auto"/);
  assert.match(page(), /<div class="all-auto" id="all-auto" hidden>/);
  assert.match(page(theme({ overrides: { core: {} } })), /id="all-auto" hidden>/);
});

test('each kind of theme has its own buttons', () => {
  const own = page();
  assert.deepEqual(
    buttonsOn(own).filter((id) => ['save', 'copy', 'undo', 'apply', 'revert'].includes(id)),
    ['save', 'copy', 'undo', 'apply', 'revert'],
  );
  assert.match(own, />Duplicate</);
  assert.match(own, /id="new-name" value="mine-2"/);

  // A built-in theme and a palette file alike: neither is saved over.
  const other = page(theme(), { canSave: false });
  assert.ok(!buttonsOn(other).includes('save'));
  assert.match(other, /id="copy">Save as new theme</);
  assert.match(other, /id="new-name" value="my-mine"/);
  assert.match(other, /id="revert"[^>]*title="Puts your apps back as they were before huebox"/);
  assert.match(other, /or run: <code>npx @nokeeffe\/huebox apply/);
  assert.doesNotMatch(other, /changes nothing/);
});

test('without a studio there is nothing to edit', () => {
  const html = markup(page(theme(), { studio: false }));
  assert.doesNotMatch(html, /<input|<button|<dialog|<details|huebox-token|class="panel"/);
  assert.match(html, /class="chip"/);
  assert.match(html, /The page itself changes nothing/);
});

test('hostile theme text stays text everywhere on a studio page', () => {
  const hostile = `"><img src=x onerror='alert(1)'>`;
  const html = page(theme({ displayName: hostile, description: hostile }), {
    themes: [{ name: hostile, displayName: hostile }],
    notice: hostile,
    applyCommand: hostile,
  });
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&quot;&gt;&lt;img'));
});

test('the one script is the one the CSP names, has no carriage returns and compiles', async (t) => {
  const server = await startPreview({
    list: () => [],
    load: () => theme(),
    studio: { open: () => ({ input: theme(), revision: 'rev', canSave: true }) },
  });
  t.after(() => server.close());
  const response = await fetch(server.url);
  const scripts = [...(await response.text()).matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0][1], SCRIPT);
  const hash = createHash('sha256').update(SCRIPT).digest('base64');
  assert.ok(response.headers.get('content-security-policy').includes(`script-src 'sha256-${hash}'`));
  assert.doesNotMatch(SCRIPT, /\r/);
  assert.doesNotThrow(() => new Function(SCRIPT));
  // HTML goes in at one place only, and nothing is run from text.
  assert.equal(SCRIPT.match(/innerHTML/g).length, 1);
  assert.doesNotMatch(SCRIPT, /outerHTML|insertAdjacentHTML|document\.write|\beval\(|\bimport\b|<\/script/);
});

test('the panel takes no color from the theme', () => {
  assert.doesNotMatch(PANEL_STYLE, /var\(/);
  assert.match(PANEL_STYLE, /\.panel :focus-visible\{outline:2px solid #/);
  const style = page().match(/<style>([\s\S]*?)<\/style>/)[1];
  // Rules of the read-only column must not reach into the panel.
  for (const rule of style.match(/^[^{}\n]*\.(chip|sample|fix|note|command)(?![-\w])[^{}\n]*(?=\{)/gm)) {
    assert.match(rule, /\.(side|panel)\b|\.colors/, rule);
  }
});

test('reads what is typed into a hex field', () => {
  assert.equal(parseHex('abc123', false), '#abc123');
  assert.equal(parseHex(' #ABC123 ', false), '#ABC123');
  assert.equal(parseHex('#abc', false), '#aabbcc');
  assert.equal(parseHex('#12345678', true), '#12345678');
  assert.equal(parseHex('#123456', true), '#123456');
  for (const bad of ['', '#', '#ab', '#abcd', '#12345', '#1234567', '#12345678', 'red', '#ggg', '##abc']) {
    assert.equal(parseHex(bad, false), null, bad);
  }
  assert.equal(parseHex('#abcd', true), null);
  assert.equal(pickerValue('#ABCDEF80'), '#abcdef');
  assert.equal(withAlpha('#000000', '#ffffff80'), '#00000080');
  assert.equal(withAlpha('#000000', '#ffffff'), '#000000');
});

test('makes a theme name out of what is typed', () => {
  assert.equal(slugFrom('  My Theme!! '), 'my-theme');
  assert.equal(slugFrom('Café  No.2'), 'cafe-no-2');
  assert.equal(slugFrom('--a__b--'), 'a-b');
  assert.equal(slugFrom('!!!'), '');
});

test('a draft knows what is set and whether it differs from what is saved', () => {
  const saved = { colors: { red: '#AA0000' }, overrides: {} };
  assert.equal(isChanged(saved, saved), false);
  assert.equal(isChanged(saved, withColor(saved, 'colors', 'red', '#aa0000')), false);
  assert.equal(isChanged(saved, withColor(saved, 'colors', 'red', '#bb0000')), true);
  const set = withColor(saved, 'ui', 'link', '#000001');
  assert.deepEqual(set.overrides, { ui: { link: '#000001' } });
  assert.equal(isChanged(saved, set), true);
  assert.deepEqual(withoutOverride(set, 'ui', 'link'), saved);
  assert.equal(isChanged(saved, withoutOverride(set, 'ui', 'link')), false);
  assert.deepEqual(saved, { colors: { red: '#AA0000' }, overrides: {} });
  // A section that is in the file but empty is no change.
  assert.equal(isChanged(saved, { colors: saved.colors, overrides: { core: {} } }), false);
});

test('which buttons can be used', () => {
  const state = { canSave: true, dirty: false, invalid: false, refused: false, acting: '', cut: false };
  const buttons = (change) => buttonsFor({ ...state, ...change });
  const enabled = (change) =>
    Object.entries(buttons(change))
      .filter(([, button]) => !button.disabled && !button.hidden)
      .map(([id]) => id);

  assert.deepEqual(enabled({}), ['copy', 'apply', 'revert']);
  assert.deepEqual(enabled({ dirty: true }), ['save', 'copy', 'undo', 'apply', 'revert']);
  assert.equal(buttons({ dirty: true }).apply.label, 'Save and apply');
  assert.deepEqual(enabled({ canSave: false, dirty: true }), ['save', 'copy', 'undo', 'revert']
    .filter((id) => id !== 'save'));
  assert.equal(buttons({ canSave: false, dirty: true }).apply.reason, 'Save it as a new theme first.');
  assert.equal(buttons({ canSave: false }).apply.label, 'Apply to my apps');
  for (const broken of [{ invalid: true }, { refused: true }]) {
    assert.deepEqual(enabled({ dirty: true, ...broken }), ['undo', 'revert']);
  }
  assert.deepEqual(enabled({ invalid: true }), ['undo', 'apply', 'revert']);
  assert.deepEqual(enabled({ dirty: true, acting: 'apply' }), []);
  assert.equal(buttons({ acting: 'apply' }).apply.label, 'Applying...');
  assert.equal(buttons({ acting: 'revert' }).revert.label, 'Reverting...');
  assert.deepEqual(enabled({ dirty: true, cut: true }), []);
});

test('resetting everything clears the overrides and leaves the nine colors', () => {
  const draft = { colors: { red: '#AA0000' }, overrides: { core: { surface: '#000001' }, ui: { link: '#000002' } } };
  const before = structuredClone(draft);
  assert.deepEqual(withoutOverrides(draft), { colors: { red: '#AA0000' }, overrides: {} });
  assert.deepEqual(draft, before);
  assert.equal(isChanged(draft, withoutOverrides(draft)), true);
});

// Requests that answer when the test says so.
function manual() {
  const waiting = [];
  const received = [];
  let value = 'a';
  const ask = latestOnly(
    () => new Promise((resolve, reject) => waiting.push({ value, resolve, reject })),
    (error, answer, isOutdated) => received.push([error?.message ?? answer, isOutdated]),
  );
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const change = (next) => {
    value = next;
    ask();
  };
  return { waiting, received, change, settle };
}

test('one draft request at a time, and the last one has the latest values', async () => {
  const s = manual();
  s.change('b');
  s.change('c');
  s.change('d');
  assert.equal(s.waiting.length, 1);
  s.waiting[0].resolve('b');
  await s.settle();
  assert.deepEqual(s.waiting.map((request) => request.value), ['b', 'd']);
  s.waiting[1].resolve('d');
  await s.settle();
  assert.deepEqual(s.received, [['b', true], ['d', false]]);
});

test('a failed request does not stop later ones', async () => {
  const s = manual();
  s.change('b');
  s.waiting[0].reject(new Error('gone'));
  await s.settle();
  s.change('c');
  s.waiting[1].resolve('c');
  await s.settle();
  assert.deepEqual(s.received, [['gone', false], ['c', false]]);
});
