// Edits one value in a JSON or JSONC file and leaves every other character alone, so comments,
// ordering and formatting in someone's config survive. JSON.parse would lose the comments.

const LITERAL_RE = /true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const STRING_RE = /"(?:[^"\\\u0000-\u001f]|\\.)*"/y;

function invalid(position) {
  return new Error(`not valid JSON (near character ${position})`);
}

function match(regex, text, position) {
  regex.lastIndex = position;
  return regex.exec(text)?.[0];
}

function skipBlanks(text, position) {
  let i = position;
  while (i < text.length) {
    if (/\s/.test(text[i])) {
      i += 1;
    } else if (text.startsWith('//', i)) {
      const end = text.indexOf('\n', i);
      i = end === -1 ? text.length : end;
    } else if (text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i + 2);
      if (end === -1) throw invalid(i);
      i = end + 2;
    } else {
      break;
    }
  }
  return i;
}

function parseString(text, start) {
  const raw = match(STRING_RE, text, start);
  if (raw === undefined) throw invalid(start);
  try {
    return { type: 'string', start, end: start + raw.length, value: JSON.parse(raw) };
  } catch {
    throw invalid(start);
  }
}

function parseItems(text, start, close, parseItem) {
  const items = [];
  let i = skipBlanks(text, start + 1);
  while (text[i] !== close) {
    const item = parseItem(i);
    items.push(item);
    i = skipBlanks(text, item.end);
    if (text[i] === ',') {
      item.comma = i;
      i = skipBlanks(text, i + 1);
    } else if (text[i] !== close) {
      throw invalid(i);
    }
  }
  return { items, start, end: i + 1 };
}

function parseMember(text, start) {
  const key = parseString(text, start);
  const colon = skipBlanks(text, key.end);
  if (text[colon] !== ':') throw invalid(colon);
  const node = parseValue(text, skipBlanks(text, colon + 1));
  return { key: key.value, node, start, end: node.end };
}

function parseValue(text, start) {
  if (text[start] === '{') {
    return { type: 'object', ...parseItems(text, start, '}', (i) => parseMember(text, i)) };
  }
  if (text[start] === '[') {
    return { type: 'array', ...parseItems(text, start, ']', (i) => parseValue(text, i)) };
  }
  if (text[start] === '"') return parseString(text, start);
  const raw = match(LITERAL_RE, text, start);
  if (raw === undefined) throw invalid(start);
  return { type: 'literal', start, end: start + raw.length, value: JSON.parse(raw) };
}

function parseRoot(text) {
  const root = parseValue(text, skipBlanks(text, 0));
  const rest = skipBlanks(text, root.end);
  if (rest !== text.length) throw invalid(rest);
  if (root.type !== 'object') throw new Error('its top level is not an object');
  return root;
}

// JSON parsers let the last of several duplicate keys win.
function findMember(object, key) {
  return object.items.findLast((member) => member.key === key);
}

function lineIndent(text, position) {
  const lineStart = text.lastIndexOf('\n', position - 1) + 1;
  return text.slice(lineStart).match(/^\uFEFF?([ \t]*)/)[1];
}

function addMember(text, root, object, key, value) {
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const last = object.items.at(-1);
  const closing = object.end - 1;
  const blanksStart = text.slice(0, closing).search(/\s*$/);
  const insertAt = Math.max(blanksStart, last?.end ?? object.start + 1);

  if (last && !text.slice(object.start, object.end).includes('\n')) {
    const separator = last.comma === undefined ? ', ' : ' ';
    return `${text.slice(0, insertAt)}${separator}${JSON.stringify(key)}: ${JSON.stringify(value)}${text.slice(insertAt)}`;
  }

  const outer = lineIndent(text, object.start);
  const unit = (root.items.length && lineIndent(text, root.items[0].start)) || '  ';
  const indent = last ? lineIndent(text, last.start) : outer + unit;
  const body = JSON.stringify(value, null, unit).replaceAll('\n', newline + indent);
  const member = `${newline}${indent}${JSON.stringify(key)}: ${body}`;
  const comma = last && last.comma === undefined ? ',' : '';
  const beforeMember = last ? text.slice(0, last.end) + comma + text.slice(last.end, insertAt) : text.slice(0, insertAt);
  const afterMember = last ? text.slice(insertAt) : `${newline}${outer}${text.slice(closing)}`;
  return beforeMember + member + afterMember;
}

function toValue(node) {
  if (node.type === 'object') return Object.fromEntries(node.items.map(({ key, node: child }) => [key, toValue(child)]));
  if (node.type === 'array') return node.items.map(toValue);
  return node.value;
}

/** Reads the value at `path`, or undefined when it is not set. */
export function getJson(text, path) {
  if (text.trim() === '') return undefined;
  let node = parseRoot(text);
  for (const key of path) {
    if (node?.type !== 'object') return undefined;
    node = findMember(node, key)?.node;
  }
  return node && toValue(node);
}

/** The halves of a `{ "light": "one", "dark": "other" }` value, or undefined for anything else. */
export function getJsonPair(value) {
  const { light, dark } = value ?? {};
  return typeof light === 'string' && typeof dark === 'string' ? { light, dark } : undefined;
}

/** Changes the dark half of a pair, and none of the text around it. */
export const setJsonDark = (text, path, name) => setJson(text, [...path, 'dark'], name);

/** Sets the value at `path`, creating the objects on the way when they are missing. */
export function setJson(text, path, value) {
  if (text.trim() === '') return setJson('{}\n', path, value);
  const root = parseRoot(text);
  let object = root;
  for (const [depth, key] of path.entries()) {
    const member = findMember(object, key);
    const rest = path.slice(depth + 1);
    if (!member) {
      const nested = rest.reduceRight((inner, name) => ({ [name]: inner }), value);
      return addMember(text, root, object, key, nested);
    }
    if (rest.length === 0) {
      return text.slice(0, member.node.start) + JSON.stringify(value) + text.slice(member.node.end);
    }
    if (member.node.type !== 'object') throw new Error(`"${key}" is not an object`);
    object = member.node;
  }
  return text;
}

function cutMember(text, object, member) {
  const previous = object.items[object.items.indexOf(member) - 1];
  let start = member.start;
  let end = member.comma === undefined ? member.end : member.comma + 1;
  let head = text.slice(0, start);

  if (member.comma === undefined && previous) {
    head = text.slice(0, previous.comma) + text.slice(previous.comma + 1, start);
  }
  // Take the line with it when nothing else is on it; otherwise just the space before or after.
  const lineRest = text.slice(end).match(/^[ \t]*(?=\r?\n|$)/);
  const ownLine = /\n[ \t]*$/.test(head);
  if (ownLine && lineRest) return head.replace(/\r?\n[ \t]*$/, '') + text.slice(end + lineRest[0].length);
  if (member.comma === undefined) return head.replace(/[ \t]+$/, '') + text.slice(end);
  return head + text.slice(end).replace(/^[ \t]+/, '');
}

/** Removes the value at `path`; with `dropEmptyParent`, also an object that this leaves empty. */
export function removeJson(text, path, { dropEmptyParent = false } = {}) {
  if (text.trim() === '') return text;
  let object = parseRoot(text);
  for (const key of path.slice(0, -1)) {
    object = findMember(object, key)?.node;
    if (object?.type !== 'object') return text;
  }
  const member = findMember(object, path.at(-1));
  if (!member) return text;
  if (dropEmptyParent && path.length > 1 && object.items.length === 1) return removeJson(text, path.slice(0, -1));
  return cutMember(text, object, member);
}
