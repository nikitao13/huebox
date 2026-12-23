/*
 * What applying or reverting a theme did, in words, app by app. The commands print these, and the
 * theme studio shows them.
 */
import { printable } from './style.mjs';

export const applyWording = (name) => ({
  done: `now using ${name}`,
  needsChoice: `added ${name}, one step left`,
  unchanged: `already has ${name}`,
});
export const REVERT_WORDING = { done: 'reverted', needsChoice: 'one step left', unchanged: 'nothing to revert' };

export const NO_APPS_FOUND = 'No supported apps were found.';
export const NOTHING_TO_REVERT = 'Nothing to revert.';

/** One `{ label, headline, isFailed, lines }` for each result of applyTheme, installThemes or revertTheme. */
export function describeResults(results, { done, needsChoice, unchanged, dryRun }) {
  return results.map(({ label, state, changes, notes, error, ...result }) => {
    const entry = (headline, lines, isFailed = false) => ({ label, headline, isFailed, lines });
    if (state === 'failed') return entry('failed', [printable(error)], true);
    if (state === 'skipped') return entry('left as it is', notes.map(printable));

    const isUnchanged = state === 'nothing' || (changes.length === 0 && notes.length === 0);
    const finished = result.needsChoice ? needsChoice : typeof done === 'function' ? done(result) : done;
    const headline = isUnchanged ? unchanged : dryRun ? 'would change' : finished;
    const planned = dryRun ? changes.map(({ action, path }) => `${action} ${path}`) : [];
    return entry(headline, [...planned, ...notes.map(printable)]);
  });
}
