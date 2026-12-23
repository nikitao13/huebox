// Edits one text value in a TOML file and leaves every other character alone. This is not a full
// TOML parser: it only finds where sections, keys and values start and end, and it refuses
// anything it does not recognise rather than guess.

const KEY_PART_RE = /[A-Za-z0-9_-]+|"(?:[^"\\\n]|\\.)*"|'[^'\n]*'/y;
const PLAIN_STRING_RE = /^(?:"(?:[^"\\\n]|\\.)*"|'[^'\n]*')$/;

function invalid(text, position) {
  return new Error(`not valid TOML (line ${text.slice(0, position).split('\n').length})`);
}

function skipSpaces(text, position) {
  let i = position;
  while (text[i] === ' ' || text[i] === '\t') i += 1;
  return i;
}

function lineEnd(text, position) {
  const end = text.indexOf('\n', position);
  if (end === -1) return text.length;
  return text[end - 1] === '\r' ? end - 1 : end;
}

function decode(raw) {
  if (raw[0] === "'") return raw.slice(1, -1);
  if (raw[0] !== '"') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return raw.slice(1, -1);
  }
}

function parseKeys(text, position) {
  const keys = [];
  let i = position;
  for (;;) {
    KEY_PART_RE.lastIndex = skipSpaces(text, i);
    const part = KEY_PART_RE.exec(text)?.[0];
    if (part === undefined) throw invalid(text, position);
    keys.push(decode(part));
    i = skipSpaces(text, KEY_PART_RE.lastIndex);
    if (text[i] !== '.') return { keys, end: i };
    i += 1;
  }
}

function skipString(text, position) {
  const quote = text[position];
  const isLong = text.startsWith(quote.repeat(3), position);
  const close = isLong ? quote.repeat(3) : quote;
  let i = position + close.length;
  while (i < text.length && !text.startsWith(close, i)) {
    if (!isLong && text[i] === '\n') break;
    i += quote === '"' && text[i] === '\\' ? 2 : 1;
  }
  if (!text.startsWith(close, i)) throw invalid(text, position);
  i += close.length;
  // A long string may end in up to two extra quotes that belong to its content.
  while (isLong && text[i] === quote) i += 1;
  return i;
}

function findValueEnd(text, start) {
  let depth = 0;
  let end = start;
  let i = start;
  while (i < text.length) {
    const char = text[i];
    if (char === '\n' && depth === 0) break;
    if (char === '#') {
      i = lineEnd(text, i);
      continue;
    }
    if (char === '"' || char === "'") {
      i = skipString(text, i);
      end = i;
      continue;
    }
    if (char === '[' || char === '{') depth += 1;
    if (char === ']' || char === '}') depth -= 1;
    i += 1;
    if (!/\s/.test(char)) end = i;
  }
  if (depth !== 0 || end === start) throw invalid(text, start);
  return end;
}

function parse(text) {
  const entries = [];
  let table = [];
  let i = 0;
  while (i < text.length) {
    if (/[\s\uFEFF]/.test(text[i])) {
      i += 1;
    } else if (text[i] === '#') {
      i = lineEnd(text, i);
    } else if (text[i] === '[') {
      const isList = text[i + 1] === '[';
      const { keys, end } = parseKeys(text, i + (isList ? 2 : 1));
      const close = isList ? ']]' : ']';
      const rest = text.slice(end + close.length, lineEnd(text, end));
      if (!text.startsWith(close, end) || !/^\s*(?:#.*)?$/.test(rest)) throw invalid(text, i);
      table = keys;
      entries.push({ kind: isList ? 'list' : 'table', path: keys, start: i, end: lineEnd(text, end) });
      i = lineEnd(text, end);
    } else {
      const { keys, end } = parseKeys(text, i);
      if (text[end] !== '=') throw invalid(text, i);
      const valueStart = skipSpaces(text, end + 1);
      const valueEnd = findValueEnd(text, valueStart);
      entries.push({
        kind: 'pair',
        path: [...table, ...keys],
        isDotted: table.length === 0 && keys.length > 1,
        start: i,
        end: lineEnd(text, valueEnd),
        valueStart,
        valueEnd,
      });
      i = lineEnd(text, valueEnd);
    }
  }
  return entries;
}

const samePath = (a, b) => a.length === b.length && a.every((key, index) => key === b[index]);

function findValue(text, entries, [section, key]) {
  for (const entry of entries) {
    if (samePath(entry.path, [section])) {
      if (entry.kind === 'list') throw new Error(`"${section}" is a list of sections`);
      if (entry.kind === 'pair') throw new Error(`"${section}" is written as an inline value`);
    }
  }
  const pair = entries.find((entry) => entry.kind === 'pair' && samePath(entry.path, [section, key]));
  // [section.key], or section.key.more = 1
  const isSection = entries.some(
    ({ kind, path }) => path[0] === section && path[1] === key && (kind !== 'pair' || path.length > 2),
  );
  if (isSection) throw new Error(`"${section}.${key}" is not text`);
  if (pair && !PLAIN_STRING_RE.test(text.slice(pair.valueStart, pair.valueEnd))) {
    throw new Error(`"${section}.${key}" is not text`);
  }
  return pair;
}

/** Reads the text at `[section] key`, or undefined when it is not set. */
export function getToml(text, path) {
  const pair = findValue(text, parse(text), path);
  return pair && decode(text.slice(pair.valueStart, pair.valueEnd));
}

/** Sets the text at `[section] key`, adding the key or the section when they are missing. */
export function setToml(text, path, value) {
  const [section, key] = path;
  const entries = parse(text);
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const quoted = JSON.stringify(value);

  const pair = findValue(text, entries, path);
  if (pair) return text.slice(0, pair.valueStart) + quoted + text.slice(pair.valueEnd);

  const insertAfter = (entry, line) => text.slice(0, entry.end) + newline + line + text.slice(entry.end);
  const table = entries.find((entry) => entry.kind === 'table' && samePath(entry.path, [section]));
  if (table) return insertAfter(table, `${key} = ${quoted}`);
  const dotted = entries.findLast((entry) => entry.isDotted && entry.path[0] === section);
  if (dotted) return insertAfter(dotted, `${section}.${key} = ${quoted}`);

  const block = `[${section}]${newline}${key} = ${quoted}${newline}`;
  if (text.trim() === '') return text + block;
  return `${text}${text.endsWith('\n') ? '' : newline}${newline}${block}`;
}

/** Removes `[section] key`; with `dropEmptyParent`, also a section that this leaves empty. */
export function removeToml(text, path, { dropEmptyParent = false } = {}) {
  const entries = parse(text);
  const pair = findValue(text, entries, path);
  if (!pair) return text;

  const index = entries.indexOf(pair);
  const header = entries[index - 1];
  const isAlone = header?.kind === 'table' && entries[index + 1]?.kind !== 'pair';
  const dropHeader = dropEmptyParent && isAlone && /^\s*$/.test(text.slice(header.end, pair.start));
  const head = text.slice(0, dropHeader ? header.start : pair.start);
  const tail = text.slice(pair.end).replace(/^\r?\n/, '');
  // setToml puts one blank line before a section it adds; take that away with it.
  return (dropHeader ? head.replace(/(\r?\n)\r?\n$/, '$1') : head) + tail;
}
