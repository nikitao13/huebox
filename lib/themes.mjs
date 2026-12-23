import { createHash } from 'node:crypto';
import path from 'node:path';

import { generateThemeFiles } from '../scripts/build-theme.mjs';
import { APPS, findApps } from './apps.mjs';
import { readText, replaceFiles } from './files.mjs';
import { getJson, removeJson, setJson } from './json-edit.mjs';
import { resolvePalette } from './palette.mjs';
import { getToml, removeToml, setToml } from './toml-edit.mjs';

const EDITORS = {
  json: { get: getJson, set: setJson, remove: removeJson },
  toml: { get: getToml, set: setToml, remove: removeToml },
};

/*
 * huebox's own record, in ~/.huebox/state.json. For each themed app it keeps the previous content
 * of every file it changed, so a revert does not depend on the palette or the huebox version.
 */
const statePath = ({ home, env }) => path.join(env.HUEBOX_HOME || path.join(home, '.huebox'), 'state.json');

function readState(context) {
  const file = statePath(context);
  const text = readText(file);
  if (text === null) return { version: 1, apps: {} };
  let state;
  try {
    state = JSON.parse(text);
  } catch {
    // Reported below, together with files that parse but are not ours.
  }
  if (state?.version !== 1 || typeof state.apps !== 'object' || state.apps === null) {
    throw new Error(`${file} is damaged or from a newer huebox. Nothing was changed.`);
  }
  return state;
}

function saveRecord(context, id, record) {
  const state = readState(context);
  if (record) state.apps[id] = record;
  else delete state.apps[id];
  const isEmpty = Object.keys(state.apps).length === 0;
  // It can hold copies of private config files, so only the user may read it.
  replaceFiles([[statePath(context), isEmpty ? null : `${JSON.stringify(state, null, 2)}\n`]], { newFileMode: 0o600 });
}

const hash = (text) => createHash('sha256').update(text).digest('hex');

function editConfig(file, edit) {
  try {
    return edit();
  } catch (error) {
    throw new Error(`Could not edit ${file}: ${error.message}. Nothing was changed.`);
  }
}

/** Planned file contents on top of what is on disk, so nothing is written until all of it is known. */
class Draft {
  #files = new Map();

  read(file) {
    return this.#files.has(file) ? this.#files.get(file) : readText(file);
  }

  write(file, content) {
    this.#files.set(file, content);
  }

