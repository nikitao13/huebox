import assert from 'node:assert/strict';
import test from 'node:test';

import { getGhostty, readLines, removeGhostty, setGhostty } from '../lib/ghostty-edit.mjs';

const THEME = ['theme'];

test('the last theme line counts, and only that one is changed', () => {
  const text = 'theme = Nord\nfont-size = 13\n  theme="Rose Pine"\n';
  assert.equal(getGhostty(text, THEME), 'Rose Pine');
  assert.equal(setGhostty(text, THEME, 'huebox'), 'theme = Nord\nfont-size = 13\n  theme=huebox\n');
});

test('comments and other keys are not the theme', () => {
  const text = '# theme = Nord\nwindow-theme = dark\ntheme\n';
  assert.equal(getGhostty(text, THEME), undefined);
  assert.equal(setGhostty(text, THEME, 'huebox'), `${text}theme = huebox\n`);
});

test('an empty theme is a value, as it resets the one before', () => {
  assert.equal(getGhostty('theme = Nord\ntheme =\n', THEME), '');
});

test('a hash after a value belongs to the value', () => {
  assert.equal(getGhostty('theme = a # b\n', THEME), 'a # b');
});

test('line endings, a byte order mark and a missing last line break are kept', () => {
  assert.equal(setGhostty('\uFEFFtheme = a\r\nx = 1\r\n', THEME, 'huebox'), '\uFEFFtheme = huebox\r\nx = 1\r\n');
  assert.equal(setGhostty('x = 1\r\ny = 2', THEME, 'huebox'), 'x = 1\r\ny = 2\r\ntheme = huebox\r\n');
  assert.equal(setGhostty('', THEME, 'huebox'), 'theme = huebox\n');
});

test('removing undoes adding', () => {
  for (const text of ['', 'x = 1\n', 'x = 1\r\n']) {
    assert.equal(removeGhostty(setGhostty(text, THEME, 'huebox'), THEME), text);
  }
});

test('a value that needs quotes gets them', () => {
  for (const value of [' a ', '"a"']) assert.equal(getGhostty(setGhostty('', THEME, value), THEME), value);
});

test('every option is read in order, with only the spaces Ghostty trims taken off', () => {
  assert.deepEqual(readLines('a = 1\n\n\t# b = 2\n\tc\t=\t"x=y" \r\nd = \u00A0e\nf = "\n'), [
    { key: 'a', value: '1' },
    { key: 'c', value: 'x=y' },
    { key: 'd', value: '\u00A0e' },
    { key: 'f', value: '"' },
  ]);
});
