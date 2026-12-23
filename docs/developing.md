# work on huebox itself

palettes live in [`themes/`](../themes), one file each, in the same format as your own themes. the theme files in the other folders are generated from them:

```sh
npm run build   # regenerate every theme file, the swatches and the theme gallery
npm run check   # make sure the generated files are up to date
npm test
```

each file in `lib/` starts with what it is for. to build another palette into another folder, use `node scripts/build-theme.mjs --palette <path> --out <dir>`. to validate the Antigravity App plugin, use `agy plugin validate --strict ./antigravity/app`.

## Clawd's palette

[`themes/clawd.json`](../themes/clawd.json) is the source for every Clawd theme file. these swatches show its palette.

<p align="center">
  <img src="../assets/palette.svg" width="840" alt="Clawd's core colors, from canvas to accent">
</p>

<p align="center">
  <img src="../assets/syntax.svg" width="840" alt="Clawd's syntax colors, from keywords to removals">
</p>
