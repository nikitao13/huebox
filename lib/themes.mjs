// Applies, installs, reverts and reports themes across the apps, keeping what it takes to undo each change.
import fs from 'node:fs';
import path from 'node:path';

import { generateThemeFiles } from '../scripts/build-theme.mjs';
import { APPS, findApps } from './apps.mjs';
import { getExtension, removeExtension, setExtension } from './extension-list.mjs';
import { holdsOnly, isLink, readText, replaceFiles } from './files.mjs';
import {
  getGhostty, getGhosttyPair, removeGhostty, setGhostty, setGhosttyDark, themeNames,
} from './ghostty-edit.mjs';
import { getJson, getJsonPair, removeJson, setJson, setJsonDark } from './json-edit.mjs';
import { resolvePalette } from './palette.mjs';
import { getPiPair, piThemeNames, setPiDark } from './pi-edit.mjs';
import { getBlock, removeBlock, setBlock } from './profile-edit.mjs';
import { commitChanges, findEdits, hash, readState, saveRecord, undoEdits, withLock } from './state.mjs';
import { getToml, removeToml, setToml } from './toml-edit.mjs';

// The one theme file that apps with `isLive` watch. `apply` rewrites it, so open windows follow. It is
// rewritten in place: deleting the theme file in use resets Claude Code to its default colors.
const LIVE_NAME = 'huebox';

// `names` lists the themes in a value, for a format that writes a light and dark pair as text.
// `pair` gives the `{ light, dark }` halves of a value that has both, and `setDark` changes just the dark one.
// With `anyNameGone`, a pair goes back to the original when one name is gone, not only when all are.
const EDITORS = {
  json: {
    get: getJson, set: setJson, remove: removeJson,
    names: jsonNames, pair: getJsonPair, setDark: setJsonDark, anyNameGone: true,
  },
  toml: { get: getToml, set: setToml, remove: removeToml },
  extensions: { get: getExtension, set: setExtension, remove: removeExtension },
  profile: { get: getBlock, set: setBlock, remove: removeBlock },
  ghostty: {
    get: getGhostty, set: setGhostty, remove: removeGhostty,
    names: themeNames, pair: getGhosttyPair, setDark: setGhosttyDark,
  },
  pi: {
    get: getJson, set: setJson, remove: removeJson,
    names: piThemeNames, pair: getPiPair, setDark: setPiDark, anyNameGone: true,
  },
};

function jsonNames(value) {
  return value !== null && typeof value === 'object' ? Object.values(value) : [value];
}

const pairIn = (editor, value) => (value === undefined || value === null ? undefined : editor.pair?.(value));

/** Sets a theme, only for dark mode where the user has one for each: huebox themes are dark. */
function putIn(editor, text, keys, value) {
  const isPair = pairIn(editor, editor.get(text, keys)) !== undefined;
  return isPair ? editor.setDark(text, keys, value) : editor.set(text, keys, value);
}

/**
 * Puts back what a setting was before `value`, or gives undefined when it has something else by now. In a
 * pair only the dark half goes back, so a light theme that was picked since stays.
 */
function takeOut(editor, text, { keys, value, previous, dropEmptyParent }) {
  const current = editor.get(text, keys);
  const [now, before] = [pairIn(editor, current), pairIn(editor, previous)];
  if (now && before && now.dark === (pairIn(editor, value)?.dark ?? value)) return editor.setDark(text, keys, before.dark);
  if (JSON.stringify(current) !== JSON.stringify(value)) return undefined;
  return previous === null ? editor.remove(text, keys, { dropEmptyParent }) : editor.set(text, keys, previous);
}

