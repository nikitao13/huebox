<p align="center">
  <img src="assets/huebox.svg" width="112" height="112" alt="huebox logo">
</p>

<h1 align="center">huebox</h1>

<p align="center">
  a tiny theme factory: one palette, every platform.<br>
  default preset <strong>Clawd</strong>: a warm charcoal-and-clay dark theme for Claude Code, OpenCode, Antigravity CLI, Antigravity App, Codex CLI, and the ChatGPT desktop app.
</p>

<p align="center">
  <a href="#user-content-install-claude-code"><img src="https://img.shields.io/badge/Claude_Code-install-D97757?style=flat-square&amp;labelColor=1F1F1F" alt="install Clawd for Claude Code"></a>
  <a href="#user-content-install-opencode"><img src="https://img.shields.io/badge/OpenCode-install-CC7BF4?style=flat-square&amp;labelColor=1F1F1F" alt="install Clawd for OpenCode"></a>
  <a href="#user-content-install-antigravity-cli"><img src="https://img.shields.io/badge/Antigravity_CLI-install-70B8FF?style=flat-square&amp;labelColor=1F1F1F" alt="install Clawd for Antigravity CLI"></a>
  <a href="#user-content-install-antigravity-app"><img src="https://img.shields.io/badge/Antigravity_App-install-FBAD60?style=flat-square&amp;labelColor=1F1F1F" alt="install Clawd for Antigravity App"></a>
  <a href="#user-content-install-codex-cli"><img src="https://img.shields.io/badge/Codex_CLI-install-9BE963?style=flat-square&amp;labelColor=1F1F1F" alt="install Clawd for Codex CLI"></a>
  <a href="#user-content-install-chatgpt-desktop-app"><img src="https://img.shields.io/badge/ChatGPT_app-install-5EEDED?style=flat-square&amp;labelColor=1F1F1F" alt="install Clawd for the ChatGPT desktop app"></a>
</p>

<p align="center"><sub>pick your platform to jump straight to its install steps.</sub></p>

---

huebox is a tiny theme factory: [`palette.json`](palette.json) holds one palette, and `scripts/build-theme.mjs` generates every supported theme from it. the default preset is Clawd, matched to Claude Desktop's dark palette: neutral charcoal surfaces, off-white text, a clay accent, and syntax colors that stay readable without shouting. [make it your own](#make-it-your-own) by editing the palette and rebuilding.

## install

