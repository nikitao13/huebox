/*
 * What the theme studio can do: the actions behind the preview page's controls. Nothing here knows
 * about HTTP. A theme `name` that is left out means the one the preview was started with.
 */
import { createTheme, loadTheme, openPaletteFile, openTheme, saveTheme } from './library.mjs';
import { findContrastWarnings, resolvePalette } from './palette.mjs';
import { applyWording, describeResults, REVERT_WORDING } from './report.mjs';
import { applyTheme, revertTheme } from './themes.mjs';

// Sections with nothing in them are not worth writing into a theme file. All that is not a section stays,
// for the check of the whole theme to refuse.
const isEmptySection = (value) => JSON.stringify(value) === '{}';

function withoutEmpty(overrides) {
  const sections = Object.entries(overrides).filter(([, values]) => !isEmptySection(values));
  return sections.length > 0 ? Object.fromEntries(sections) : undefined;
}

/** `requested` is `{ name, file, isFile, load }`: a saved theme, or with `isFile` a palette file. */
export function createStudio(context, requested) {
  // undefined stands for the palette file, which is not among the saved themes.
  const savedName = (name) => name ?? (requested.isFile ? undefined : requested.name);
  const open = (name) => {
    const saved = savedName(name);
    if (saved === undefined) return { ...openPaletteFile(requested.file), canSave: false };
    const { input, revision, builtIn } = openTheme(context, saved);
    return { input, revision, canSave: !builtIn };
  };

  return {
    open,

    /** The colors and warnings of colors that are not saved anywhere. */
    draft({ colors, overrides }) {
      const input = { name: 'draft', colors, overrides };
      try {
        return { palette: resolvePalette(input), warnings: findContrastWarnings(input) };
      } catch (error) {
        throw Object.assign(error, { code: 'INVALID' });
      }
    },

    save(name, draft, revision) {
      const saved = savedName(name);
      if (saved === undefined) {
        throw Object.assign(new Error('A palette file is not saved from here. Save it as a new theme instead.'), {
          code: 'BUILT_IN',
        });
      }
      return { revision: saveTheme(context, saved, draft, revision) };
    },

    create(name, { colors, overrides }) {
      createTheme(context, name, { colors, overrides: withoutEmpty(overrides) });
      return name;
    },

    apply(name) {
      const saved = savedName(name);
      // Read again, so that what is applied is what is saved now.
      const palette = saved === undefined ? open().input : loadTheme(context, saved);
      return describeResults(applyTheme(context, { palette }), applyWording(palette.name));
    },

    revert: () => describeResults(revertTheme(context), REVERT_WORDING),
  };
}
