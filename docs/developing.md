# work on huebox itself

to change Clawd or the generator, fork and clone this repository. Clawd lives in [`themes/clawd.json`](../themes/clawd.json), in the same format as your own themes (nine colors plus overrides). after editing:

```sh
npm run build   # regenerate every theme file, the readme swatches and the theme gallery
npm run check   # make sure the generated files are up to date
npm test
```

a new built-in theme is one file in `themes/`. the tests check that it is readable, and `npm run build` adds it to the gallery.

apply your build with `node bin/huebox.mjs apply`. to [install by hand](install-by-hand.md) instead, follow the same steps as Clawd, replacing `clawd` with your `name` (for example `opencode/<name>.json` and `~/.config/opencode/themes/<name>.json`).

the build script rewrites the Claude Code, OpenCode, Antigravity CLI, Antigravity App, Codex CLI, ChatGPT desktop app, Windows Terminal, iTerm2, Ghostty, VS Code, and PowerShell themes, the Claude desktop app mod, updates `antigravity/app/plugin.json` and the palette swatches, and tracks its outputs in `.theme-manifest.json`. if you rename the theme, files generated under the previous name are removed automatically. use `node scripts/build-theme.mjs --palette <path> --out <dir>` to build from a different palette into another folder.

## repository layout

```text
claude/clawd.json              Claude Code theme
opencode/clawd.json            OpenCode theme
antigravity/cli/clawd.json     Antigravity CLI native theme
antigravity/app/               Antigravity App plugin (theme + logo)
codex/clawd.tmTheme            Codex CLI theme
codex/clawd-theme.txt          ChatGPT desktop app share theme
windows-terminal/clawd.json    Windows Terminal color scheme fragment
iterm2/clawd.json              iTerm2 dynamic profile
ghostty/clawd                  Ghostty theme
vscode/                        VS Code theme extension (theme + manifest)
powershell/clawd.ps1           PowerShell line colors
assets/huebox.svg              huebox logo
assets/palette.svg             core palette swatch strip
assets/syntax.svg              syntax color swatch strip
assets/themes.svg              gallery of the built-in themes
themes/clawd.json              Clawd's source palette (edit this)
themes/                        the other built-in palettes, one file each
scripts/build-theme.mjs        theme generator
scripts/build-gallery.mjs      draws the theme gallery
bin/huebox.mjs                 the huebox command
lib/color.mjs                  color math and contrast
lib/palette.mjs                works out a full palette from nine colors
lib/library.mjs                finds, loads and creates themes
lib/args.mjs                   reads the command line and suggests fixes for typos
lib/picker.mjs                 the list of themes that huebox opens
lib/apps.mjs                   where each app keeps its theme and setting
lib/themes.mjs                 applies, installs and reverts themes
lib/state.mjs                  the record behind revert, its lock and recovery
lib/vscode.mjs                 VS Code as an app
lib/vscode-theme.mjs           works out the editor theme from a palette
lib/extension-list.mjs         edits VS Code's list of extensions
lib/powershell.mjs             PowerShell as an app
lib/ghostty.mjs                Ghostty as an app, and where its config files are
lib/ghostty-edit.mjs           edits one option in a Ghostty config
lib/profile-edit.mjs           edits huebox's block in a PowerShell profile
lib/preview.mjs, lib/preview/  the preview page and its local server
lib/studio.mjs                 what the page's controls do: save, apply, revert
lib/report.mjs                 words for what applying and reverting did
lib/                           safe config editing, files and terminal colors
tests/                         tests
docs/                          these pages
package.json                   build and test scripts
.theme-manifest.json           files owned by the generator
```

to validate the Antigravity App plugin locally:

```sh
agy plugin validate --strict ./antigravity/app
```

## Clawd's palette

[`themes/clawd.json`](../themes/clawd.json) is the source for every Clawd theme file. these swatches show its palette.

<p align="center"><sub>core</sub></p>

<p align="center">
  <img src="../assets/palette.svg" width="840" alt="Clawd core palette swatches: canvas #191919, surface #1F1F1F, raised #303030, border #282828, text #EFEFEF, muted text #9C9C9C, accent #D97757, accent hover #BA5B3C">
</p>

<p align="center"><sub>syntax</sub></p>

<p align="center">
  <img src="../assets/syntax.svg" width="840" alt="Clawd syntax colors: keywords #CC7BF4, functions #70B8FF, variables and types #FBAD60, strings #9BE963, numbers #5EEDED, comments #818898, additions #32D74B, removals #FF2C56">
</p>
