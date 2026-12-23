// Edits VS Code's extensions.json, the list of installed extensions, with the get, set and remove of
// json-edit.mjs. `keys` is [extensionId, extensionsDir] and the value is the extension's folder name.
// VS Code writes the file minified, so it is rewritten that way; every other entry keeps all it had.
// The shape of an entry is VS Code's own and undocumented, unchanged since 2022.

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// Ids are not case-sensitive to VS Code.
const isEntry = (entry, id) => String(entry.identifier?.id).toLowerCase() === id.toLowerCase();

// Never guesses at a damaged list: writing over it would make VS Code lose track of the user's extensions.
function parse(text) {
  if (text.trim() === '') return [];
  let list;
  try {
    list = JSON.parse(text);
  } catch {
    throw new Error('it is not valid JSON');
  }
  if (!Array.isArray(list) || !list.every(isObject)) throw new Error('it is not a list of extensions');
  return list;
}

/** A folder as the path of a file URI: forward slashes, with one in front of a Windows drive. */
function uriPath(folder) {
  const slashed = /^[a-z]:/i.test(folder) ? folder.replaceAll('\\', '/') : folder;
  return slashed.startsWith('/') ? slashed : `/${slashed}`;
}

export const getExtension = (text, [id]) => parse(text).find((entry) => isEntry(entry, id))?.relativeLocation;

export function setExtension(text, [id, dir], folderName) {
  const list = parse(text);
  const entry = {
    identifier: { id },
    version: folderName.match(/-(\d+\.\d+\.\d+)$/)?.[1],
    location: { $mid: 1, path: uriPath(`${dir.replace(/[\\/]+$/, '')}/${folderName}`), scheme: 'file' },
    relativeLocation: folderName,
    // Pinned, so it is never updated from the marketplace; machine scoped, so settings sync leaves it here.
    metadata: { pinned: true, isMachineScoped: true, source: 'vsix' },
  };
  const index = list.findIndex((other) => isEntry(other, id));
  if (index === -1) list.push(entry);
  else list[index] = entry;
  return JSON.stringify(list);
}

export function removeExtension(text, [id]) {
  const list = parse(text);
  const others = list.filter((entry) => !isEntry(entry, id));
  return others.length === list.length ? text : JSON.stringify(others);
}
