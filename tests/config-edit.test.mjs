import assert from 'node:assert/strict';
import test from 'node:test';

import { getJson, removeJson, setJson } from '../lib/json-edit.mjs';
import { getToml, removeToml, setToml } from '../lib/toml-edit.mjs';

const THEME = ['theme', 'name'];
const TUI = ['tui', 'theme'];

test('setJson changes only the value and keeps comments and formatting', () => {
  const text = `{
  // my settings, see https://example.com/{docs}
  "theme": { "name": "nord", /* keep */ "mode": "dark" },
  "scroll": { "speed": 3 }, // fast
}
`;
  assert.equal(setJson(text, THEME, 'clawd'), text.replace('"nord"', '"clawd"'));
});

test('setJson adds a missing key to an existing object', () => {
  assert.equal(
    setJson('{\n  "theme": {\n    "mode": "dark"\n  }\n}\n', THEME, 'clawd'),
    '{\n  "theme": {\n    "mode": "dark",\n    "name": "clawd"\n  }\n}\n',
  );
});

test('setJson adds a missing section after the last one, past its comment', () => {
  assert.equal(
    setJson('{\n    "a": 1 // one\n}\n', THEME, 'clawd'),
    '{\n    "a": 1, // one\n    "theme": {\n        "name": "clawd"\n    }\n}\n',
  );
});

test('setJson handles trailing commas, one-line files, empty objects and empty files', () => {
  assert.equal(setJson('{\n  "a": 1,\n}', ['b'], 'x'), '{\n  "a": 1,\n  "b": "x"\n}');
  assert.equal(setJson('{"a":1}', ['b'], 'x'), '{"a":1, "b": "x"}');
  assert.equal(setJson('{}', ['b'], 'x'), '{\n  "b": "x"\n}');
  assert.equal(setJson('', ['b'], 'x'), '{\n  "b": "x"\n}\n');
});

test('setJson keeps Windows line endings and a byte order mark', () => {
  assert.equal(setJson('\uFEFF{\r\n  "a": 1\r\n}\r\n', ['b'], 'x'), '\uFEFF{\r\n  "a": 1,\r\n  "b": "x"\r\n}\r\n');
});

test('setJson uses the last of two duplicate keys, as JSON parsers do', () => {
  assert.equal(setJson('{"b": "1", "b": "2"}', ['b'], 'x'), '{"b": "1", "b": "x"}');
});

test('setJson refuses files it cannot edit safely', () => {
  assert.throws(() => setJson('{ "a": ', ['b'], 'x'), /not valid JSON/);
  assert.throws(() => setJson('{ "a": 1 } extra', ['b'], 'x'), /not valid JSON/);
  assert.throws(() => setJson('[1]', ['b'], 'x'), /not an object/);
  assert.throws(() => setJson('{"theme": "nord"}', THEME, 'clawd'), /"theme" is not an object/);
});

test('getJson reads through comments and returns undefined for missing keys', () => {
  assert.equal(getJson('{ /* c */ "theme": { "name": "no\\u0072d" } }', THEME), 'nord');
  assert.equal(getJson('{ "theme": {} }', THEME), undefined);
  assert.equal(getJson('', THEME), undefined);
});

test('getJson returns whole objects and arrays', () => {
  const text = '{ "scheme": { "light": "a", /* c */ "dark": "b" }, "list": [ { "name": "x" }, [1, true, null], ], "e": {} }';
  assert.deepEqual(getJson(text, ['scheme']), { light: 'a', dark: 'b' });
  assert.deepEqual(getJson(text, ['list']), [{ name: 'x' }, [1, true, null]]);
  assert.deepEqual(getJson(text, ['e']), {});
  assert.equal(getJson(text, ['list', 'name']), undefined);
});

test('removeJson undoes setJson', () => {
  for (const text of [
    '{\n  "a": 1\n}\n',
    '{\n  "a": 1 // one\n}\n',
    '{\r\n  "a": 1\r\n}\r\n',
    '{"a":1}',
    '{\n  "theme": {\n    "mode": "dark"\n  }\n}\n',
  ]) {
    const dropEmptyParent = !text.includes('theme');
    assert.equal(removeJson(setJson(text, THEME, 'clawd'), THEME, { dropEmptyParent }), text);
  }
});