with [Node.js](https://nodejs.org) 18 or newer, one command themes every supported app it finds:

```sh
npx github:nikitao13/huebox apply
```

| command | what it does |
| --- | --- |
| `huebox apply` | themes every supported app it finds |
| `huebox apply <app>` | themes just that app, for example `huebox apply claude` |
| `huebox apply --palette mine.json` | applies [your own palette](#make-it-your-own), no fork needed |
| `huebox status` | shows which apps are using a huebox theme |
| `huebox revert` | puts everything back |
| `huebox revert <app>` | puts just that app back |

type `npx github:nikitao13/huebox` wherever the table says `huebox`. for `<app>`, use one or more of these names, separated by spaces:

| name | app |
| --- | --- |
| `claude` | Claude Code |
| `opencode` | OpenCode |
| `codex` | Codex CLI |
| `antigravity` | Antigravity CLI and Antigravity App, whichever you have (`antigravity-cli` or `antigravity-app` for just one) |
| `chatgpt` | ChatGPT desktop app. this copies the import text for you to paste in, so it only runs when you name it |

add `--dry-run` to `apply` or `revert` to see what would change first.

huebox changes only the theme setting in each config file and keeps your comments and other settings. to make `revert` possible, it saves a copy of the files it changes in `~/.huebox/state.json`. that copy stays on your computer and is removed when you revert. if you pick another theme yourself later, `revert` leaves your choice alone.

### install by hand

click a platform below to expand its steps.

> **dark-only for now.** Clawd is made for dark backgrounds. on a light terminal, Claude Code and Codex CLI can be hard to read, because their themes don't change the terminal background.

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

## palette

`palette.json` is the source of truth for every platform. these swatches show the default Clawd palette.

<p align="center"><sub>core</sub></p>

<p align="center">
  <img src="assets/palette.svg" width="840" alt="Clawd core palette swatches: canvas #191919, surface #1F1F1F, raised #303030, border #282828, text #EFEFEF, muted text #9C9C9C, accent #D97757, accent hover #BA5B3C">
</p>

<p align="center"><sub>syntax</sub></p>

<p align="center">
  <img src="assets/syntax.svg" width="840" alt="Clawd syntax colors: keywords #CC7BF4, functions #70B8FF, variables and types #FBAD60, strings #9BE963, numbers #5EEDED, comments #818898, additions #32D74B, removals #FF2C56">
</p>

## make it your own

huebox ships with Clawd as its default theme, but everything is generated from `palette.json`. fork the repo, change the palette, and rebuild to create your own theme for the same platforms.

requires Node.js 18 or newer.

1. **fork and clone** this repository.
2. **edit [`palette.json`](palette.json):**
   - `name` — lowercase slug used in file names, picker IDs, and commands (for example `midnight-owl`).
   - `displayName` — label shown in theme pickers and plugin listings.
   - `description` — description shown on the Antigravity App plugin.
   - `core`, `ui`, `alpha`, `syntax`, and `diff` — the main colors shared across every platform.
   - `opencode.hueExtras` — extra shade values used by the OpenCode theme ramps.
   - `plugin` — version, author, links, license, and tags for the Antigravity App plugin.
3. **regenerate every theme file** (and the readme swatch strips):

   ```sh
   npm run build
   ```

4. **check and test:**

   ```sh
   npm run check
   npm test
   ```

5. **apply your theme** to your apps:

   ```sh
   node bin/huebox.mjs apply
   ```

   to install it by hand instead, follow the same steps as Clawd, replacing `clawd` with your `name` (for example `opencode/<name>.json` and `~/.config/opencode/themes/<name>.json`).

only want the theme for yourself? you don't need a fork: save a copy of `palette.json`, edit it, and run `npx github:nikitao13/huebox apply --palette my-palette.json`.

the build script rewrites the Claude Code, OpenCode, Antigravity CLI, Antigravity App, Codex CLI, and ChatGPT desktop app themes, updates `antigravity/app/plugin.json` and the palette swatches, and tracks its outputs in `.theme-manifest.json`. if you rename the theme, files generated under the previous name are removed automatically. use `node scripts/build-theme.mjs --palette <path> --out <dir>` to build from a different palette into another folder.

## repository layout

```text
claude/clawd.json              Claude Code theme
opencode/clawd.json            OpenCode theme
antigravity/cli/clawd.json     Antigravity CLI native theme
antigravity/app/               Antigravity App plugin (theme + logo)
codex/clawd.tmTheme            Codex CLI theme
codex/clawd-theme.txt          ChatGPT desktop app share theme
assets/huebox.svg              huebox logo
assets/palette.svg             core palette swatch strip
assets/syntax.svg              syntax color swatch strip
palette.json                   source palette (edit this)
scripts/build-theme.mjs        theme generator
bin/huebox.mjs                 apply, revert, and status command
lib/                           app support and safe config editing
tests/                         tests
package.json                   build and test scripts
.theme-manifest.json           files owned by the generator
```

to validate the Antigravity App plugin locally:

```sh
agy plugin validate --strict ./antigravity/app
```

> Windows Terminal, iTerm2, and PowerShell files are kept in the repository for a later port and are not part of this release.

## license

[MIT](LICENSE). `codex/clawd.tmTheme` is adapted from Codex CLI's bundled theme under Apache-2.0; see [`codex/THIRD_PARTY_NOTICES.md`](codex/THIRD_PARTY_NOTICES.md).
