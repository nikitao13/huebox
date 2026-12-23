/** Colors in the terminal, in as many as it can show: 24 bits, 8 bits, or none. */

const rgb = (hex) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

/** The nearest of the 256 colors: a 6x6x6 cube from 16, and 24 grays from 232. */
function to256([r, g, b]) {
  if (r === g && g === b && r > 4 && r < 247) return 232 + Math.min(23, Math.round((r - 8) / 10));
  const level = (value) => (value < 48 ? 0 : value < 115 ? 1 : Math.floor((value - 35) / 40));
  return 16 + 36 * level(r) + 6 * level(g) + level(b);
}

const code = (layer, hex, depth) =>
  depth >= 24 ? `${layer};2;${rgb(hex).join(';')}` : `${layer};5;${to256(rgb(hex))}`;

/** The escape sequence that starts a style, or nothing when the terminal has too few colors. */
export function start({ fg, bg, bold }, depth) {
  if (depth < 8) return '';
  const codes = [bold && '1', fg && code(38, fg, depth), bg && code(48, bg, depth)].filter(Boolean);
  return codes.length > 0 ? `\x1b[${codes.join(';')}m` : '';
}

export function paint(text, style, depth) {
  const opening = start(style, depth);
  return opening ? `${opening}${text}\x1b[0m` : text;
}

/**
 * Text from a file or its name, without the control characters that could drive the terminal. Line
 * breaks and tabs stay.
 */
export const printable = (text) => String(text).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '');

/** How many bits of color a stream shows. FORCE_COLOR and NO_COLOR have their usual say. */
export function colorDepth(stream, env) {
  if (env.NO_COLOR) return 1;
  if (env.FORCE_COLOR) return { 0: 1, false: 1, 1: 4, 2: 8 }[env.FORCE_COLOR] ?? 24;
  return stream.isTTY ? stream.getColorDepth(env) : 1;
}

/** A theme's own colors as a row of blocks. */
export const swatches = (colors, depth) =>
  depth < 8 ? '' : Object.values(colors).map((color) => paint('■', { fg: color }, depth)).join('');
