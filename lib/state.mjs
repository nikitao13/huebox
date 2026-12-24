/*
 * huebox's own record, in ~/.huebox/state.json, of what it takes to undo everything it did. It does
 * not depend on the palette or the huebox version. Per app:
 *   theme       the applied theme, on top of everything else
 *   files       its theme files, with the content that was there before
 *   settings    the settings naming it, or making the app load it, with the value each had before
 *   installed   the themes under it to switch between, by name, from `huebox install`
 *   originals   the settings before huebox, for when an installed theme is picked in the app
 *   mod         the files of a plugin that themes what the theme file cannot reach, like `files`
 * Of a config file only the setting and the few characters huebox changed are kept, never the rest of
 * it, which can hold secrets.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { hasTemp, hueboxDir, readText, removeTemps, replaceFiles, sleep } from './files.mjs';

const VERSION = 3;
// Far longer than any run takes. By then the number in a lock can belong to another program.
const LOCK_MAX_MS = 10 * 60_000;

const statePath = (context) => path.join(hueboxDir(context), 'state.json');

export const hash = (text) => createHash('sha256').update(text).digest('hex');

/** The text that differs, which is enough to go back from `after` to `before` exactly. */
export function findEdits(before, after) {
  const shorter = Math.min(before.length, after.length);
  let start = 0;
  while (start < shorter && before[start] === after[start]) start += 1;
  let same = 0;
  while (same < shorter - start && before.at(-1 - same) === after.at(-1 - same)) same += 1;
  const removed = before.slice(start, before.length - same);
  const added = after.slice(start, after.length - same);
  // A comma here and a line there have the user's text in between, which is left out.
  const kept = [removed, added].find((text) => text && removed.includes(text) && added.includes(text));
  if (!kept) return [{ start, removed, added: added.length }];
  const [inRemoved, inAdded] = [removed.indexOf(kept), added.indexOf(kept)];
  return [
    { start, removed: removed.slice(0, inRemoved), added: inAdded },
    {
      start: start + inAdded + kept.length,
      removed: removed.slice(inRemoved + kept.length),
      added: added.length - inAdded - kept.length,
    },
  ];
}

export const undoEdits = (text, edits) =>
  edits.reduceRight((now, { start, removed, added }) => now.slice(0, start) + removed + now.slice(start + added), text);

/** Versions 1 and 2 had one setting per app, and a copy of the config file it is in. */
function upgradeRecord({ files, setting, original, ...record }) {
  const config = files?.find((file) => file.path === setting?.path);
  const isCreated = config?.before === null;
  const current = config && !isCreated ? readText(config.path) : null;
  const isUntouched = current !== null && hash(current) === config.afterHash;
  const edits = isUntouched ? findEdits(config.before, current) : undefined;
  return {
    ...record,
    ...(files && { files: files.filter((file) => file !== config) }),
    ...(setting && { settings: [{ ...setting, created: isCreated, edits, afterHash: config?.afterHash }] }),
    ...(original && { originals: [original] }),
  };
}

// Inside withLock, the record is read once and written only when it changes.
const sessions = new WeakMap();

export function readState(context) {
  const session = sessions.get(context);
  if (session?.loaded) return session.state;
  const file = statePath(context);
  const text = readText(file);
  if (text === null) {
    const state = { version: VERSION, apps: {} };
    if (session) Object.assign(session, { loaded: true, text, state });
    return state;
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Reported below, together with files that parse but are not ours.
  }
  const isRecord =
    [1, 2, VERSION].includes(parsed?.version) && typeof parsed.apps === 'object' && parsed.apps !== null;
  if (!isRecord || (parsed.pending && !parsed.pending.changes?.length)) {
    throw new Error(`${file} is damaged or from a newer huebox. Nothing was changed.`);
  }
  const state =
    parsed.version === VERSION
      ? parsed
      : {
          version: VERSION,
          apps: Object.fromEntries(Object.entries(parsed.apps).map(([id, record]) => [id, upgradeRecord(record)])),
        };
  if (session) Object.assign(session, { loaded: true, text, state });
  return state;
}

function writeState(context, state) {
  const isEmpty = Object.keys(state.apps).length === 0 && !state.pending;
  const file = statePath(context);
  const text = isEmpty ? null : `${JSON.stringify(state, null, 2)}\n`;
  const session = sessions.get(context);
  const oldText = session?.loaded ? session.text : readText(file);
  if (text === oldText) return;
  // Only the user may read it. The text it had is known, so it need not be read back.
  replaceFiles([[file, text]], { newFileMode: 0o600, known: new Map([[file, oldText]]) });
  if (session?.loaded) session.text = text;
}

function setRecord(state, id, record) {
  if (record) state.apps[id] = record;
  else delete state.apps[id];
}

