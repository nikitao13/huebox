/*
 * Turns a palette file (nine colors, plus optional overrides) into every color the themes use.
 * A color the user typed is used exactly as typed. A color worked out here is adjusted until it
 * is readable against the backgrounds it appears on, overridden ones included.
 */
import { contrast, fromOklch, luminance, mix, toOklch } from './color.mjs';

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const ALPHA_COLOR_RE = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// C0, DEL and C1. A theme file can come from someone else, and its text is shown in terminals.
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/;

export const COLOR_NAMES = ['background', 'text', 'accent', 'red', 'yellow', 'green', 'blue', 'purple', 'cyan'];
const TOP_LEVEL_KEYS = ['name', 'displayName', 'description', 'source', 'colors', 'overrides', 'plugin'];
const PLUGIN_KEYS = ['version', 'tags', 'author', 'homepage', 'repository', 'license'];
const DEFAULT_DESCRIPTION = 'A dark theme made with huebox.';

// The roles that show one of the nine colors as it is. Everything else is worked out.
const TYPED_ROLES = {
  core: { canvas: 'background', text: 'text', accent: 'accent' },
  ui: { error: 'red', warning: 'yellow', success: 'green', info: 'blue' },
  syntax: {
    keyword: 'purple',
    function: 'blue',
    variable: 'text',
    string: 'green',
    number: 'cyan',
    type: 'yellow',
    operator: 'text',
    tag: 'red',
    attrName: 'yellow',
    regex: 'cyan',
  },
};

/*
 * Shades of a color, from light (100) to dark (900), as [lightness position, chroma ratio].
 * A positive position is that share of the way to white, a negative one that share of the way to
 * the background's lightness. null is the color itself.
 */
const DARK_SHADES = { 600: [-0.7, 0.5], 700: [-0.82, 0.4], 800: [-0.92, 0.2], 900: [-0.98, 0.09] };
const HUE_SHADES = {
  100: [0.66, 0.36],
  200: [0.33, 0.7],
  300: null,
  400: [-0.17, 1.2],
  500: [-0.35, 1.1],
  ...DARK_SHADES,
};
const ACCENT_SHADES = {
  100: [0.74, 0.26],
  200: [0.5, 0.5],
  300: [0.26, 0.74],
  400: null,
  500: [-0.2, 1],
  ...DARK_SHADES,
};

// The shades a palette lists under `shades`. The other steps are roles with names of their own.
const SHADE_STEPS = {
  accent: [100, 600, 700, 800, 900],
  red: [100, 200, 500, 600, 700, 800, 900],
  yellow: [100, 200, 400, 500, 600, 700, 800, 900],
  green: [100, 200, 400, 500, 600, 700, 800, 900],
  cyan: [100, 200, 300, 400, 500, 600, 700, 800, 900],
  blue: [100, 400, 500, 600, 700, 800, 900],
  purple: [100, 200, 300, 400, 500, 600, 700, 800, 900],
};
const SHADE_KEYS = [
  'gray500',
  ...Object.entries(SHADE_STEPS).flatMap(([hue, steps]) => steps.map((step) => `${hue}${step}`)),
];

export const OVERRIDE_KEYS = {
  core: [
    'surface', 'raised', 'card', 'hover', 'border', 'lineNumber', 'textSecondary', 'textMuted',
    'accentHover', 'accentSoft', 'accentTint',
  ],
  ui: ['link', 'success', 'warning', 'error', 'info', 'destructive', 'search', 'searchActive'],
  alpha: ['border', 'cardBorder', 'borderStrong', 'cardBorderStrong'],
  syntax: [
    'comment', 'keyword', 'function', 'variable', 'string', 'number', 'type', 'operator', 'punctuation', 'tag',
    'attrName', 'regex',
  ],
  diff: [
    'added', 'removed', 'addedBg', 'removedBg', 'context', 'contextBg', 'addedLineNumberBg', 'removedLineNumberBg',
  ],
  shades: SHADE_KEYS,
};

/** Whether a theme can have this name. */
export const isSlug = (value) => typeof value === 'string' && SLUG_RE.test(value);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';

function checkObject(value, path, validKeys, noun) {
  if (!isObject(value)) throw new Error(`${path} must be an object.`);
  const unknown = Object.keys(value).find((key) => !validKeys.includes(key));
  if (unknown !== undefined) {
    throw new Error(`${path}.${unknown} is not a ${noun} huebox knows. Choose from: ${validKeys.join(', ')}`);
  }
}