/** The settings that choose the theme, leaving out those that only make the app load it. */
const choosing = (settings = []) => settings.filter((setting) => !setting.registers);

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
  #originals = new Map();

  #original(file) {
    if (!this.#originals.has(file)) this.#originals.set(file, readText(file));
    return this.#originals.get(file);
  }

  read(file) {
    return this.#files.has(file) ? this.#files.get(file) : this.#original(file);
  }

  // Files are swapped in the order last written, so a setting follows the theme file it names.
  write(file, content) {
    this.#original(file);
    this.#files.delete(file);
    this.#files.set(file, content);
  }

  changes() {
    return [...this.#files].filter(([file, content]) => content !== this.#originals.get(file));
  }

  expected(changes = this.changes()) {
    return new Map(changes.map(([file]) => [file, this.#originals.get(file)]));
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
  // Several lines are a block in a profile, which only an edit by hand makes differ from a theme's.
  if (typeof value === 'string') return value.includes('\n') ? 'colors edited by hand' : value;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return JSON.stringify(value);
  return Object.entries(value)
    .map(([key, part]) => `${key}: ${describeValue(part)}`)
    .join(', ');
}

/** Puts files back as they were before huebox. `settingNotes` has a note by file for each setting the user changed. */
function undo(draft, { files = [], settings = [] }) {
  const notes = [];
  const settingNotes = new Map();
  for (const { path: file, before, afterHash, folder } of files) {
    const current = draft.read(file);
    // In a folder of huebox's own there is nothing to keep, even where an app rewrote a file there.
    if (folder) {
      // Deleting through a link would take someone's own files.
      if (isLink(folder)) notes.push(`Left ${folder} as it is, because it is a link.`);
      else if (current !== null) draft.write(file, null);
      continue;
    }
    if (current === null || current === before) continue;
    if (hash(current) === afterHash) draft.write(file, before);
    else notes.push(`Kept ${file}, because it was edited after huebox added it.`);
  }
  for (const setting of settings) {
    const { path: file, format, keys, created, edits, afterHash } = setting;
    const current = draft.read(file);
    if (current === null) continue;
    if ((created || edits) && hash(current) === afterHash) {
      draft.write(file, created ? null : undoEdits(current, edits));
      continue;
    }
    const editor = EDITORS[format];
    editConfig(file, () => {
      const restored = takeOut(editor, current, setting);
      if (restored !== undefined) {
        draft.write(file, restored);
        return;
      }
      // The user removed what made the app load the theme: there is no choice of theirs to speak of.
      if (setting.registers) return;
      const active = editor.get(current, keys);
      settingNotes.set(
        file,
        `Kept the theme set in ${file}${active ? ` (${describeValue(active)})` : ''}, because it was changed since.`,
      );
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
 * another copy of the app, for settings that were copied from there. What `isOwn` says only huebox sets
 * is not the user's either, even with no record of it, as after Settings Sync; it is removed on revert.
 */
function seePast(ours, { path: file, format, registers, isOwn }, found, record) {
  // A registration and a choice of theme are different things, so neither borrows from the other.
  const isAlike = (setting) => Boolean(setting.registers) === Boolean(registers);
  const names = found.previous === null ? undefined : EDITORS[format].names?.(found.previous);
  const isKnown = usesOneOf(ours.filter(isAlike).map(({ value }) => value), names ?? found.previous);
  if (!isKnown && !(found.previous !== null && isOwn?.(found.previous))) return found;
  const known = [...(record.originals ?? []), ...(record.settings ?? [])].filter(isAlike);
  const { previous = null, dropEmptyParent = false } = known.find((setting) => setting.path === file) ?? known[0] ?? {};
  return { previous, dropEmptyParent };
}

/** The user's setting from before huebox, seeing past any huebox theme they have picked since. */
function findOriginal(draft, { path: file, format, keys, value }, record) {
  const found = editConfig(file, () => readSetting(EDITORS[format], draft.read(file), keys, value));
  const ours = [...(record.settings ?? []), ...Object.values(installedIn(record))];
  return { path: file, format, keys, ...seePast(ours, { path: file, format }, found, record) };
}

/** Sets the original theme again if the app was left on one that is now gone. */
function restoreOriginal(draft, original, goneValues) {
  const { path: file, format, keys, previous, dropEmptyParent } = original;
  const text = draft.read(file);
  if (text === null) return false;
  const editor = EDITORS[format];
  return editConfig(file, () => {
    const value = editor.get(text, keys);
    const pair = pairIn(editor, value);
    // With only the dark theme gone, the light one is still the user's.
    if (pair && goneValues.includes(pair.dark) && !goneValues.includes(pair.light)) {
      const restored = takeOut(editor, text, { ...original, value: pair.dark });
      if (restored !== undefined) {
        draft.write(file, restored);
        return true;
      }
    }
    // A pair written as text is kept when any of it is the user's own, unless the format says otherwise.
    const names = value === undefined ? undefined : editor.names?.(value);
    const isGone = names
      ? (editor.anyNameGone ? names.some((name) => goneValues.includes(name)) : names.every((name) => goneValues.includes(name)))
      : usesOneOf(goneValues, value);
    if (!isGone) return false;
    const isUnset = previous === null;
    draft.write(file, isUnset ? editor.remove(text, keys, { dropEmptyParent }) : editor.set(text, keys, previous));
    return true;
  });
}

/** Refuses a theme that the app would show under the same name as another. */
function refuseTwin(record, name, value) {
  const others = Object.entries(installedIn(record));
  for (const setting of choosing(record?.settings)) others.push([record.theme, setting]);
  const twin = others.find(([other, theme]) => other !== name && theme.value?.toLowerCase() === value?.toLowerCase());
  if (value !== undefined && twin) {
    throw new Error(`"${value}" is already the display name of ${twin[0]}. Give ${name} another displayName.`);
  }
}

function draftTheme(draft, { files, settings = [] }, record = {}) {
  return {
    files: files.map(({ path: file, content, folder }) => {
      // What is found in a folder of huebox's own is never something to put back.
      const before = folder ? null : draft.read(file);
      const entry = { path: file, before, afterHash: hash(content), ...(folder && { folder }) };
      draft.write(file, content);
      return entry;
    }),
    settings: settings.map(({ path: config, format, keys, value, initial, registers, isOwn }) => {
      const editor = EDITORS[format];
      const before = draft.read(config);
      const found = editConfig(config, () => readSetting(editor, before, keys, value));
      // With no config and nothing to start it with, it is left to the app. It is recorded all the same,
      // so revert can take the value out of a file the app has written since.
      const after = before === null ? initial : editConfig(config, () => putIn(editor, before, keys, value));
      if (after !== null) draft.write(config, after);
      // The theme it replaces is on its way out, so nothing may go back to it.
      const original = seePast(record.settings ?? [], { path: config, format, registers, isOwn }, found, record);
      const isExact = original === found;
      let origin = {};
      if (after !== null && before === null) origin = { created: true };
      else if (after !== null && isExact) origin = { edits: findEdits(before, after) };
      const afterHash = after === null ? null : hash(after);
      return { path: config, format, keys, value, ...(registers && { registers }), ...original, ...origin, afterHash };
    }),
  };
}

/**
 * Takes huebox's entry off an app's list of what to delete. Nothing is recorded, as there is nothing to
 * bring back. A list that cannot be read or parsed is left as it is, since the app ignores it too.
 */
function draftUnlisted(draft, unlist = []) {
  for (const { path: file, keys } of unlist) {
    try {
      const text = draft.read(file);
      if (text !== null) draft.write(file, removeJson(text, keys));
    } catch {
      // Not ours to mend.
    }
  }
}

/**
 * Sorts out what is recorded of an app before a theme is applied to it again. `left` are the settings that
 * stay as they are and stay recorded, because part of the app is skipped this time. `undone` is what to
 * undo first. A setting that is set again but no longer goes back exactly is in neither: it is replaced where
 * it is, as moving it to the end would put the user's lines around it into the record of the change.
 */
function sortPrevious(draft, { settings: planned = [], keepsRest }, { files, settings = [] }) {
  const left = keepsRest ? settings.filter((old) => !planned.some(({ path: file }) => file === old.path)) : [];
  const isSetAgain = (old) =>
    planned.some((next) => next.path === old.path && next.format === old.format && `${next.keys}` === `${old.keys}`);
  const staysPut = (old) => {
    if (!isSetAgain(old)) return false;
    const text = draft.read(old.path);
    return text !== null && !((old.created || old.edits) && hash(text) === old.afterHash);
  };
  return { left, undone: { files, settings: settings.filter((old) => !left.includes(old) && !staysPut(old)) } };
}

/** A note for the light themes that stay, as in light mode nothing will look different. */
function describeLight(draft, settings) {
  const kept = settings.flatMap(({ path: file, format, keys, value }) => {
    const editor = EDITORS[format];
    // A setting that is left as it is may be one that cannot be read.
    if (!editor.pair) return [];
    const pair = pairIn(editor, editor.get(draft.read(file) ?? '', keys));
    return pair?.dark === value && pair.light !== value ? [pair.light] : [];
  });
  return kept.length ? [`Light mode keeps ${[...new Set(kept)].join(' and ')}.`] : [];
}

/** A note for each profile whose block was changed by hand and is about to be replaced. */
function describeReplaced(draft, { settings = [] }, previous) {
  return settings.flatMap(({ path: file, format, keys, value }) => {
    const known = previous?.settings?.find((old) => old.path === file);
    if (format !== 'profile' || !known) return [];
    const current = editConfig(file, () => EDITORS[format].get(draft.read(file) ?? '', keys));
    if (current === undefined || current === known.value || current === value) return [];
    return [`Replaced the huebox block in ${file}, which was edited by hand.`];
  });
}

/**
 * Puts the theme settings back in files that an app saved after huebox had swapped them, and keeps the
 * rest of what the app saved. Otherwise the next try would take huebox's theme for the user's own.
 */
function putBack(kept, records) {
  const settings = records.flatMap((record) => [...(record?.settings ?? []), ...(record?.originals ?? [])]);
  for (const { path: file, original, written } of kept) {
    try {
      const saved = readText(file);
      if (saved === null || written === null) continue;
      let text = saved;
      for (const { format, keys } of settings.filter((setting) => setting.path === file)) {
        const editor = EDITORS[format];
        const value = editor.get(written, keys);
        if (value === undefined) continue;
        // Undefined when the app saved another theme, which is the user's choice.
        text = takeOut(editor, text, { keys, value, ...readSetting(editor, original, keys, value) }) ?? text;
      }
      if (text !== saved) replaceFiles([[file, text]], { expected: new Map([[file, saved]]) });
    } catch {
      // Saved yet again, or half written. What went wrong first is what to tell about.
    }
  }
}

function commit(context, app, draft, record) {
  const changes = draft.changes();
  const described = describeChanges(changes);
  const previous = readState(context).apps[app.id];
  try {
    commitChanges(context, app.id, changes, record, { expected: draft.expected(changes) });
  } catch (error) {
    putBack(error.kept ?? [], [previous, record]);
    throw error;
  }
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
    commitChanges(context, app.id, changes, { ...record, mod }, { expected: draft.expected(changes) });
    const isNew = described.some((change) => change.action === 'create' && change.path === files.at(-1).path);
    const notes = isNew
      ? ['Added a mod that colors the Code tab of the Claude desktop app:', `${dir}. Open a new session there to see it.`]
      : [];
    return { changes: described, notes };
  } catch (error) {
    if (error?.code === 'CONCURRENT_CHANGE') throw error;
    return left(error.message);
  }
}

/** Removes the folders of huebox's own that held these files, where that left them empty. */
function removeEmptyFolders(files) {
  for (const { path: file, folder } of files) {
    if (!folder || isLink(folder)) continue;
    let dir = path.dirname(file);
    while (dir === folder || dir.startsWith(`${folder}${path.sep}`)) {
      try {
        fs.rmdirSync(dir);
      } catch {
        // It still holds something, or is already gone.
      }
      dir = path.dirname(dir);
    }
  }
}

// The mod's files are each one folder deep in its own.
const inModFolder = (files) => files.map((file) => ({ ...file, folder: path.dirname(path.dirname(files[0].path)) }));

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
  if (plan.skipped) return { state: 'skipped', changes: [], notes: plan.skipped };
  const [setting] = choosing(plan.settings);
  refuseTwin(underneath, name, setting?.value);
  const draft = new Draft();
  const { left, undone } = sortPrevious(draft, plan, previous ?? {});
  undo(draft, undone);
  draftUnlisted(draft, plan.unlist);
  const replaced = describeReplaced(draft, plan, previous);
  const drafted = draftTheme(draft, plan, previous);
  drafted.settings.push(...left);
  const record = { theme: name, ...drafted, ...underneath };
  const plannedChanges = draft.changes();
  const changes = dryRun ? describeChanges(plannedChanges) : commit(context, app, draft, record);
  if (!dryRun) nudge(app, changes, record.settings);
  // Whether windows that are open now will follow. Changing the setting itself needs a reload.
  const settingChanged = plannedChanges.some(([file]) => file === setting?.path);
  const isFollowed = app.isLive
    ? !settingChanged &&
      previous?.settings?.some(({ path: file, value }) => file === setting?.path && value === setting?.value)
    : Boolean(underneath.installed?.[name]);
  const notes = [
    ...(isFollowed && plan.liveNotes ? plan.liveNotes : plan.notes),
    ...describeLight(draft, choosing(record.settings)),
    ...replaced,
  ];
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
    const value = choosing(plan.settings)[0]?.value;
    refuseTwin(record, name, value);
    if (plan.settings) record.originals = plan.settings.map((setting) => findOriginal(draft, setting, record));
    draftInstalled(draft, record, name, plan.files[0], value);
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
  const themes = [...installed, { path: record.files?.[0]?.path, value: choosing(settings)[0]?.value }];
  const gone = themes
    .filter(({ path: file, value }) => file !== undefined && value !== undefined && draft.read(file) === null)
    .map(({ value }) => value);
  // `originals` win: an applied theme can have found an installed one in use.
  const originals = new Map(
    choosing([...settings, ...(record.originals ?? [])]).map((setting) => [setting.path, setting]),
  );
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
      ...(app.leftovers?.(context, gone, (file) => draft.read(file)) ?? []),
      ...(app.revertNotes ?? []),
    ]),
  ];
  const changes = dryRun ? describeChanges(draft.changes()) : commit(context, app, draft, undefined);
  if (!dryRun) removeEmptyFolders([...(record.files ?? []), ...(mod.length ? inModFolder(mod) : [])]);
  return { changes, notes };
}

// One app failing should not stop the others. A file saved by the app just before huebox swaps its
// own text starts that app over, with what the app saved.
const RETRIES = 5;
function forEachApp(apps, action) {
  return apps.map((app) => {
    const base = { id: app.id, label: app.label, changes: [], notes: [] };
    for (let attempt = 1; ; attempt += 1) {
      try {
        return { ...base, state: 'done', ...action(app) };
      } catch (error) {
        if (error?.code === 'CONCURRENT_CHANGE' && attempt < RETRIES) continue;
        return { ...base, state: 'failed', error: error.message };
      }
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

/** The theme files behind the theme in use, each with the hash of what huebox last wrote there. */
function filesInUse(record, { entry, isInstalled }) {
  const applied = record.files ?? [];
  if (!isInstalled) return applied;
  // Applied again after it was installed, the file is as the last apply left it.
  return [applied.find((file) => file.path === entry.path) ?? entry].filter((file) => file.path);
}

/** A theme file that is not as huebox wrote it, as `{ problem, file }`. A missing one is told about first. */
function findProblem(context, app, files) {
  let edited;
  for (const { path: file, afterHash } of files) {
    // A copy of the app that was removed took its theme with it.
    if (app.isGone?.(context, file)) continue;
    let text;
    try {
      text = readText(file);
    } catch {
      // It cannot be read as text, so it is not what huebox wrote.
    }
    if (text === null) return { problem: 'missing', file };
    if (text === undefined || hash(text) !== afterHash) edited ??= { problem: 'edited', file };
  }
  return edited;
}

/**
 * Lists every app with the huebox theme it uses, or else the one huebox applied and what the app is
 * set to now. `installed` names the themes to switch between, when there are any. `problem` says that
 * a `file` of the theme in use is 'missing' or 'edited'; the theme is still the app's choice, so it
 * stays `active`.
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
    const settings = choosing(record?.settings?.length ? record.settings : record?.originals);
    if (settings.length === 0) return status;
    const themes = [
      ...Object.entries(installed).map(([name, entry]) => ({ name, entry, isInstalled: true })),
      ...choosing(record.settings).map((entry) => ({ name: record.theme, entry, isInstalled: false })),
    ];
    status.active = false;
    let inUse;
    // With several settings, one that was changed is the one worth telling about.
    for (const { path: file, format, keys } of settings) {
      const editor = EDITORS[format];
      let found;
      try {
        const text = readText(file);
        // One of several installs that was removed.
        if (text === null && settings.length > 1) continue;
        status.current = editor.get(text ?? '', keys);
        const names = status.current === undefined ? [] : (editor.names?.(status.current) ?? [status.current]);
        found = themes.find(({ entry }) => entry.value !== undefined && names.includes(entry.value));
      } catch (error) {
        return { ...status, active: false, error: `Could not read ${file}: ${error.message}.` };
      }
      status.active = found !== undefined;
      if (!found) return status;
      status.theme = found.name;
      inUse = found;
    }
    if (inUse) Object.assign(status, findProblem(context, app, filesInUse(record, inUse)));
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
