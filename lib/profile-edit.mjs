// Edits huebox's block in a PowerShell profile, with the get, set and remove of json-edit.mjs. `keys` is
// not used. The block is the lines between two marker lines; every other character is left as it is.

const START = '# >>> huebox >>>';
const END = '# <<< huebox <<<';
const LINE_END = /\r?\n$/;

/** The lines of a file, each with its line end, and where the block starts and ends. */
function scan(text) {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
  const lines = text.slice(bom.length).match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const isMarker = (line, marker) => line.replace(LINE_END, '').trimEnd() === marker;
  const starts = lines.flatMap((line, i) => (isMarker(line, START) ? [i] : []));
  if (starts.length > 1) throw new Error('it has more than one huebox block. Delete all but one, then run this again');
  const [start] = starts;
  const found = lines.findIndex((line, i) => i > start && isMarker(line, END));
  return { bom, lines, start, end: found === -1 ? undefined : found };
}

/** Like scan, for changing the file, which is not safe without knowing where the block ends. */
function scanWhole(text) {
  const found = scan(text);
  if (found.start !== undefined && found.end === undefined) {
    throw new Error(`it has "${START}" without "${END}" after it. Delete the first line or add the second`);
  }
  return found;
}

export function getBlock(text) {
  const { lines, start, end } = scan(text);
  if (end === undefined) return undefined;
  const inside = lines.slice(start + 1, end).map((line) => line.replace(LINE_END, ''));
  return inside.join('\n').replace(/(\n[ \t]*)+$/, '');
}

export function setBlock(text, keys, value) {
  const { bom, lines, start, end } = scanWhole(text);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const block = [START, ...value.split('\n'), END].join(eol);
  if (start !== undefined) {
    const lineEnd = lines[end].match(LINE_END)?.[0] ?? '';
    return bom + lines.slice(0, start).join('') + block + lineEnd + lines.slice(end + 1).join('');
  }
  const body = lines.join('');
  if (body === '') return bom + block + eol;
  // One empty line sets it apart from what is there.
  return bom + body + (body.endsWith('\n') ? '' : eol) + eol + block + eol;
}

export function removeBlock(text) {
  const { bom, lines, start, end } = scanWhole(text);
  if (start === undefined) return text;
  const before = lines.slice(0, start);
  // The empty line that setBlock added.
  if (before.at(-1)?.replace(LINE_END, '') === '') before.pop();
  return bom + before.join('') + lines.slice(end + 1).join('');
}