function checkText(value, path) {
  if (!isText(value)) throw new Error(`${path} must be a non-empty string.`);
  if (CONTROL_RE.test(value)) throw new Error(`${path} must not contain control characters, such as line breaks.`);
}

function checkColor(value, path, { alpha = false } = {}) {
  if (typeof value !== 'string' || !(alpha ? ALPHA_COLOR_RE : COLOR_RE).test(value)) {
    throw new Error(`${path} must be a ${alpha ? '#RRGGBB or #RRGGBBAA' : '#RRGGBB'} color.`);
  }
}

function validateColors(colors) {
  if (!isObject(colors)) {
    throw new Error(`palette.colors must be an object with these #RRGGBB colors: ${COLOR_NAMES.join(', ')}.`);
  }
  checkObject(colors, 'palette.colors', COLOR_NAMES, 'color');
  for (const name of COLOR_NAMES) checkColor(colors[name], `palette.colors.${name}`);
  if (luminance(colors.background) >= luminance(colors.text)) {
    throw new Error(
      'huebox only makes dark themes for now, so palette.colors.background must be darker than palette.colors.text.',
    );
  }
}

function validateOverrides(overrides) {
  checkObject(overrides, 'palette.overrides', Object.keys(OVERRIDE_KEYS), 'section');
  for (const [section, values] of Object.entries(overrides)) {
    const path = `palette.overrides.${section}`;
    checkObject(values, path, OVERRIDE_KEYS[section], 'color');
    for (const [key, value] of Object.entries(values)) {
      checkColor(value, `${path}.${key}`, { alpha: section === 'alpha' });
    }
  }
}

function validatePlugin(plugin) {
  checkObject(plugin, 'palette.plugin', PLUGIN_KEYS, 'field');
  for (const key of ['version', 'homepage', 'repository', 'license']) {
    if (plugin[key] !== undefined) checkText(plugin[key], `palette.plugin.${key}`);
  }
  if (plugin.author !== undefined) {
    checkObject(plugin.author, 'palette.plugin.author', ['name', 'url'], 'field');
    checkText(plugin.author.name, 'palette.plugin.author.name');
    if (plugin.author.url !== undefined) checkText(plugin.author.url, 'palette.plugin.author.url');
  }
  if (plugin.tags !== undefined) {
    if (!Array.isArray(plugin.tags) || !plugin.tags.every(isText)) {
      throw new Error('palette.plugin.tags must be an array of non-empty strings.');
    }
    plugin.tags.forEach((tag) => checkText(tag, 'palette.plugin.tags'));
  }
}

function validate(input) {
  if (!isObject(input)) throw new Error('Palette must be a JSON object.');
  if (!isSlug(input.name)) {
    throw new Error('palette.name must be a lowercase slug (letters, numbers, and single hyphens), e.g. "clawd".');
  }
  // Checked before unknown keys, so a file in another format is told what a palette needs.
  validateColors(input.colors);
  checkObject(input, 'palette', TOP_LEVEL_KEYS, 'key');
  for (const key of ['displayName', 'description']) {
    if (input[key] !== undefined) checkText(input[key], `palette.${key}`);
  }
  if (input.overrides !== undefined) validateOverrides(input.overrides);
  if (input.plugin !== undefined) validatePlugin(input.plugin);
}

const titleCase = (slug) =>
  slug
    .split('-')
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ');

const isReadable = (color, rules) => rules.every(([background, target]) => contrast(color, background) >= target);
const rulesFor = (backgrounds, target) => backgrounds.map((background) => [background, target]);

/**
 * Moves `color` in small lightness steps, up (1) or down (-1), until it meets every rule.
 * `oklch` is passed when `color` cannot show the chroma it is meant to have, as near black.
 */
function adjustLightness(color, rules, direction, oklch = toOklch(color)) {
  const [lightness, chroma, hue] = oklch;
  let adjusted = color;
  const hasRoom = (value) => (direction > 0 ? value < 1 : value > 0);
  for (let next = lightness; !isReadable(adjusted, rules) && hasRoom(next); ) {
    next += direction * 0.005;
    adjusted = fromOklch(next, chroma, hue);
  }
  return adjusted;
}

/** Starts a share of the way from the background to the text, and moves toward the text until every rule holds. */
function blendUntil(background, text, start, rules) {
  // Counted in thousandths, so a start such as .015 is kept and the steps do not drift.
  let share = Math.round(start * 1000);
  while (share < 1000 && !isReadable(mix(background, text, share / 1000), rules)) share = Math.min(1000, share + 10);
  return mix(background, text, share / 1000);
}

