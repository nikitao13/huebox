// Pi's theme setting is a JSON string: one theme name, or a light and dark pair written as "light/dark".
// Theme names cannot contain "/", so a single slash separates the two halves.

/** The themes a Pi `theme` value names: one, or one each for light and dark. */
export function piThemeNames(value) {
  if (typeof value !== 'string') return [value];
  const parts = value.split('/');
  if (parts.length !== 2) return [value];
  const [light, dark] = parts.map((part) => part.trim());
  return light && dark ? [light, dark] : [value];
}
