/*
 * Color math on #RRGGBB strings: WCAG contrast, and the OKLab / OKLCH color spaces
 * (https://bottosson.github.io/posts/oklab/), where equal steps look roughly equal.
 */

const channels = (hex) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
const toLinear = (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const fromLinear = (value) => (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);
const clamp = (value) => Math.max(0, Math.min(1, value));

function toHex(linearRgb) {
  const bytes = linearRgb.map((value) => Math.round(255 * fromLinear(clamp(value))));
  return `#${bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

export function luminance(hex) {
  const [r, g, b] = channels(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(first, second) {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

function toOklab(hex) {
  const [r, g, b] = channels(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinearRgb([lightness, a, b]) {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** Lightness from 0 to 1, chroma from 0 (gray) upwards, and hue in radians. */
export function toOklch(hex) {
  const [lightness, a, b] = toOklab(hex);
  return [lightness, Math.hypot(a, b), Math.atan2(b, a)];
}

/** Keeps lightness and hue, and gives up as much chroma as it takes to make a color a screen can show. */
export function fromOklch(lightness, chroma, hue) {
  const rgbAt = (c) => oklabToLinearRgb([clamp(lightness), c * Math.cos(hue), c * Math.sin(hue)]);
  const fits = (c) => rgbAt(c).every((value) => value >= -1e-4 && value <= 1.0001);
  if (fits(chroma)) return toHex(rgbAt(chroma));

  let low = 0;
  let high = chroma;
  for (let i = 0; i < 30; i += 1) {
    const middle = (low + high) / 2;
    if (fits(middle)) low = middle;
    else high = middle;
  }
  return toHex(rgbAt(low));
}

/** The color a share `t` of the way from one color to another. */
export function mix(from, to, t) {
  const end = toOklab(to);
  return toHex(oklabToLinearRgb(toOklab(from).map((value, index) => value + (end[index] - value) * t)));
}
