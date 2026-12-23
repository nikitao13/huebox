import { createHash } from 'node:crypto';
import path from 'node:path';

import { generateThemeFiles } from '../scripts/build-theme.mjs';
import { APPS, findApps } from './apps.mjs';
import { hueboxDir, readText, replaceFiles } from './files.mjs';
import { getJson, removeJson, setJson } from './json-edit.mjs';
import { resolvePalette } from './palette.mjs';
import { getToml, removeToml, setToml } from './toml-edit.mjs';

const EDITORS = {
  json: { get: getJson, set: setJson, remove: removeJson },
  toml: { get: getToml, set: setToml, remove: removeToml },
};

/*
 * huebox's own record, in ~/.huebox/state.json. For each themed app it keeps the previous content
 * of every file it changed, so a revert does not depend on the palette or the huebox version:
 *   theme, files, setting   the applied theme, on top of everything else
 *   installed               the themes under it to switch between, by name, from `huebox install`
 *   original                the setting before huebox, for when an installed theme is picked in the app
 */
const statePath = (context) => path.join(hueboxDir(context), 'state.json');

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
  if (![1, 2].includes(state?.version) || typeof state.apps !== 'object' || state.apps === null) {
    throw new Error(`${file} is damaged or from a newer huebox. Nothing was changed.`);
  }
  return state;
}

function saveRecord(context, id, record) {
  const state = readState(context);
  if (record) state.apps[id] = record;
  else delete state.apps[id];
  const isEmpty = Object.keys(state.apps).length === 0;
  // Versions of huebox before `install` only know 1. They would lose track of the installed themes, so they must refuse.
  state.version = Object.values(state.apps).some(({ installed }) => installed) ? 2 : 1;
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

  // Files are swapped in the order last written, so a setting follows the theme file it names.
  write(file, content) {
    this.#files.delete(file);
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

/** A setting's value as words. Some apps also allow an object, such as one theme each for light and dark. */
export function describeValue(value) {
  if (typeof value === 'string') return value;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return JSON.stringify(value);
  return Object.entries(value)
    .map(([key, part]) => `${key}: ${describeValue(part)}`)
    .join(', ');
}

/** Puts files back as they were before huebox. `settingNote` says so when the user's own pick was kept. */
function undo(draft, { files, setting }) {
  const notes = [];
  let settingNote;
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
          settingNote = `Kept the theme set in ${file}${active ? ` (${describeValue(active)})` : ''}, because it was changed since.`;
        } else if (previous === null) {
          draft.write(file, editor.remove(current, keys, { dropEmptyParent }));
        } else {
          draft.write(file, editor.set(current, keys, previous));
        }
      });
    }
  }
  return { notes, settingNote };
}

/** Whether a setting has one of the values, on its own or in a light and dark pair. */
function usesOneOf(values, current) {
  const parts = current !== null && typeof current === 'object' ? Object.values(current) : [current];
  return parts.some((part) => part !== undefined && values.includes(part));
}

const installedIn = (record) => record?.installed ?? {};

// How the setting was found, which is what it takes to restore it.
function readSetting({ get, set, remove }, text, keys, value) {
  if (text === null) return { previous: null, dropEmptyParent: true };
  return {
    previous: get(text, keys) ?? null,
    dropEmptyParent: remove(set(text, keys, value), keys, { dropEmptyParent: true }) === text,
  };
}

/** The user's setting from before huebox, seeing past any huebox theme they have picked since. */
function findOriginal(draft, { path: file, format, keys, value }, record) {
  const found = editConfig(file, () => readSetting(EDITORS[format], draft.read(file), keys, value));
  const ours = [record.setting, ...Object.values(installedIn(record))].filter(Boolean).map((theme) => theme.value);
  if (!usesOneOf(ours, found.previous)) return { path: file, format, keys, ...found };
  if (record.original) return record.original;
  const { previous, dropEmptyParent } = record.setting;
  return { path: file, format, keys, previous, dropEmptyParent };
}

/** Sets the original theme again if the app was left on one that is now gone. */
function restoreOriginal(draft, original, goneValues) {
  if (!original) return false;
  const { path: file, format, keys, previous, dropEmptyParent } = original;
  const text = draft.read(file);
  if (text === null) return false;
  const editor = EDITORS[format];
  return editConfig(file, () => {
    if (!usesOneOf(goneValues, editor.get(text, keys))) return false;
    const isUnset = previous === null;
    draft.write(file, isUnset ? editor.remove(text, keys, { dropEmptyParent }) : editor.set(text, keys, previous));
    return true;
  });
}

