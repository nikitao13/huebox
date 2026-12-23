import fs from 'node:fs';
import path from 'node:path';

/** The folder for huebox's own files: its record of what it changed, and the user's themes. */
export const hueboxDir = ({ home, env }) => env.HUEBOX_HOME || path.join(home, '.huebox');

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

function resolveTarget(filePath) {
  try {
    // Write through links, so a config kept in a dotfiles folder stays linked.
    const target = fs.realpathSync(filePath);
    return { target, mode: fs.statSync(target).mode };
  } catch (error) {
    if (error.code === 'ENOENT') return { target: filePath, mode: undefined };
    throw error;
  }
}

/**
 * Applies `[path, text]` pairs together, where null text deletes the file. New content is written
 * next to its target first; if anything then fails, files already swapped are put back.
 */
export function replaceFiles(changes, { newFileMode = 0o644 } = {}) {
  const steps = [];
  const finished = [];
  try {
    for (const [filePath, content] of changes) {
      const { target, mode } = resolveTarget(filePath);
      const step = { target, content, original: readText(target), temp: `${target}.${process.pid}.tmp` };
      steps.push(step);
      if (content === null) continue;
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(step.temp, content, { mode: mode ?? newFileMode });
    }
    for (const step of steps) {
      if (step.content === null) fs.rmSync(step.target, { force: true });
      else fs.renameSync(step.temp, step.target);
      finished.push(step);
    }
  } catch (error) {
    for (const { target, original } of finished.reverse()) {
      if (original === null) fs.rmSync(target, { force: true });
      else fs.writeFileSync(target, original);
    }
    throw error;
  } finally {
    for (const { temp } of steps) fs.rmSync(temp, { force: true });
  }
}
