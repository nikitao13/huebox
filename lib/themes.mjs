import fs from 'node:fs';
import path from 'node:path';

import { generateThemeFiles } from '../scripts/build-theme.mjs';
import { APPS, findApps } from './apps.mjs';
import { holdsOnly, readText } from './files.mjs';
import { getJson, removeJson, setJson } from './json-edit.mjs';
import { resolvePalette } from './palette.mjs';
import { commitChanges, findEdits, hash, readState, saveRecord, undoEdits, withLock } from './state.mjs';
import { getToml, removeToml, setToml } from './toml-edit.mjs';

// The one theme file that apps with `isLive` watch. `apply` rewrites it, so open windows follow.
const LIVE_NAME = 'huebox';

const EDITORS = {
  json: { get: getJson, set: setJson, remove: removeJson },
  toml: { get: getToml, set: setToml, remove: removeToml },
};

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

/** Puts files back as they were before huebox. `settingNotes` has a note by file for each setting the user changed. */
function undo(draft, { files = [], settings = [] }) {
  const notes = [];
  const settingNotes = new Map();
  for (const { path: file, before, afterHash } of files) {
    const current = draft.read(file);
    if (current === null || current === before) continue;
    if (hash(current) === afterHash) draft.write(file, before);
    else notes.push(`Kept ${file}, because it was edited after huebox added it.`);
  }
  for (const { path: file, format, keys, value, previous, dropEmptyParent, created, edits, afterHash } of settings) {
    const current = draft.read(file);
    if (current === null) continue;
    if ((created || edits) && hash(current) === afterHash) {
      draft.write(file, created ? null : undoEdits(current, edits));
      continue;
    }
    const editor = EDITORS[format];
    editConfig(file, () => {
      const active = editor.get(current, keys);
      if (active !== value) {
        settingNotes.set(
          file,
          `Kept the theme set in ${file}${active ? ` (${describeValue(active)})` : ''}, because it was changed since.`,
        );
      } else if (previous === null) {
        draft.write(file, editor.remove(current, keys, { dropEmptyParent }));
      } else {
        draft.write(file, editor.set(current, keys, previous));
      }
    });
  }
  return { notes, settingNotes };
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

/**
 * A setting from before huebox. If it names one of `ours`, it is what the user had before that, or in
 * another copy of the app, for settings that were copied from there.
 */
function seePast(ours, file, found, record) {
  if (!usesOneOf(ours.map(({ value }) => value), found.previous)) return found;
  const known = [...(record.originals ?? []), ...(record.settings ?? [])];
  const { previous = null, dropEmptyParent = false } = known.find((setting) => setting.path === file) ?? known[0] ?? {};
  return { previous, dropEmptyParent };
}

/** The user's setting from before huebox, seeing past any huebox theme they have picked since. */
function findOriginal(draft, { path: file, format, keys, value }, record) {
  const found = editConfig(file, () => readSetting(EDITORS[format], draft.read(file), keys, value));
  const ours = [...(record.settings ?? []), ...Object.values(installedIn(record))];
  return { path: file, format, keys, ...seePast(ours, file, found, record) };
}

/** Sets the original theme again if the app was left on one that is now gone. */
function restoreOriginal(draft, original, goneValues) {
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
  for (const setting of record?.settings ?? []) others.push([record.theme, setting]);
  const twin = others.find(([other, theme]) => other !== name && theme.value?.toLowerCase() === value?.toLowerCase());
  if (value !== undefined && twin) {
    throw new Error(`"${value}" is already the display name of ${twin[0]}. Give ${name} another displayName.`);
  }
}

function draftTheme(draft, { theme, settings = [] }, record = {}) {
  const file = { path: theme.path, before: draft.read(theme.path), afterHash: hash(theme.content) };
  draft.write(theme.path, theme.content);
  return {
    files: [file],
    settings: settings.map(({ path: config, format, keys, value, initial }) => {
      const editor = EDITORS[format];
      const before = draft.read(config);
      const found = editConfig(config, () => readSetting(editor, before, keys, value));
      const after = before === null ? initial : editor.set(before, keys, value);
      draft.write(config, after);
      // The theme it replaces is on its way out, so nothing may go back to it.
      const original = seePast(record.settings ?? [], config, found, record);
      const isExact = original === found;
      const origin = before === null ? { created: true } : isExact ? { edits: findEdits(before, after) } : {};
      return { path: config, format, keys, value, ...original, ...origin, afterHash: hash(after) };
    }),
  };
}

function commit(context, app, draft, record) {
  const changes = draft.changes();
  const described = describeChanges(changes);
  commitChanges(context, app.id, changes, record);
  return described;
}

/** An app that only looks at its settings file has to be told when just the theme file behind it changed. */
function nudge(app, changes, settings) {
  if (!app.watchesSettings || changes.length === 0) return;
  const now = new Date();
  for (const { path: file } of settings) {
    if (changes.some((change) => change.path === file)) continue;
    try {
      fs.utimesSync(file, now, now);
    } catch {
      // The theme is in place either way; a restart shows it.
    }
  }
}

/*
 * The mod goes in after the theme is in place, so that nothing wrong with it can stop the theme.
 * `record` is what has just been saved for the app, and the mod's files join it.
 */
function applyMod(context, app, theme, record, dryRun) {
  const left = (why) => ({ changes: [], notes: [`Left the Claude desktop app as it is: ${why}`] });
  try {
    const { dir, files } = app.mod(context, theme);
    const previous = record.mod ?? [];
    const isRecorded = previous.some((entry) => entry.path.startsWith(`${dir}${path.sep}`));
    // A link is someone's own, even one that leads to an empty folder.
    const isLink = fs.lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink();
    const isFound = !isLink && !isRecorded && app.foundMod(context).length > 0;
    if (isLink || !(isRecorded || isFound || holdsOnly(dir))) {
      return left(`${dir} already holds files huebox did not add. Delete that folder to let huebox add its mod there.`);
    }

    const draft = new Draft();
    if (!isFound) undo(draft, { files: previous });
    const mod = files.map(({ path: file, content }) => {
      // What huebox finds of its own is not something to put back on revert.
      const entry = { path: file, before: isFound ? null : draft.read(file), afterHash: hash(content) };
      draft.write(file, content);
      return entry;
    });
    const changes = draft.changes();
    const described = describeChanges(changes);
    if (dryRun) return { changes: described, notes: [] };
    commitChanges(context, app.id, changes, { ...record, mod });
    const isNew = described.some((change) => change.action === 'create' && change.path === files.at(-1).path);
    const notes = isNew
      ? ['Added a mod that colors the Code tab of the Claude desktop app:', `${dir}. Open a new session there to see it.`]
      : [];
    return { changes: described, notes };
  } catch (error) {
    return left(error.message);
  }
}

/** Removes the folders that held a mod, where that left them empty. Each of `files` is one folder deep in it. */
function removeModFolders(files) {
  const root = path.dirname(path.dirname(files[0].path));
  for (const folder of [...files.map((file) => path.dirname(file.path)), root]) {
    try {
      fs.rmdirSync(folder);
    } catch {
      // It still holds something, or is already gone.
    }
  }
}

function applyToApp(context, app, theme, { dryRun }) {
  const { name, displayName } = theme.palette;
  const previous = readState(context).apps[app.id];
  // The installed themes stay underneath whichever one is applied, and the mod stays until it is replaced.
  const underneath = { installed: previous?.installed, originals: previous?.originals, mod: previous?.mod };

  if (!app.plan) {
    app.check?.(theme);
    refuseTwin(underneath, name, displayName);
    if (dryRun) return { changes: app.describe(theme), notes: [], needsChoice: true };
    const { record, notes } = app.apply(context, theme, previous);
    if (record) saveRecord(context, app.id, { theme: name, ...record, ...underneath });
    return { changes: app.describe(theme), notes, needsChoice: true };
  }

  const plan = app.plan(context, { ...theme, slug: app.isLive ? LIVE_NAME : name });
  const [setting] = plan.settings ?? [];
  refuseTwin(underneath, name, setting?.value);
  const draft = new Draft();
  if (previous) undo(draft, previous);
  const record = { theme: name, ...draftTheme(draft, plan, previous), ...underneath };
  const changes = dryRun ? describeChanges(draft.changes()) : commit(context, app, draft, record);
  if (!dryRun) nudge(app, changes, record.settings);
  // Whether windows that are open now will follow.
  const isFollowed = app.isLive
    ? previous?.settings?.some(({ value }) => value === setting?.value)
    : Boolean(underneath.installed?.[name]);
  const notes = isFollowed && plan.liveNotes ? plan.liveNotes : plan.notes;
  const desktop = app.mod ? applyMod(context, app, theme, record, dryRun) : { changes: [], notes: [] };
  const all = [...changes, ...desktop.changes];
  return { changes: all, notes: [...(all.length ? notes : []), ...desktop.notes], needsChoice: !setting };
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
    if (app.isLive && name === LIVE_NAME) {
      throw new Error(`"${name}" is the name huebox uses for the theme you apply. Rename that theme.`);
    }
    const plan = app.plan(context, { ...theme, slug: name });
    const value = plan.settings?.[0].value;
    refuseTwin(record, name, value);
    if (plan.settings) record.originals = plan.settings.map((setting) => findOriginal(draft, setting, record));
    draftInstalled(draft, record, name, plan.theme, value);
    return plan;
  });
  const changes = dryRun ? describeChanges(draft.changes()) : commit(context, app, draft, record);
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
  if (app.isManual) return { ...app.revert(context), needsChoice: true };

  if (!app.plan) {
    const plugins = [record, ...Object.values(installedIn(record))].map((theme) => theme?.plugin).filter(Boolean);
    if (dryRun) return { changes: [...new Set(plugins)].map((plugin) => ({ action: 'uninstall', path: plugin })), notes: [] };
    const notes = removeInstalled(context, app, record);
    if (record.plugin) notes.push(...app.revert(context, record).notes);
    saveRecord(context, app.id, undefined);
    return { changes: [], notes: [...new Set(notes)] };
  }

  const draft = new Draft();
  const installed = Object.values(installedIn(record));
  const settings = record.settings ?? [];
  const applied = undo(draft, record);
  const { notes: installedNotes } = undo(draft, { files: installed });
  // A record can lack the mod that is there: an older huebox rebuilds the record without it.
  const found = record.mod || !app.foundMod ? [] : app.foundMod(context);
  const mod = record.mod ?? found.map((file) => ({ path: file, before: null, afterHash: hash(readText(file)) }));
  const { notes: modNotes } = undo(draft, { files: mod });
  // The app drops a theme only with the chat that has it.
  if (mod.some(({ path: file }) => readText(file) !== null && draft.read(file) === null)) {
    modNotes.push('Desktop app chats that are already open keep these colors. New ones have the app\'s own; if not, open Settings from the Code tab, search "code appearance" and select Remove colors.');
  }
  const themes = [...installed, { path: record.files?.[0]?.path, value: settings[0]?.value }];
  const gone = themes.filter((theme) => theme.value !== undefined && draft.read(theme.path) === null).map(({ value }) => value);
  // `originals` win: an applied theme can have found an installed one in use.
  const originals = new Map([...settings, ...(record.originals ?? [])].map((setting) => [setting.path, setting]));
  for (const original of originals.values()) {
    if (restoreOriginal(draft, original, gone)) applied.settingNotes.delete(original.path);
  }
  // An edited file can be both applied and installed.
  const notes = [
    ...new Set([
      ...applied.notes,
      ...applied.settingNotes.values(),
      ...installedNotes,
      ...modNotes,
      ...(app.leftovers?.(context, gone) ?? []),
    ]),
  ];
  const changes = dryRun ? describeChanges(draft.changes()) : commit(context, app, draft, undefined);
  if (!dryRun && mod.length) removeModFolders(mod);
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