/** A dark background in the color's hue, as light as it takes to stand out from the canvas this much. */
function tint(canvas, color, chromaRatio, target) {
  const [, chroma, hue] = toOklch(color);
  const start = [toOklch(canvas)[0], chroma * chromaRatio, hue];
  return adjustLightness(fromOklch(...start), [[canvas, target]], 1, start);
}

function shade(base, canvas, recipe) {
  if (recipe === null) return base;
  const [position, chromaRatio] = recipe;
  const [lightness, chroma, hue] = toOklch(base);
  const span = position > 0 ? 1 - lightness : lightness - toOklch(canvas)[0];
  return fromOklch(lightness + position * span, chroma * chromaRatio, hue);
}

const typedRoles = (section, colors) =>
  Object.fromEntries(Object.entries(TYPED_ROLES[section]).map(([role, name]) => [role, colors[name]]));

function backgroundColors(colors, overrides) {
  const { background, text, red, green } = colors;
  // A plain blend barely moves near black, so each panel also has to stand out from the background.
  const panel = (start, minimum) => blendUntil(background, text, start, [[background, minimum]]);
  return {
    core: {
      ...typedRoles('core', colors),
      surface: panel(0.03, 1.05),
      card: panel(0.06, 1.1),
      hover: panel(0.08, 1.14),
      raised: panel(0.11, 1.2),
      ...overrides.core,
    },
    ui: { search: panel(0.11, 1.2), searchActive: panel(0.16, 1.3), ...overrides.ui },
    diff: {
      contextBg: panel(0.015, 1.02),
      // Added is deliberately brighter than removed, so the two still differ for people with
      // red-green color blindness.
      addedBg: tint(background, green, 0.35, 1.45),
      removedBg: tint(background, red, 0.35, 1.2),
      addedLineNumberBg: tint(background, green, 0.25, 1.22),
      removedLineNumberBg: tint(background, red, 0.25, 1.1),
      ...overrides.diff,
    },
  };
}

function shadeColors(colors, overrides) {
  const { background, text } = colors;
  const shades = { gray500: blendUntil(background, text, 0.2, [[background, 1.4]]) };
  for (const [name, steps] of Object.entries(SHADE_STEPS)) {
    const recipes = name === 'accent' ? ACCENT_SHADES : HUE_SHADES;
    for (const step of steps) shades[`${name}${step}`] = shade(colors[name], background, recipes[step]);
  }
  // Claude Code highlights changed words with these, behind normal text.
  for (const key of ['green500', 'red500']) shades[key] = adjustLightness(shades[key], [[text, 4.5]], -1);
  return { ...shades, ...overrides.shades };
}

function foregroundColors(colors, overrides, { core, ui, diff }) {
  const { background, text, accent, red, green, blue } = colors;
  const flat = [core.canvas, core.surface];
  const diffLines = [diff.addedBg, diff.removedBg];
  const readableBlend = (start, rules) => blendUntil(background, text, start, rules);
  const lightenUntil = (color, rules) => adjustLightness(color, rules, 1);

  return {
    core: {
      border: readableBlend(0.07, [[core.canvas, 1.3]]),
      lineNumber: readableBlend(
        0.3,
        rulesFor([core.canvas, diff.contextBg, ...diffLines, diff.addedLineNumberBg, diff.removedLineNumberBg], 3),
      ),
      textMuted: readableBlend(0.45, rulesFor(flat, 4.5)),
      textSecondary: readableBlend(0.6, rulesFor([...flat, core.raised, ui.searchActive], 4.5)),
      accentTint: shade(accent, background, ACCENT_SHADES[200]),
      accentSoft: shade(accent, background, ACCENT_SHADES[300]),
      accentHover: shade(accent, background, ACCENT_SHADES[500]),
      ...overrides.core,
    },
    ui: {
      ...typedRoles('ui', colors),
      link: lightenUntil(shade(blue, background, HUE_SHADES[200]), rulesFor(flat, 4.5)),
      destructive: lightenUntil(shade(red, background, HUE_SHADES[400]), rulesFor(flat, 4.5)),
      ...overrides.ui,
    },
    syntax: {
      ...typedRoles('syntax', colors),
      comment: readableBlend(0.45, [...rulesFor(flat, 4.5), ...rulesFor(diffLines, 3)]),
      punctuation: readableBlend(0.86, [...rulesFor(flat, 4.5), ...rulesFor(diffLines, 3)]),
      ...overrides.syntax,
    },
    diff: {
      added: lightenUntil(green, rulesFor([...flat, diff.addedBg], 4.5)),
      removed: lightenUntil(red, rulesFor([...flat, diff.removedBg], 4.5)),
      context: readableBlend(0.68, [[diff.contextBg, 4.5]]),
      ...overrides.diff,
    },
  };
}