test('removeJson keeps the neighbours of a key in the middle', () => {
  assert.equal(
    removeJson('{\n  "a": 1,\n  "b": 2, // two\n  // about c\n  "c": 3\n}', ['a']),
    '{\n  "b": 2, // two\n  // about c\n  "c": 3\n}',
  );
  assert.equal(removeJson('{"a": 1}', ['zzz']), '{"a": 1}');
});

test('setToml changes only the value and keeps its comment', () => {
  const text = 'model = "x"\n\n[tui]\ntheme = "nord" # mine\nnotifications = true\n\n[other]\ntheme = "leave me"\n';
  assert.equal(setToml(text, TUI, 'clawd'), text.replace('"nord"', '"clawd"'));
  assert.equal(setToml(text.replace('"nord"', "'nord'"), TUI, 'clawd'), text.replace('"nord"', '"clawd"'));
});

test('setToml adds the key to an existing section instead of repeating it', () => {
  assert.equal(
    setToml('[tui] # ui\nnotifications = true\n\n[mcp.a]\nx = 1\n', TUI, 'clawd'),
    '[tui] # ui\ntheme = "clawd"\nnotifications = true\n\n[mcp.a]\nx = 1\n',
  );
  assert.equal(setToml('[tui]', TUI, 'clawd'), '[tui]\ntheme = "clawd"');
});

test('setToml adds a missing section at the end', () => {
  assert.equal(setToml('model = "x"', TUI, 'clawd'), 'model = "x"\n\n[tui]\ntheme = "clawd"\n');
  assert.equal(setToml('', TUI, 'clawd'), '[tui]\ntheme = "clawd"\n');
  assert.equal(setToml('[tui.keys]\na = 1\n', TUI, 'clawd'), '[tui.keys]\na = 1\n\n[tui]\ntheme = "clawd"\n');
  assert.equal(setToml('a = 1\r\n', TUI, 'clawd'), 'a = 1\r\n\r\n[tui]\r\ntheme = "clawd"\r\n');
});

test('setToml follows dotted keys, where a [tui] section would be invalid', () => {
  assert.equal(setToml('tui.theme = "nord"\n', TUI, 'clawd'), 'tui.theme = "clawd"\n');
  assert.equal(
    setToml('tui.notifications = true\n[a]\nb = 1\n', TUI, 'clawd'),
    'tui.notifications = true\ntui.theme = "clawd"\n[a]\nb = 1\n',
  );
});

test('setToml is not fooled by section names inside strings and arrays', () => {
  const text = 'notes = """\n[tui]\ntheme = "fake"\n"""\nargs = [\n  ["tui"], # ]\n  \'theme = "fake"\',\n]\n';
  assert.equal(setToml(text, TUI, 'clawd'), `${text}\n[tui]\ntheme = "clawd"\n`);
});

test('setToml refuses files it cannot edit safely', () => {
  assert.throws(() => setToml('tui = { notifications = true }\n', TUI, 'clawd'), /inline/);
  assert.throws(() => setToml('[[tui]]\na = 1\n', TUI, 'clawd'), /list/);
  assert.throws(() => setToml('[tui]\ntheme = 3\n', TUI, 'clawd'), /not text/);
  assert.throws(() => setToml('a = """never closed\n', TUI, 'clawd'), /not valid TOML/);
  assert.throws(() => setToml('what is this\n', TUI, 'clawd'), /not valid TOML/);
});

test('getToml reads the active value', () => {
  assert.equal(getToml('[tui]\ntheme = "nord" # x\n', TUI), 'nord');
  assert.equal(getToml('[ "tui" ]\n"theme" = \'nord\'\n', TUI), 'nord');
  assert.equal(getToml('[other]\ntheme = "nord"\n', TUI), undefined);
});

test('removeToml undoes setToml', () => {
  for (const text of ['', 'model = "x"\n', '[tui]\nnotifications = true\n', 'a = 1\r\n', 'tui.x = 1\n']) {
    const dropEmptyParent = !text.includes('tui');
    assert.equal(removeToml(setToml(text, TUI, 'clawd'), TUI, { dropEmptyParent }), text);
  }
});

test('TOML where the setting is already a section is refused, not written twice', () => {
  for (const text of ['[tui.theme]\nx = 1\n', '[[tui.theme]]\nx = 1\n', '[tui]\ntheme.x = 1\n']) {
    assert.throws(() => setToml(text, ['tui', 'theme'], 'clawd'), /"tui.theme" is not text/, text);
  }
});