/** A dry run only looks, so it neither waits for another huebox nor repairs anything. */
function changing(context, dryRun, action) {
  if (!dryRun) return withLock(context, action);
  readState(context);
  return action();
}

/**
 * Themes the named apps, or every supported app found on this computer. A result with `needsChoice`
 * means the theme is in place, but the user has to choose it in the app; its notes say how.
 */
export function applyTheme(context, { palette, apps, dryRun = false }) {
  // The apps get the resolved palette, where a left-out display name is filled in.
  const theme = { palette: resolvePalette(palette), files: generateThemeFiles(palette) };
  const isFound = (app) => app.isFound(context);
  const targets = apps ? findApps(apps, isFound) : APPS.filter((app) => !app.isManual && isFound(app));
  return changing(context, dryRun, () => forEachApp(targets, (app) => applyToApp(context, app, theme, { dryRun })));
}

/**
 * Adds themes to the named apps, or to every app found that can hold several, for the user to switch
 * between in the app. The theme in use stays. With `skipRefused`, a theme an app cannot take is noted
 * instead of stopping the others.
 */
export function installThemes(context, { palettes, apps, dryRun = false, skipRefused = false }) {
  const themes = palettes.map((palette) => ({ palette: resolvePalette(palette), files: generateThemeFiles(palette) }));
  const isFound = (app) => app.isFound(context);
  const targets = apps ? findApps(apps, isFound) : APPS.filter((app) => !app.holdsOne && isFound(app));
  return changing(context, dryRun, () =>
    forEachApp(targets, (app) => installInApp(context, app, themes, { dryRun, skipRefused })),
  );
}

