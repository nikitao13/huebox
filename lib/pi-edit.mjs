// Pi's theme setting is a JSON string: one theme name, or a light and dark pair written as "light/dark".
// Theme names cannot contain "/", so a single slash separates the two halves.
import { getJson, setJson } from './json-edit.mjs';

/** The halves of a pair, or undefined for anything else. */
export function getPiPair(value) {
  const parts = typeof value === 'string' ? value.split('/') : [];
  const [light, dark] = parts.map((part) => part.trim());
  return parts.length === 2 && light && dark ? { light, dark } : undefined;
}

/** Changes the dark half of a pair. */
export const setPiDark = (text, keys, name) => setJson(text, keys, `${getJson(text, keys).split('/')[0]}/${name}`);

/** The themes a Pi `theme` value names: one, or one each for light and dark. */
export function piThemeNames(value) {
  const pair = getPiPair(value);
  return pair ? [pair.light, pair.dark] : [value];
}
