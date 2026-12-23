<p align="center">
  <img src="assets/huebox.svg" width="112" height="112" alt="huebox logo">
</p>

<h1 align="center">huebox</h1>

<p align="center">
  a tiny theme factory: one palette, every platform.<br>
  built-in dark themes, or your own, for Claude Code, OpenCode, Antigravity CLI, Antigravity App, Codex CLI, the ChatGPT desktop app, Windows Terminal, and iTerm2. the default is <strong>Clawd</strong>.
</p>

<p align="center">
  <a href="#user-content-install-claude-code"><img src="https://img.shields.io/badge/Claude_Code-install-D97757?style=flat-square&amp;labelColor=1F1F1F" alt="install Clawd for Claude Code"></a>
  <a href="#user-content-install-opencode"><img src="https://img.shields.io/badge/OpenCode-install-CC7BF4?style=flat-square&amp;labelColor=1F1F1F" alt="install Clawd for OpenCode"></a>
  <a href="#user-content-install-antigravity-cli"><img src="https://img.shields.io/badge/Antigravity_CLI-install-70B8FF?style=flat-square&amp;labelColor=1F1F1F" alt="install Clawd for Antigravity CLI"></a>
  <a href="#user-content-install-antigravity-app"><img src="https://img.shields.io/badge/Antigravity_App-install-FBAD60?style=flat-square&amp;labelColor=1F1F1F" alt="install Clawd for Antigravity App"></a>
  <a href="#user-content-install-codex-cli"><img src="https://img.shields.io/badge/Codex_CLI-install-9BE963?style=flat-square&amp;labelColor=1F1F1F" alt="install Clawd for Codex CLI"></a>
  <a href="#user-content-install-chatgpt-desktop-app"><img src="https://img.shields.io/badge/ChatGPT_app-install-5EEDED?style=flat-square&amp;labelColor=1F1F1F" alt="install Clawd for the ChatGPT desktop app"></a>
  <a href="#user-content-install-windows-terminal"><img src="https://img.shields.io/badge/Windows_Terminal-install-F47B85?style=flat-square&amp;labelColor=1F1F1F" alt="install Clawd for Windows Terminal"></a>
  <a href="#user-content-install-iterm2"><img src="https://img.shields.io/badge/iTerm2-install-E59B80?style=flat-square&amp;labelColor=1F1F1F" alt="install Clawd for iTerm2"></a>
</p>

<p align="center"><sub>pick your platform to jump straight to its install steps.</sub></p>

---