/** Undoes applyTheme and installThemes for the named apps, or for every app huebox has themed. */
export function revertTheme(context, { apps, dryRun = false } = {}) {
  return changing(context, dryRun, () => {
    const records = readState(context).apps;
    const targets = findApps(apps ?? Object.keys(records), ({ id }) => Boolean(records[id]));
    return forEachApp(targets, (app) => revertApp(context, app, { dryRun }));
  });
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
    const settings = record?.settings?.length ? record.settings : (record?.originals ?? []);
    if (settings.length === 0) return status;
    const themes = [...Object.entries(installed), ...(record.settings ?? []).map((theme) => [record.theme, theme])];
    status.active = false;
    // With several settings, one that was changed is the one worth telling about.
    for (const { path: file, format, keys } of settings) {
      try {
        const text = readText(file);
        // One of several installs that was removed.
        if (text === null && settings.length > 1) continue;
        status.current = EDITORS[format].get(text ?? '', keys);
      } catch (error) {
        return { ...status, active: false, error: `Could not read ${file}: ${error.message}.` };
      }
      const inUse = themes.find(([, theme]) => theme.value !== undefined && theme.value === status.current);
      status.active = inUse !== undefined;
      if (!inUse) return status;
      [status.theme] = inUse;
    }
    return status;
  });
}

/** The huebox theme that most apps are using. */
export function findCurrent(statuses) {
  const counts = new Map();
  for (const { theme, active } of statuses) {
    if (theme && active !== false) counts.set(theme, (counts.get(theme) ?? 0) + 1);
  }
  return [...counts].sort(([, a], [, b]) => b - a)[0]?.[0];
}