/** Refuses a theme that the app would show under the same name as another. */
function refuseTwin(record, name, value) {
  const others = Object.entries(installedIn(record));
  if (record?.setting) others.push([record.theme, record.setting]);
  const twin = others.find(([other, theme]) => other !== name && theme.value?.toLowerCase() === value?.toLowerCase());
  if (value !== undefined && twin) {
    throw new Error(`"${value}" is already the display name of ${twin[0]}. Give ${name} another displayName.`);
  }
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
  const found = editConfig(file, () => readSetting(editor, before, keys, value));
  replace(file, before === null ? initial : editor.set(before, keys, value));
  return { files, setting: { path: file, format, keys, value, ...found } };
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
  const { name, displayName } = theme.palette;
  const previous = readState(context).apps[app.id];
  // The installed themes stay underneath whichever one is applied.
  const underneath = { installed: previous?.installed, original: previous?.original };

  if (!app.plan) {
    app.check?.(theme);
    refuseTwin(underneath, name, displayName);
    if (dryRun) return { changes: app.describe(theme), notes: [], needsChoice: true };
    const { record, notes } = app.apply(context, theme, previous);
    if (record) saveRecord(context, app.id, { theme: name, ...record, ...underneath });
    return { changes: app.describe(theme), notes, needsChoice: true };
  }

  const plan = app.plan(context, theme);
  refuseTwin(underneath, name, plan.setting?.value);
  const draft = new Draft();
  if (previous) undo(draft, previous);
  const record = { theme: name, ...draftTheme(draft, plan), ...underneath };
  const changes = dryRun ? describeChanges(draft.changes()) : commit(context, app, draft, previous, record);
  return { changes, notes: changes.length ? plan.notes : [], needsChoice: !plan.setting };
}

/** Puts a theme file underneath the applied theme, which may be the same file. */
function draftInstalled(draft, record, name, { path: file, content }, value) {
  const applied = record.files.find((entry) => entry.path === file);
  const onDisk = draft.read(file);
  const found = applied && onDisk !== null && hash(onDisk) === applied.afterHash ? applied.before : onDisk;
  const known = record.installed[name];
  const isOurs = known?.path === file && found !== null && hash(found) === known.afterHash;
  record.installed[name] = { path: file, value, before: isOurs ? known.before : found, afterHash: hash(content) };
  if (applied) Object.assign(applied, { before: content, afterHash: hash(content) });
  draft.write(file, content);
}

/** The themes the app can take. Many at once skip a refused one; if all are, the first reason is thrown. */
function selectThemes(themes, skipRefused, check) {
  const accepted = [];
  const refused = [];
  for (const theme of themes) {
    try {
      accepted.push([theme, check(theme)]);
    } catch (error) {
      if (!skipRefused) throw error;
      refused.push([theme.palette.name, error]);
    }
  }
  if (accepted.length === 0 && refused.length > 0) throw refused[0][1];
  return { accepted, notes: refused.map(([name, { message }]) => `Skipped ${name}: ${message}`) };
}

function installInApp(context, app, themes, { dryRun, skipRefused }) {
  if (app.holdsOne) {
    throw new Error(`${app.label} takes one theme at a time. Use huebox apply ${app.id} --theme <name>.`);
  }
  const previous = readState(context).apps[app.id];
  const record = { files: [], ...structuredClone(previous) };
  record.installed ??= {};
  const names = (accepted) => accepted.map(([{ palette }]) => palette.name);

  if (!app.plan) {
    const twins = { installed: { ...record.installed } };
    const { accepted, notes } = selectThemes(themes, skipRefused, (theme) => {
      const { name, displayName } = theme.palette;
      app.check(theme);
      refuseTwin(twins, name, displayName);
      twins.installed[name] = { value: displayName };
    });
    for (const [theme] of dryRun ? [] : accepted) {
      const { name, displayName } = theme.palette;
      record.installed[name] = { ...app.add(context, theme, record), value: displayName };
      // Recorded one by one, so that stopping half-way leaves nothing behind that a revert would miss.
      saveRecord(context, app.id, record);
    }
    const changes = accepted.flatMap(([theme]) => app.describe(theme));
    return { changes, themes: names(accepted), notes: [app.switchNote, ...notes] };
  }

  const draft = new Draft();
  const { accepted, notes } = selectThemes(themes, skipRefused, (theme) => {
    const { name } = theme.palette;
    const plan = app.plan(context, theme);
    refuseTwin(record, name, plan.setting?.value);
    if (plan.setting) record.original = findOriginal(draft, plan.setting, record);
    draftInstalled(draft, record, name, plan.theme, plan.setting?.value);
    return plan;
  });
  const changes = dryRun ? describeChanges(draft.changes()) : commit(context, app, draft, previous, record);
  return { changes, themes: names(accepted), notes: [...(changes.length ? [app.switchNote] : []), ...notes] };
}

