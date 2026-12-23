// Edits one option in a Ghostty config and leaves every other character alone. Lines are read the way
// Ghostty reads them (`LineIterator` in its src/cli/args.zig): a `#` after a value is part of the value,
// and only spaces and tabs around a key or value are dropped.

const LINE_RE = /[^\n]*\n|[^\n]+$/g;
const OPTION_RE = /^([ \t\r]*)([^=]*?)[ \t]*=[ \t]*/;
const LINE_END_RE = /[ \t\r]*\n?$/;

const isQuoted = (value) => value.length >= 2 && value.startsWith('"') && value.endsWith('"');

function parse(text) {
  const options = [];
  const start = text.startsWith('\uFEFF') ? 1 : 0;
  for (const { 0: line, index } of text.slice(start).matchAll(LINE_RE)) {
    const content = line.replace(LINE_END_RE, '');
    const match = OPTION_RE.exec(content);
    if (!match || match[2].startsWith('#')) continue;
    const raw = content.slice(match[0].length);
    const lineStart = start + index;
    options.push({
      key: match[2],
      value: isQuoted(raw) ? raw.slice(1, -1) : raw,
      lineStart,
      lineEnd: lineStart + line.length,
      valueStart: lineStart + match[0].length,
      valueEnd: lineStart + content.length,
    });
  }
  return options;
}

const findLast = (text, [key]) => parse(text).findLast((option) => option.key === key);

/** Every option in order, as `{ key, value }`, without the quotes around a value. */
export const readLines = (text) => parse(text).map(({ key, value }) => ({ key, value }));

/** The last value of the key, which is the one that counts, or undefined when it is not set. */
export const getGhostty = (text, keys) => findLast(text, keys)?.value;

/** Changes the last line that sets the key, or adds one at the end. */
export function setGhostty(text, keys, value) {
  const written = isQuoted(value) || /^[ \t]|[ \t]$/.test(value) ? `"${value}"` : value;
  const option = findLast(text, keys);
  if (option) return text.slice(0, option.valueStart) + written + text.slice(option.valueEnd);
  const newline = /\r?\n/.exec(text)?.[0] ?? '\n';
  const isOpen = !/(?:^\uFEFF?|\n)$/.test(text);
  return `${text}${isOpen ? newline : ''}${keys[0]} = ${written}${newline}`;
}

/** Removes the last line that sets the key. */
export function removeGhostty(text, keys) {
  const option = findLast(text, keys);
  return option ? text.slice(0, option.lineStart) + text.slice(option.lineEnd) : text;
}

/** The themes a `theme` value names: one, or one each for light and dark. */
export const themeNames = (value) =>
  value.split(',').map((part) => part.replace(/^[ \t]*(?:(?:light|dark)[ \t]*:)?/, '').trim());