export function saveRecord(context, id, record) {
  const state = readState(context);
  setRecord(state, id, record);
  writeState(context, state);
}

/** What it takes to undo a change to a file. One that stays needs only the edits, so no config is copied. */
function describeChange(file, before, after) {
  const undo = before !== null && after !== null ? { edits: findEdits(before, after) } : { before };
  return { path: file, ...undo, afterHash: after === null ? null : hash(after) };
}

/**
 * Makes an app's file changes and records them. What is about to happen is written down first, so
 * that if huebox is stopped half-way, the next run can put things right. Only reordering the writes
 * would still leave gaps.
 */
export function commitChanges(context, id, changes, record, { expected } = {}) {
  const state = readState(context);
  if (changes.length > 0) {
    const before = (file) => (expected?.has(file) ? expected.get(file) : readText(file));
    const described = changes.map(([file, content]) => describeChange(file, before(file), content));
    // An app that is removed has no record; JSON leaves an undefined one out.
    const pending = { id, pid: process.pid, isReady: false, changes: described, record };
    const note = (isReady) => writeState(context, { ...state, pending: { ...pending, isReady } });
    note(false);
    try {
      replaceFiles(changes, { expected, onReady: () => note(true) });
    } catch (error) {
      writeState(context, state);
      throw error;
    }
  }
  setRecord(state, id, record);
  writeState(context, state);
}

/** Finishes or undoes what a huebox that was stopped had started. */
function recover(context) {
  const dir = hueboxDir(context);
  for (const name of fs.readdirSync(dir)) {
    if (/^state\.json\.\d+\.tmp$/.test(name)) fs.rmSync(path.join(dir, name), { force: true });
  }
  const state = readState(context);
  const pending = state.pending;
  if (!pending) return;
  delete state.pending;

  // The user may have edited these files since, so their content does not tell what was done to them.
  const isSwapped = ({ path: file, afterHash }) =>
    pending.isReady && (afterHash === null ? readText(file) === null : !hasTemp(file, pending.pid));
  if (isSwapped(pending.changes.at(-1))) {
    // They are swapped one after the other, so all of them were.
    setRecord(state, pending.id, pending.record);
  } else {
    const undone = [];
    for (const change of pending.changes.filter(isSwapped).reverse()) {
      const text = readText(change.path);
      const isAsPlanned = (text === null ? null : hash(text)) === change.afterHash;
      if (isAsPlanned) undone.push([change.path, change.edits ? undoEdits(text, change.edits) : change.before]);
    }
    replaceFiles(undone);
    // Without its temporary files, this would look like a finished run.
    writeState(context, { ...state, pending: { ...pending, isReady: false } });
  }
  removeTemps(pending.changes.map(({ path: file }) => file), pending.pid);
  writeState(context, state);
}

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Not allowed to signal it, so it is there.
    return error.code === 'EPERM';
  }
}

function isAbandoned(lock) {
  let text;
  let age;
  try {
    text = fs.readFileSync(lock, 'utf8');
    age = Date.now() - fs.statSync(lock).mtimeMs;
  } catch {
    // It is being deleted right now.
    return false;
  }
  const pid = Number(text);
  if (pid > 0) return pid === process.pid || !isRunning(pid) || age > LOCK_MAX_MS;
  // Empty for the moment between being created and being written.
  return age > 5000;
}

function takeLock(lock, waitMs) {
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      fs.mkdirSync(path.dirname(lock), { recursive: true });
      fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
      return;
    } catch (error) {
      // Windows refuses instead while the last lock is being deleted, and the folder can go with it.
      const isBusy = ['EEXIST', 'EPERM', 'EACCES', 'EBUSY', 'ENOENT'].includes(error.code);
      if (!isBusy || (error.code !== 'EEXIST' && Date.now() > deadline)) throw error;
    }
    if (isAbandoned(lock)) {
      fs.rmSync(lock, { force: true });
    } else if (Date.now() > deadline) {
      throw new Error(`Another huebox is still running. Try again when it is done. If none is, delete ${lock}.`);
    } else {
      sleep(25);
    }
  }
}

/** Runs `action` with no other huebox changing things, after repairing what a stopped one left. */
export function withLock(context, action) {
  const lock = path.join(hueboxDir(context), 'lock');
  takeLock(lock, context.lockWaitMs ?? 10_000);
  sessions.set(context, { loaded: false, text: null, state: undefined });
  try {
    recover(context);
    return action();
  } finally {
    sessions.delete(context);
    fs.rmSync(lock, { force: true });
    try {
      fs.rmdirSync(path.dirname(lock));
    } catch {
      // It still holds the record or the user's themes.
    }
  }
}