huebox is a tiny theme factory: you pick nine colors, and it generates every supported theme from them. it comes with [a set of themes](#themes). the default is Clawd, matched to Claude Desktop's dark palette: neutral charcoal surfaces, off-white text, a clay accent, and syntax colors that stay readable without shouting. [make it your own](#make-it-your-own) by editing those nine.

## themes

<p align="center">
  <img src="assets/themes.svg" width="840" alt="the built-in huebox themes, each with a code and diff sample and its colors: Clawd, Arcade, Aubergine, Ember, Fathom, Graphite, Inkwell, Overcast, Rosewood, Understory">
</p>

Clawd is the default. to see another first, then use it:

```sh
npx @nokeeffe/huebox preview --theme fathom
npx @nokeeffe/huebox apply --theme fathom
```

### switch themes inside your apps

`apply` puts one theme in each app, in place of the last one. to have them all there and switch whenever you like, install them:

```sh
npx @nokeeffe/huebox install --all
```

this adds every theme, yours included, and keeps the one you're using. for just some, name them: `huebox install opencode --theme fathom --theme ember`. run it again after you make or edit a theme.

| app | where to switch |
| --- | --- |
| Claude Code, Codex CLI, Antigravity CLI | `/theme` |
| OpenCode | `/themes` |
| Antigravity App | **Settings → Appearance → Preset** |
| Windows Terminal | **Settings → Defaults → Appearance → Color scheme** |

restart the app once after installing. iTerm2 and the ChatGPT app take one theme at a time, so use `apply` for those. `huebox revert` removes the installed themes too, and goes back to the theme you had before huebox if you're using one of them.

## install

with [Node.js](https://nodejs.org) 18 or newer, one command themes every supported app it finds:

```sh
npx @nokeeffe/huebox apply
```

| command | what it does |
| --- | --- |
| `huebox apply` | themes every supported app it finds |
| `huebox apply <app>` | themes just that app, for example `huebox apply claude` |
| `huebox new <name>` | makes [a theme of your own](#make-it-your-own) to edit |
| `huebox list` | shows the themes you can use |
| `huebox preview` | shows a theme in your browser before you apply it |
| `huebox apply --theme <name>` | applies that theme |
| `huebox install --all` | adds every theme, to [switch between inside your apps](#switch-themes-inside-your-apps) |
| `huebox status` | shows which apps are using a huebox theme |
| `huebox revert` | puts everything back |
| `huebox revert <app>` | puts just that app back |

type `npx @nokeeffe/huebox` wherever the table says `huebox`. for `<app>`, use one or more of these names, separated by spaces:

| name | app |
| --- | --- |
| `claude` | Claude Code |
| `opencode` | OpenCode |
| `codex` | Codex CLI |
| `antigravity` | Antigravity CLI and Antigravity App, whichever you have (`antigravity-cli` or `antigravity-app` for just one) |
| `chatgpt` | ChatGPT desktop app. this copies the import text for you to paste in, so it only runs when you name it |
| `windows-terminal` | Windows Terminal |
| `iterm2` | iTerm2. you [choose the profile](#user-content-install-iterm2) once in iTerm2 |

`huebox apply` with no app name includes Windows Terminal if you have it, which changes the colors of every shell you open there, apart from profiles with a color scheme of their own.

add `--dry-run` to `apply`, `install` or `revert` to see what would change first.

huebox changes only the theme setting in each config file and keeps your comments and other settings. to make `revert` possible, it saves a copy of the files it changes in `~/.huebox/state.json`. that copy stays on your computer and is removed when you revert. if you pick another theme yourself later, `revert` leaves your choice alone.

### install by hand

click a platform below to expand its steps. they install Clawd; for another theme, use `huebox apply --theme <name>`.

> **dark only.** these themes are made for dark backgrounds. on a light terminal, Claude Code and Codex CLI can be hard to read, because their themes don't change the terminal background. theming [Windows Terminal](#user-content-install-windows-terminal) or [iTerm2](#user-content-install-iterm2) too completes the look.

> **already have a config file?** the settings shown below go *into* your existing file. add the setting next to what's there rather than replacing the file or pasting a second copy of the same section.

<details>
<summary><strong>Claude Code</strong> &middot; custom theme file</summary>

<a id="user-content-install-claude-code"></a>

### install Claude Code

Claude Code themes are JSON files in `~/.claude/themes`. download Clawd:

```sh
mkdir -p ~/.claude/themes
curl -fsSL https://raw.githubusercontent.com/nikitao13/huebox/main/claude/clawd.json \
  -o ~/.claude/themes/clawd.json
```

on Windows in PowerShell:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\themes" | Out-Null
curl.exe -fsSL https://raw.githubusercontent.com/nikitao13/huebox/main/claude/clawd.json -o "$HOME\.claude\themes\clawd.json"
```

then run `/theme` inside Claude Code and select **Clawd**. if it isn't listed, restart Claude Code once. choosing it saves `"theme": "custom:clawd"` in `~/.claude/settings.json`.

the theme colors the interface and diffs. its themes don't cover syntax highlighting or the terminal background.

#### revert

- run `/theme` and choose a built-in theme.
- to remove Clawd completely, delete `~/.claude/themes/clawd.json`.

</details>

<details>
<summary><strong>OpenCode</strong> &middot; global theme file</summary>

<a id="user-content-install-opencode"></a>

### install OpenCode

requires OpenCode v2; v1 uses a different theme format and won't list Clawd. OpenCode themes are JSON files in your global themes folder. download Clawd:

```sh
mkdir -p ~/.config/opencode/themes
curl -fsSL https://raw.githubusercontent.com/nikitao13/huebox/main/opencode/clawd.json \
  -o ~/.config/opencode/themes/clawd.json
```

on Windows in PowerShell:

```powershell
New-Item -ItemType Directory -Force "$HOME\.config\opencode\themes" | Out-Null
curl.exe -fsSL https://raw.githubusercontent.com/nikitao13/huebox/main/opencode/clawd.json -o "$HOME\.config\opencode\themes\clawd.json"
```

restart OpenCode, then run `/themes` and select **clawd**. to make it the default, set `theme.name` to `clawd` in `~/.config/opencode/cli.json`. if you've just upgraded from v1, start OpenCode once before creating that file so it can carry your old settings over:

```json
{
  "$schema": "https://opencode.ai/v2/cli.json",
  "theme": {
    "name": "clawd"
  }
}
```

#### revert

- run `/themes` and select **opencode** to return to the OpenCode default.
- if you changed `theme.name` in `~/.config/opencode/cli.json`, set it back to `opencode` or remove the `theme` block.
- to remove Clawd completely, delete `~/.config/opencode/themes/clawd.json`.

</details>

<details>
<summary><strong>Antigravity CLI</strong> &middot; import from GitHub</summary>

<a id="user-content-install-antigravity-cli"></a>

### install Antigravity CLI

requires Antigravity CLI v1.6.1 or later. import Clawd directly from GitHub by running this inside Antigravity CLI:

```text
/theme import https://github.com/nikitao13/huebox/blob/main/antigravity/cli/clawd.json
```

importing writes the theme to `~/.gemini/antigravity-cli/themes/clawd.json` and activates it. while it's active, Clawd also sets your terminal's background, text, and cursor colors; to keep your own, set `"paintScreen": false` in that file. use `/theme` to switch to another scheme or `/theme clawd` to come back. to make it the default, set `colorScheme` in `~/.gemini/antigravity-cli/settings.json`:

```json
{
  "colorScheme": "clawd"
}
```

<details>
<summary>manual install</summary>

copy `antigravity/cli/clawd.json` to `~/.gemini/antigravity-cli/themes/clawd.json`, then restart Antigravity CLI or run `/theme clawd`.

</details>

#### revert

- run `/theme terminal` to return to Antigravity CLI's default terminal colors, or `/theme dark` to use the built-in dark scheme. running `/theme` alone opens the picker.
- if you changed `colorScheme` in `~/.gemini/antigravity-cli/settings.json`, set it back to `terminal` or remove the line.
- to remove Clawd completely, run `/theme delete clawd` (or delete `~/.gemini/antigravity-cli/themes/clawd.json`).

</details>

<details>
<summary><strong>Antigravity App</strong> &middot; plugin from a local clone</summary>

<a id="user-content-install-antigravity-app"></a>

### install Antigravity App

requires Antigravity App v2.42.0 or later. install the plugin from a local clone of this repository:

```sh
git clone https://github.com/nikitao13/huebox.git
agy plugin install ./huebox/antigravity/app
```

then open **Settings → Appearance → Preset**, select **Clawd**, and click **Apply**.

once the plugin is listed in the Antigravity Marketplace, you'll also be able to install it from **Plugins → Marketplace** inside the app.

#### revert

open **Settings → Appearance → Preset**, choose **Default** (or another built-in preset), and click **Apply**. reverting changes the preset; it does not uninstall the plugin.

</details>

<details>
<summary><strong>Codex CLI</strong> &middot; custom tmTheme file</summary>

<a id="user-content-install-codex-cli"></a>

### install Codex CLI

Codex CLI loads custom themes from `$CODEX_HOME/themes` (normally `~/.codex/themes`). download Clawd:

```sh
mkdir -p ~/.codex/themes
curl -fsSL https://raw.githubusercontent.com/nikitao13/huebox/main/codex/clawd.tmTheme \
  -o ~/.codex/themes/clawd.tmTheme
```

on Windows in PowerShell:

```powershell
New-Item -ItemType Directory -Force "$HOME\.codex\themes" | Out-Null
curl.exe -fsSL https://raw.githubusercontent.com/nikitao13/huebox/main/codex/clawd.tmTheme -o "$HOME\.codex\themes\clawd.tmTheme"
```

then run `/theme` inside Codex CLI and select **clawd**. it appears in the Codex CLI picker as `clawd (custom)`. to make it the default, set `theme` in `~/.codex/config.toml`. if the file already has a `[tui]` section, add only the `theme` line to it, because a second `[tui]` makes the file invalid:

```toml
[tui]
theme = "clawd"
```

#### revert

- run `/theme` and choose a bundled theme (for example `catppuccin-mocha` or `ada`).
- to return to the automatic default, remove `theme = "clawd"` from `[tui]` in `~/.codex/config.toml`. Codex CLI then uses Catppuccin Mocha on dark terminals and Catppuccin Latte on light terminals.
- to remove Clawd completely, delete `~/.codex/themes/clawd.tmTheme`.

</details>

<details>
<summary><strong>ChatGPT desktop app</strong> &middot; dark-only appearance import</summary>

<a id="user-content-install-chatgpt-desktop-app"></a>

### install ChatGPT desktop app

the ChatGPT desktop app includes Codex, but it uses its own Appearance theme rather than a `.tmTheme` file. Clawd is **dark-only** here.

1. open **Settings → Appearance** and switch to **Dark**.
2. choose **Import theme** and paste the contents of [`codex/clawd-theme.txt`](codex/clawd-theme.txt).
3. submit the import.

this themes the app chrome (background, foreground, accent, and diff colors); it doesn't set any fonts. importing also switches the app's dark code theme to **Codex**; pick another one afterwards if you prefer different syntax highlighting. the app's **Codex themes** submenu lists built-in code themes only and does not read `.tmTheme` files, so Clawd will not appear there; use the import flow above.

#### revert

open **Settings → Appearance** and select a built-in base preset. this replaces the custom theme and also sets the matching code theme. for manual cleanup, remove the `[desktop.appearanceDarkChromeTheme]` tables and `appearanceDarkCodeThemeId` from `~/.codex/config.toml`, then restart the app.

</details>

<details>
<summary><strong>Windows Terminal</strong> &middot; color scheme fragment</summary>

<a id="user-content-install-windows-terminal"></a>

### install Windows Terminal

Windows Terminal picks up extra color schemes from fragment files. download Clawd in PowerShell:

```powershell
New-Item -ItemType Directory -Force "$env:LOCALAPPDATA\Microsoft\Windows Terminal\Fragments\huebox" | Out-Null
curl.exe -fsSL https://raw.githubusercontent.com/nikitao13/huebox/main/windows-terminal/clawd.json -o "$env:LOCALAPPDATA\Microsoft\Windows Terminal\Fragments\huebox\clawd.json"
```

restart Windows Terminal, then open **Settings → Defaults → Appearance → Color scheme** and choose **Clawd**. it colors every shell you open in Windows Terminal. a profile that has its own color scheme keeps it.

`huebox apply windows-terminal` does the same: it adds the fragment file and sets `profiles.defaults.colorScheme` to `Clawd` in `settings.json`.

#### revert

- open **Settings → Defaults → Appearance → Color scheme** and choose the scheme you had before.
- to remove Clawd completely, delete `%LOCALAPPDATA%\Microsoft\Windows Terminal\Fragments\huebox\clawd.json`.

</details>

<details>
<summary><strong>iTerm2</strong> &middot; dynamic profile</summary>

<a id="user-content-install-iterm2"></a>

### install iTerm2

iTerm2 loads extra profiles from its `DynamicProfiles` folder. download Clawd:

```sh
mkdir -p ~/Library/Application\ Support/iTerm2/DynamicProfiles
curl -fsSL https://raw.githubusercontent.com/nikitao13/huebox/main/iterm2/clawd.json \
  -o ~/Library/Application\ Support/iTerm2/DynamicProfiles/huebox.json
```

then pick it once: open **Settings → Profiles**, select **Clawd**, and choose **Other Actions → Set as Default**. the profile only sets colors; other settings, such as the font, come from your default profile.

`huebox apply iterm2` adds the same file. later huebox themes update that profile, so you don't have to pick it again.

#### revert

- open **Settings → Profiles**, select the profile you used before, and choose **Other Actions → Set as Default**.
- to remove Clawd completely, delete `~/Library/Application Support/iTerm2/DynamicProfiles/huebox.json`.

</details>

## palette

[`themes/clawd.json`](themes/clawd.json) is the source for every Clawd theme file. these swatches show its palette.

<p align="center"><sub>core</sub></p>

<p align="center">
  <img src="assets/palette.svg" width="840" alt="Clawd core palette swatches: canvas #191919, surface #1F1F1F, raised #303030, border #282828, text #EFEFEF, muted text #9C9C9C, accent #D97757, accent hover #BA5B3C">
</p>

<p align="center"><sub>syntax</sub></p>

<p align="center">
  <img src="assets/syntax.svg" width="840" alt="Clawd syntax colors: keywords #CC7BF4, functions #70B8FF, variables and types #FBAD60, strings #9BE963, numbers #5EEDED, comments #818898, additions #32D74B, removals #FF2C56">
</p>

## make it your own

your themes are built from nine colors. you don't need to fork anything.

**1. make one.** it starts with Clawd's nine colors, without Clawd's overrides:

```sh
npx @nokeeffe/huebox new harbor-night
```

add `--theme <name>` or `--palette <file>` to start from another theme or file instead. its overrides come along.

**2. edit it.** the command creates `~/.huebox/themes/harbor-night.json` and prints the full path. change the colors to whatever you like:

```json
{
  "name": "harbor-night",
  "colors": {
    "background": "#1A1B26",
    "text": "#C0CAF5",
    "accent": "#7AA2F7",
    "red": "#F7768E",
    "yellow": "#E0AF68",
    "green": "#9ECE6A",
    "cyan": "#7DCFFF",
    "blue": "#7AA2F7",
    "purple": "#9D7CD8"
  }
}
```

**3. preview it.** this opens a page with a sample chat, code, a diff and any contrast warnings, which updates when you save the file. it runs only on your computer and changes nothing. press Ctrl+C to stop it:

```sh
npx @nokeeffe/huebox preview --theme harbor-night
```

**4. apply it.** run this again after any later edit:

```sh
npx @nokeeffe/huebox apply --theme harbor-night
```

huebox works out all the other colors from the nine, and keeps the ones you type exactly as you typed them. if a color you typed is hard to read, it tells you which one and where.

each theme is one file, and `name` inside it is a lowercase slug that matches the file name. updating huebox never touches your themes, and `revert` leaves them in place. to remove one, delete its file; to share one, send the file. if a built-in theme later gets the same name, yours wins. for a palette file kept somewhere else, use `--palette <file>` in place of `--theme <name>`.

### overrides

use `overrides` to set any single color yourself. add it next to `colors`:

```json
{
  "overrides": {
    "core": { "border": "#2E303F" },
    "syntax": { "comment": "#8890B0" }
  }
}
```

| section | what it covers | keys |
| --- | --- | --- |
| `core` | surfaces, borders, secondary text, accent shades | `surface`, `raised`, `card`, `hover`, `border`, `lineNumber`, `textSecondary`, `textMuted`, `accentHover`, `accentSoft`, `accentTint` |
| `ui` | links, status colors, search highlights | `link`, `success`, `warning`, `error`, `info`, `destructive`, `search`, `searchActive` |
| `alpha` | see-through borders (`#RRGGBBAA` works here) | `border`, `cardBorder`, `borderStrong`, `cardBorderStrong` |
| `syntax` | code highlighting | `comment`, `keyword`, `function`, `variable`, `string`, `number`, `type`, `operator`, `punctuation`, `tag`, `attrName`, `regex` |
| `diff` | added, removed and unchanged lines | `added`, `removed`, `addedBg`, `removedBg`, `context`, `contextBg`, `addedLineNumberBg`, `removedLineNumberBg` |
| `shades` | lighter and darker steps of each hue, used by OpenCode and Claude Code | `gray500`; `accent100`, `accent600` to `accent900`; `red100`, `red200`, `red500` to `red900`; `yellow100`, `yellow200`, `yellow400` to `yellow900`; `green100`, `green200`, `green400` to `green900`; `cyan100` to `cyan900`; `blue100`, `blue400` to `blue900`; `purple100` to `purple900` |

the background, text and accent colors are only set in `colors`. themes are dark only, so `background` must be darker than `text`.

you can also add these, all optional:

- `displayName`: the name shown in theme pickers. defaults to your `name` in title case.
- `description`: shown on the Antigravity App plugin.
- `plugin`: `version`, `author`, `homepage`, `repository`, `license` and `tags` for that plugin.

## work on huebox itself

to change Clawd or the generator, fork and clone this repository. Clawd lives in [`themes/clawd.json`](themes/clawd.json), in the same format as your own themes (nine colors plus overrides). after editing:

```sh
npm run build   # regenerate every theme file, the readme swatches and the theme gallery
npm run check   # make sure the generated files are up to date
npm test
```

a new built-in theme is one file in `themes/`. the tests check that it is readable, and `npm run build` adds it to the gallery.

apply your build with `node bin/huebox.mjs apply`. to install by hand instead, follow the same steps as Clawd, replacing `clawd` with your `name` (for example `opencode/<name>.json` and `~/.config/opencode/themes/<name>.json`).

the build script rewrites the Claude Code, OpenCode, Antigravity CLI, Antigravity App, Codex CLI, ChatGPT desktop app, Windows Terminal, and iTerm2 themes, updates `antigravity/app/plugin.json` and the palette swatches, and tracks its outputs in `.theme-manifest.json`. if you rename the theme, files generated under the previous name are removed automatically. use `node scripts/build-theme.mjs --palette <path> --out <dir>` to build from a different palette into another folder.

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
lib/preview.mjs                the local preview page
lib/                           app support and safe config editing
tests/                         tests
package.json                   build and test scripts
.theme-manifest.json           files owned by the generator
```

to validate the Antigravity App plugin locally:

```sh
agy plugin validate --strict ./antigravity/app
```

> PowerShell files are kept in the repository for a later port and are not part of this release.

## license

[MIT](LICENSE). `codex/clawd.tmTheme` is adapted from Codex CLI's bundled theme under Apache-2.0; see [`codex/THIRD_PARTY_NOTICES.md`](codex/THIRD_PARTY_NOTICES.md).

huebox and Clawd are not affiliated with or endorsed by Anthropic, OpenAI, Google or the OpenCode project.
