/*
 * The colors of the Claude desktop app, worked out from a palette, under the names its design system
 * uses. The names are not in Claude Code's documentation, so a new version of the app could add some.
 */
import { contrast, mix } from './color.mjs';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const TEXT_CONTRAST = 4.5;

const GRAY_STEPS = [
  0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750,
  800, 810, 820, 830, 840, 850, 860, 870, 880, 890, 900,
];

// How far each step of a color goes from the color itself (300): toward white below it, the page above.
const LIGHTER = { 50: 0.8, 100: 0.65, 200: 0.35, 250: 0.18 };
const DARKER = { 400: 0.15, 450: 0.25, 600: 0.45, 700: 0.6, 800: 0.74, 850: 0.82 };

const ROLE_STEPS = {
  accent: [50, 100, 250, 300, 400, 450, 600, 700, 800, 850],
  danger: [100, 250, 300, 400, 450, 600, 700, 800],
  success: [100, 250, 400, 450, 600, 700, 800],
  warning: [100, 200, 250, 300, 600, 700, 800],
  pro: [100, 250, 300, 400, 450, 600, 700, 800],
};

/** The color, lightened just enough to be read on all of the backgrounds. */
function lift(color, backgrounds) {
  const isReadable = (candidate) => backgrounds.every((background) => contrast(candidate, background) >= TEXT_CONTRAST);
  if (isReadable(color)) return color;
  for (let step = 1; step < 50; step += 1) {
    const lighter = mix(color, WHITE, step / 50);
    if (isReadable(lighter)) return lighter;
  }
  return WHITE;
}

/** A pointed-at fill: a shade toward the page as long as its label stays readable, or else a shade lighter. */
function hoverFill(fill, on, canvas) {
  for (let percent = 15; percent >= 5; percent -= 1) {
    const darker = mix(fill, canvas, percent / 100);
    if (contrast(on, darker) >= TEXT_CONTRAST) return darker;
  }
  return mix(fill, WHITE, 0.1);
}

/** Each gray step, mixed from the two anchors it lies between. */
function grayRamp(anchors) {
  const known = Object.keys(anchors).map(Number);
  return GRAY_STEPS.map((step) => {
    const from = Math.max(...known.filter((anchor) => anchor <= step));
    const to = Math.min(...known.filter((anchor) => anchor >= step));
    const color = from === to ? anchors[from] : mix(anchors[from], anchors[to], (step - from) / (to - from));
    return [`gray-${step}`, color];
  });
}

/** One color's steps, its solid fill, and the text that goes on the fill. */
function roleRamp(role, base, canvas) {
  const step = (number) => {
    if (number === 300) return base;
    return number < 300 ? mix(base, WHITE, LIGHTER[number]) : mix(base, canvas, DARKER[number]);
  };
  const on = [canvas, WHITE, BLACK].find((color) => contrast(color, base) >= TEXT_CONTRAST);
  return [
    ...ROLE_STEPS[role].map((number) => [`role-${role}-${number}`, step(number)]),
    [`role-${role}-fill`, base],
    [`role-${role}-fill-hover`, hoverFill(base, on, canvas)],
    [`role-${role}-on`, on],
  ];
}

/** Every color the desktop app reads, by name, from a resolved palette. */
export function desktopColors({ core, ui, shades }) {
  const { canvas, surface, card, hover } = core;
  const onPage = [canvas, surface, card, hover];
  // Normal text is lifted as far as the secondary text below, which must never outshine it.
  const raised = mix(hover, WHITE, 0.14);
  const text = lift(core.text, [...onPage, raised]);
  // The app lays translucent fills of its own over the surfaces, and labels on them use the secondary text.
  const secondary = lift(core.textSecondary, [...onPage, raised]);
  const muted = lift(core.textMuted, onPage);
  // The app writes with these colors too, on cards and hovered rows as much as on the page.
  const base = (color) => lift(color, onPage);
  const roles = {
    accent: base(core.accent),
    danger: base(ui.error),
    success: base(ui.success),
    warning: base(ui.warning),
    pro: base(shades.purple300),
  };

  const colors = [
    ...grayRamp({ 0: WHITE, 50: text, 200: secondary, 400: muted, 800: hover, 830: card, 850: surface, 900: canvas }),
    ...Object.entries(roles).flatMap(([role, color]) => roleRamp(role, color, canvas)),
    ['role-tooltip-bg', canvas],
    ['role-tooltip-fg', text],
    ['fill-git-added', roles.success],
    ['fill-git-modified', roles.warning],
    ['text-git-added', roles.success],
    ['text-git-removed', roles.danger],
    ['text-git-modified', roles.warning],
    ['text-git-merged', roles.pro],
    ['text-git-closed', roles.danger],
    // Halfway between two readable colors can be darker than either.
    ['text-git-conflicting', base(mix(roles.danger, roles.warning, 0.5))],
    ['text-git-draft', secondary],
  ];
  return Object.fromEntries(colors.map(([name, color]) => [name, color.toUpperCase()]));
}
