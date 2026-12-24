// Files and programs: huebox's own folder, looking on the PATH, and reading and replacing text files safely.
import fs from 'node:fs';
import path from 'node:path';

/** The folder for huebox's own files: its record of what it changed, and the user's themes. */
export function hueboxDir({ home, env }) {
  if (!env.HUEBOX_HOME) return path.join(home, '.huebox');
  // Relative to wherever it is run, it would be another folder each time, and revert would find nothing.
  if (!path.isAbsolute(env.HUEBOX_HOME)) throw new Error(`HUEBOX_HOME has to be a full path, not "${env.HUEBOX_HOME}".`);
  return env.HUEBOX_HOME;
}

export const jsonConfig = (value) => `${JSON.stringify(value, null, 2)}\n`;

function isProgram(file, platform) {
  try {
    // A link to a Store app, such as PowerShell 7 can be, cannot be followed, but is there to be run.
    const look = platform === 'win32' ? fs.lstatSync : fs.statSync;
    const found = look(file, { throwIfNoEntry: false });
    return found !== undefined && !found.isDirectory();
  } catch {
    return false;
  }
}

/** The full path of a program on the PATH, or undefined. */
export function findOnPath({ env, platform }, command) {
  const isWindows = platform === 'win32';
  // Windows usually spells it Path, and takes any case.
  const variable = isWindows ? Object.keys(env).find((name) => name.toUpperCase() === 'PATH') : 'PATH';
  const extensions = isWindows ? ['.exe', '.cmd', '.bat', ''] : [''];
  return (
    (env[variable] ?? '')
      .split(path.delimiter)
      // A relative folder starts from wherever huebox is run, so a program there could be run by mistake.
      .filter((dir) => path.isAbsolute(dir))
      .flatMap((dir) => extensions.map((extension) => path.join(dir, command + extension)))
      .find((file) => isProgram(file, platform))
  );
}

/** Whether a link or a Windows junction is there. */
export const isLink = (file) => Boolean(fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink());

/**
 * Whether nothing is there, or a real folder holding only folders and the named files. The file a Mac
 * leaves behind in a folder it has shown does not count.
 */
export function holdsOnly(folder, files = []) {
  const found = fs.lstatSync(folder, { throwIfNoEntry: false });
  if (!found) return true;
  if (!found.isDirectory()) return false;
  return fs.readdirSync(folder, { withFileTypes: true }).every((entry) => {
    const inside = path.join(folder, entry.name);
    if (entry.isDirectory()) return holdsOnly(inside, files);
    return entry.name === '.DS_Store' || (entry.isFile() && files.includes(inside));
  });
}

/** Reads a text file, or returns null when it does not exist. */
export function readText(filePath) {
  let bytes;
  try {
    bytes = fs.readFileSync(filePath);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const text = bytes.toString('utf8');
  // Writing back a file in another encoding would damage it.
  if (!Buffer.from(text, 'utf8').equals(bytes)) throw new Error(`${filePath} is not a UTF-8 text file`);
  return text;
}

/** Where a link leads, so a config kept in a dotfiles folder stays linked, even one that is not there yet. */
function followLinks(filePath) {
  let target = filePath;
  for (let hops = 0; hops < 40; hops += 1) {
    try {
      return fs.realpathSync(target);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (!fs.lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) return target;
    target = path.resolve(path.dirname(target), fs.readlinkSync(target));
  }
  throw new Error(`${filePath} is a link that leads back to itself`);
}

const tempPath = (target, pid) => `${target}.${pid}.tmp`;

/** Removes what a `replaceFiles` that was stopped in another process may have left next to these files. */
export function removeTemps(filePaths, pid) {
  for (const filePath of filePaths) fs.rmSync(tempPath(followLinks(filePath), pid), { force: true });
}

/** Whether the new content for a file is still next to it, so has not been swapped in. */
export const hasTemp = (filePath, pid) => fs.existsSync(tempPath(followLinks(filePath), pid));

export function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Virus scanners and editors can hold a file on Windows for a moment, so a refused swap is tried again. */
function swap(from, to, filePath) {
  for (let tries = 1; ; tries += 1) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      if (tries === 5) {
        throw new Error(`Could not change ${filePath}. It may be read-only or open in another program.`, { cause: error });
      }
      sleep(20 * tries);
    }
  }
}

// A file that changed after huebox read it and before it was swapped in. The app is started over.
const changedError = (filePath) =>
  Object.assign(new Error(`${filePath} changed while huebox was changing it.`), { code: 'CONCURRENT_CHANGE' });

/** Writes a file and flushes it to disk, with the permissions the target had. */
function writeFlushed(file, text, { mode, hadTarget }) {
  const fd = fs.openSync(file, 'w', mode);
  try {
    fs.writeFileSync(fd, text);
    // The system's umask can take bits off the mode of a new file, so put back what the old one had.
    if (hadTarget) fs.fchmodSync(fd, mode);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

/** Whether a swapped file still is what huebox put there. */
function isAsWritten({ target, content }) {
  try {
    return readText(target) === content;
  } catch {
    return false;
  }
}

/** Whether the target is still what the caller read, when the caller said what that was. */
function checkSame(step, expected) {
  if (!expected?.has(step.filePath)) return;
  if (readText(step.target) !== expected.get(step.filePath)) throw changedError(step.filePath);
}

/**
 * Applies `[path, text]` pairs together, where null text deletes the file. New content is written
 * next to its target first; if anything then fails, files already swapped are put back, except those
 * another program has saved since: the error lists them in `kept`, as { path, original, written }. `onReady`
 * runs in between: from then on, a file whose temporary one is gone has been swapped. `expected`
 * maps a path to the text it had when the caller read it, and a change there starts the app over.
 * `known` maps a path to text it already has, so huebox's own record need not be read back.
 */
export function replaceFiles(changes, { newFileMode = 0o644, onReady, expected, known } = {}) {
  const steps = [];
  const finished = [];
  try {
    for (const [filePath, content] of changes) {
      const target = followLinks(filePath);
      const found = fs.statSync(target, { throwIfNoEntry: false });
      const mode = found ? found.mode & 0o7777 : newFileMode;
      const original = known?.has(filePath) ? known.get(filePath) : readText(target);
      const step = { filePath, target, content, original, mode, hadTarget: Boolean(found), temp: tempPath(target, process.pid) };
      steps.push(step);
      if (content === null) continue;
      fs.mkdirSync(path.dirname(target), { recursive: true });
      writeFlushed(step.temp, content, step);
    }
    for (const step of steps) checkSame(step, expected);
    onReady?.();
    for (const step of steps) {
      // Checked again as late as possible, so an app saving just before the swap is not overwritten.
      checkSame(step, expected);
      if (step.content === null) fs.rmSync(step.target, { force: true });
      else swap(step.temp, step.target, step.filePath);
      finished.push(step);
    }
  } catch (error) {
    error.kept = [];
    for (const step of finished.reverse()) {
      if (!isAsWritten(step)) error.kept.push({ path: step.filePath, original: step.original, written: step.content });
      else if (step.original === null) fs.rmSync(step.target, { force: true });
      else writeFlushed(step.target, step.original, step);
    }
    throw error;
  } finally {
    for (const { temp } of steps) fs.rmSync(temp, { force: true });
  }
}
