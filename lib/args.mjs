/** Reading the command line, and guessing what a misspelled word was meant to be. */

// The options each command takes. --help and --version work everywhere.
export const COMMANDS = {
  apply: ['--theme', '--palette', '--dry-run'],
  install: ['--theme', '--all', '--dry-run'],
  revert: ['--dry-run'],
  status: ['--dry-run'],
  new: ['--theme', '--palette'],
  list: ['--dry-run'],
  preview: ['--theme', '--palette', '--no-open'],
};

export const FLAGS = {
  '--help': 'help',
  '-h': 'help',
  '--version': 'version',
  '-v': 'version',
  '--dry-run': 'dryRun',
  '--all': 'all',
  '--no-open': 'noOpen',
};
export const VALUES = {
  '--theme': '--theme needs a name. See them with huebox list.',
  '--palette': '--palette needs a file.',
};
const EVERYWHERE = ['help', 'version'];

/** How many letters have to be added, dropped, changed or swapped with the next to get from one word to the other. */
function distance(a, b) {
  const rows = [[...Array(b.length + 1).keys()]];
  for (let i = 1; i <= a.length; i += 1) {
    rows.push([i]);
    for (let j = 1; j <= b.length; j += 1) {
      const isSame = a[i - 1] === b[j - 1];
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (isSame ? 0 : 1));
      const isSwap = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      if (isSwap) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
}

/** The word that was most likely meant, or undefined when none is close. */
export function closest(word, candidates) {
  const limit = word.length > 4 ? 2 : 1;
  return candidates
    .map((candidate) => ({ candidate, steps: distance(word.toLowerCase(), candidate.toLowerCase()) }))
    .filter(({ steps }) => steps <= limit)
    .sort((a, b) => a.steps - b.steps)[0]?.candidate;
}

/** A sentence for the end of an error: the likely word, or else where to look. */
export function suggest(word, candidates, otherwise = 'Run huebox --help to see them all.') {
  const match = closest(word, candidates);
  return match ? `Did you mean ${match}?` : otherwise;
}

export function parseArgs(argv) {
  const options = { args: [], given: [], themeNames: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue;
    if (!arg.startsWith('-')) {
      if (options.command) options.args.push(arg);
      else options.command = arg;
      continue;
    }
    const [, name, , inline] = /^([^=]*)(=([\s\S]*))?$/.exec(arg);
    if (Object.hasOwn(VALUES, name)) {
      const value = inline ?? argv[(i += 1)];
      if (!value) throw new Error(VALUES[name]);
      if (name === '--theme') options.themeNames.push(value);
      else options.palettePath = value;
    } else if (Object.hasOwn(FLAGS, name)) {
      if (inline !== undefined) throw new Error(`${name} does not take a value.`);
      options[FLAGS[name]] = true;
      if (EVERYWHERE.includes(FLAGS[name])) continue;
    } else {
      throw new Error(`Unknown option: ${arg}. ${suggest(name, [...Object.keys(VALUES), ...Object.keys(FLAGS)])}`);
    }
    options.given.push(name);
  }
  return options;
}