  changes() {
    return [...this.#files].filter(([file, content]) => content !== readText(file));
  }
}

function describeChanges(changes) {
  return changes.map(([file, content]) => {
    if (content === null) return { action: 'delete', path: file };
    return { action: readText(file) === null ? 'create' : 'update', path: file };
  });
}

function undo(draft, { files, setting }) {
  const notes = [];
  for (const { path: file, before, afterHash } of files) {
    const current = draft.read(file);
    if (current === null || current === before) continue;
    if (hash(current) === afterHash) {
      draft.write(file, before);
    } else if (file !== setting?.path) {
      notes.push(`Kept ${file}, because it was edited after huebox added it.`);
    } else {
      const { format, keys, value, previous, dropEmptyParent } = setting;
      const editor = EDITORS[format];
      editConfig(file, () => {
        const active = editor.get(current, keys);
        if (active !== value) {
          notes.push(`Kept the theme set in ${file}${active ? ` (${active})` : ''}, because it was changed since.`);
        } else if (previous === null) {
          draft.write(file, editor.remove(current, keys, { dropEmptyParent }));
        } else {
          draft.write(file, editor.set(current, keys, previous));
        }
      });
    }
  }
  return notes;
}

function draftTheme(draft, plan) {
  const files = [];
  const replace = (file, content) => {
    files.push({ path: file, before: draft.read(file), afterHash: hash(content) });
    draft.write(file, content);
  };

  replace(plan.theme.path, plan.theme.content);
  if (!plan.setting) return { files };

  const { path: file, format, keys, value, initial } = plan.setting;
  const editor = EDITORS[format];
  const before = draft.read(file);
  const setting = { path: file, format, keys, value, previous: null, dropEmptyParent: true };
  let after = initial;
  if (before !== null) {
    editConfig(file, () => {
      after = editor.set(before, keys, value);
      setting.previous = editor.get(before, keys) ?? null;
      setting.dropEmptyParent = editor.remove(after, keys, { dropEmptyParent: true }) === before;
    });
  }
  replace(file, after);
  return { files, setting };
}

function commit(context, app, draft, previous, record) {
  const changes = draft.changes();
  const described = describeChanges(changes);
  // Recorded first: if huebox is interrupted during the swap, a revert can still sort it out.
  saveRecord(context, app.id, record);
  try {
    replaceFiles(changes);
  } catch (error) {
    saveRecord(context, app.id, previous);
    throw error;
  }
  return described;
}

function applyToApp(context, app, theme, { dryRun }) {
  const { name } = theme.palette;
  const previous = readState(context).apps[app.id];

  if (!app.plan) {
    app.check?.(theme);
    if (dryRun) return { changes: app.describe(theme), notes: [], needsChoice: true };
    const { record, notes } = app.apply(context, theme, previous);
    if (record) saveRecord(context, app.id, { theme: name, ...record });
    return { changes: app.describe(theme), notes, needsChoice: true };
  }

  const plan = app.plan(context, theme);
  const draft = new Draft();
  if (previous) undo(draft, previous);
  const record = { theme: name, ...draftTheme(draft, plan) };
  const changes = dryRun ? describeChanges(draft.changes()) : commit(context, app, draft, previous, record);
  return { changes, notes: changes.length ? plan.notes : [], needsChoice: !plan.setting };
}

function revertApp(context, app, { dryRun }) {
  const record = readState(context).apps[app.id];
  if (!record && !app.isManual) return { state: 'nothing', changes: [], notes: [] };

  if (!app.plan) {
    if (dryRun) return { changes: record ? [{ action: 'uninstall', path: record.plugin }] : [], notes: [] };
    const { notes } = app.revert(context, record);
    if (record) saveRecord(context, app.id, undefined);
    return { changes: [], notes };
  }

  const draft = new Draft();
  const notes = undo(draft, record);
  const changes = dryRun ? describeChanges(draft.changes()) : commit(context, app, draft, record, undefined);
  return { changes, notes };
}

// One app failing should not stop the others.
function forEachApp(apps, action) {
  return apps.map((app) => {
    const base = { id: app.id, label: app.label, changes: [], notes: [] };
    try {
      return { ...base, state: 'done', ...action(app) };
    } catch (error) {
      return { ...base, state: 'failed', error: error.message };
    }
  });
}

/**
 * Themes the named apps, or every supported app found on this computer. A result with `needsChoice`
 * means the theme is in place, but the user has to choose it in the app; its notes say how.
 */
export function applyTheme(context, { palette, apps, dryRun = false }) {
  // The apps get the resolved palette, where a left-out display name is filled in.
  const theme = { palette: resolvePalette(palette), files: generateThemeFiles(palette) };
  readState(context);
  const isFound = (app) => app.isFound(context);
  const targets = apps ? findApps(apps, isFound) : APPS.filter((app) => !app.isManual && isFound(app));
  return forEachApp(targets, (app) => applyToApp(context, app, theme, { dryRun }));
}

/** Undoes applyTheme for the named apps, or for every app huebox has themed. */
export function revertTheme(context, { apps, dryRun = false } = {}) {
  const records = readState(context).apps;
  const targets = findApps(apps ?? Object.keys(records), ({ id }) => Boolean(records[id]));
  return forEachApp(targets, (app) => revertApp(context, app, { dryRun }));
}

/** Lists every app with the theme huebox gave it and whether the app is still set to it. */
export function getStatus(context) {
  const state = readState(context);
  return APPS.map((app) => {
    const record = state.apps[app.id];
    const status = { id: app.id, label: app.label, isManual: Boolean(app.isManual), theme: record?.theme };
    status.isFound = app.isManual || app.isFound(context);
    if (!record?.setting) return status;
    const { path: file, format, keys, value } = record.setting;
    try {
      status.current = EDITORS[format].get(readText(file) ?? '', keys);
    } catch (error) {
      return { ...status, active: false, error: `Could not read ${file}: ${error.message}.` };
    }
    status.active = status.current === value;
    return status;
  });
}