/** Every color the themes use, plus the theme's identity, from a palette file. Throws on mistakes. */
export function resolvePalette(input) {
  validate(input);
  const { name, colors, overrides = {}, plugin } = input;
  const backgrounds = backgroundColors(colors, overrides);
  const foregrounds = foregroundColors(colors, overrides, backgrounds);
  return {
    name,
    displayName: input.displayName ?? titleCase(name),
    description: input.description ?? DEFAULT_DESCRIPTION,
    plugin: { version: '1.0.0', tags: [], ...plugin },
    core: { ...backgrounds.core, ...foregrounds.core },
    ui: { ...backgrounds.ui, ...foregrounds.ui },
    alpha: {
      border: '#ffffff0a',
      cardBorder: '#ffffff14',
      borderStrong: '#ffffff1a',
      cardBorderStrong: '#ffffff26',
      ...overrides.alpha,
    },
    syntax: foregrounds.syntax,
    diff: { ...backgrounds.diff, ...foregrounds.diff },
    shades: shadeColors(colors, overrides),
  };
}

const BACKGROUND_LABELS = {
  canvas: 'the background',
  surface: 'the sidebar and panels',
  raised: 'raised panels',
  contextBg: 'unchanged diff lines',
  addedBg: 'added lines',
  removedBg: 'removed lines',
  addedLineNumberBg: 'line number columns',
  removedLineNumberBg: 'line number columns',
};

const FLAT = ['canvas', 'surface'];
const DIFF = ['addedBg', 'removedBg'];
const BODY_TEXT = [[FLAT, 4.5]];
const CODE = [[FLAT, 4.5], [DIFF, 3]];

// What each color has to be readable against, as [role, [[backgrounds, contrast ratio]]].
const CONTRAST_CHECKS = [
  ['core.text', [[[...FLAT, 'raised'], 4.5]]],
  ...['core.accent', 'core.textSecondary', 'core.textMuted'].map((role) => [role, BODY_TEXT]),
  ...['link', 'error', 'warning', 'success', 'info', 'destructive'].map((key) => [`ui.${key}`, BODY_TEXT]),
  ...OVERRIDE_KEYS.syntax.map((key) => [`syntax.${key}`, CODE]),
  ['diff.added', [[['addedBg'], 4.5]]],
  ['diff.removed', [[['removedBg'], 4.5]]],
  ['diff.context', [[['contextBg'], 4.5]]],
  ['core.lineNumber', [[['canvas', 'contextBg', 'addedLineNumberBg', 'removedLineNumberBg', ...DIFF], 3]]],
];

// Where the user would change a role's color, or undefined if huebox worked it out.
function typedKey({ overrides }, section, key) {
  if (overrides?.[section]?.[key] !== undefined) return `overrides.${section}.${key}`;
  const name = TYPED_ROLES[section]?.[key];
  return name && `colors.${name}`;
}

/** The typed colors that are hard to read: one entry each, for the background where they do worst. */
export function findContrastWarnings(input) {
  const resolved = resolvePalette(input);
  const backgrounds = { ...resolved.core, ...resolved.diff };
  const worst = new Map();

  for (const [role, rules] of CONTRAST_CHECKS) {
    const [section, key] = role.split('.');
    const typed = typedKey(input, section, key);
    if (!typed) continue;

    const color = resolved[section][key];
    for (const [names, target] of rules) {
      for (const name of names) {
        const ratio = contrast(color, backgrounds[name]);
        const previous = worst.get(typed);
        if (ratio >= target || (previous && previous.ratio / previous.target <= ratio / target)) continue;
        const background = BACKGROUND_LABELS[name];
        worst.set(typed, { key: typed, color, background, backgroundColor: backgrounds[name], ratio, target });
      }
    }
  }
  return [...worst.values()];
}

/** The warnings as the text the commands print. */
export function formatContrastWarnings(warnings) {
  // Rounded down, so a color just short of its target is not shown as having reached it.
  const lines = warnings.map(
    ({ key, color, background, ratio, target }) =>
      `  ${key} ${color} is ${(Math.floor(ratio * 10) / 10).toFixed(1)}:1 on ${background} (aim for at least ${target}:1)`,
  );
  return ['Hard to read:', ...lines].join('\n');
}