/** Removes the installed themes of an app that has its own way of doing that, one by one like they were added. */
function removeInstalled(context, app, record) {
  const notes = [];
  for (const [name, theme] of Object.entries(installedIn(record))) {
    if (theme.plugin !== record.plugin) notes.push(...app.revert(context, theme).notes);
    delete record.installed[name];
    saveRecord(context, app.id, record);
  }
  return notes;
}

function revertApp(context, app, { dryRun }) {
  const record = readState(context).apps[app.id];
  if (!record && !app.isManual) return { state: 'nothing', changes: [], notes: [] };

  if (!app.plan) {
    const plugins = [record, ...Object.values(installedIn(record))].map((theme) => theme?.plugin).filter(Boolean);
    if (dryRun) return { changes: [...new Set(plugins)].map((plugin) => ({ action: 'uninstall', path: plugin })), notes: [] };
    const notes = removeInstalled(context, app, record);
    if (app.isManual || record.plugin) notes.push(...app.revert(context, record).notes);
    if (record) saveRecord(context, app.id, undefined);
    return { changes: [], notes: [...new Set(notes)] };
  }

  const draft = new Draft();
  const installed = Object.values(installedIn(record));
  const applied = undo(draft, record);
  const { notes: installedNotes } = undo(draft, { files: installed });
  const themes = [...installed, { path: record.files[0]?.path, value: record.setting?.value }];
  const gone = themes.filter((theme) => theme.value !== undefined && draft.read(theme.path) === null).map(({ value }) => value);
  const isRestored = restoreOriginal(draft, record.original, gone);
  const settingNote = applied.settingNote && !isRestored ? [applied.settingNote] : [];
  // An edited file can be both applied and installed.
  const notes = [...new Set([...applied.notes, ...settingNote, ...installedNotes, ...(app.leftovers?.(context, gone) ?? [])])];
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

/**
 * Adds themes to the named apps, or to every app found that can hold several, for the user to switch
 * between in the app. The theme in use stays. With `skipRefused`, a theme an app cannot take is noted
 * instead of stopping the others.
 */
export function installThemes(context, { palettes, apps, dryRun = false, skipRefused = false }) {
  const themes = palettes.map((palette) => ({ palette: resolvePalette(palette), files: generateThemeFiles(palette) }));
  readState(context);
  const isFound = (app) => app.isFound(context);
  const targets = apps ? findApps(apps, isFound) : APPS.filter((app) => !app.holdsOne && isFound(app));
  return forEachApp(targets, (app) => installInApp(context, app, themes, { dryRun, skipRefused }));
}

/** Undoes applyTheme and installThemes for the named apps, or for every app huebox has themed. */
export function revertTheme(context, { apps, dryRun = false } = {}) {
  const records = readState(context).apps;
  const targets = findApps(apps ?? Object.keys(records), ({ id }) => Boolean(records[id]));
  return forEachApp(targets, (app) => revertApp(context, app, { dryRun }));
}

/**
 * Lists every app with the huebox theme it uses, or else the one huebox applied and what the app is
 * set to now. `installed` names the themes to switch between, when there are any.
 */
export function getStatus(context) {
  const state = readState(context);
  return APPS.map((app) => {
    const record = state.apps[app.id];
    const status = { id: app.id, label: app.label, isManual: Boolean(app.isManual), theme: record?.theme };
    status.isFound = app.isManual || app.isFound(context);
    const installed = installedIn(record);
    const names = new Set([...Object.keys(installed), record?.theme].filter(Boolean));
    status.installed = Object.keys(installed).length > 0 ? [...names] : [];
    const setting = record?.setting ?? record?.original;
    if (!setting) return status;
    const { path: file, format, keys } = setting;
    try {
      status.current = EDITORS[format].get(readText(file) ?? '', keys);
    } catch (error) {
      return { ...status, active: false, error: `Could not read ${file}: ${error.message}.` };
    }
    const themes = [...Object.entries(installed), [record.theme, record.setting]];
    const inUse = themes.find(([, theme]) => theme?.value !== undefined && theme.value === status.current);
    status.active = inUse !== undefined;
    if (inUse) [status.theme] = inUse;
    return status;
  });
}
