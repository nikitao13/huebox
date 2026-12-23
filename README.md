<p align="center">
  <img src="assets/huebox.svg" width="112" height="112" alt="huebox logo">
</p>

<h1 align="center">huebox</h1>

<p align="center">
  a tiny theme factory: one palette, every platform.<br>
  default preset <strong>Clawd</strong>: a warm charcoal-and-clay dark theme for OpenCode, Antigravity CLI, Antigravity App, Codex CLI, and the ChatGPT desktop app.
</p>

<p align="center">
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

click a platform below to expand its steps.

<details>
<summary><strong>OpenCode</strong> &middot; global theme file</summary>

<a id="user-content-install-opencode"></a>

### install OpenCode

OpenCode themes are JSON files in your global themes folder. download Clawd:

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

restart OpenCode, then run `/themes` and select **clawd**. to make it the default, set `theme.name` to `clawd` in `~/.config/opencode/cli.json`:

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

import Clawd directly from GitHub. run this inside Antigravity CLI:

```text
/theme import https://github.com/nikitao13/huebox/blob/main/antigravity/cli/clawd.json
```

importing writes the theme to `~/.gemini/antigravity-cli/themes/clawd.json` and activates it. use `/theme` to switch to another scheme or `/theme clawd` to come back. to make it the default, set `colorScheme` in `~/.gemini/antigravity-cli/settings.json`:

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

install the plugin from a local clone of this repository:

```sh
git clone https://github.com/nikitao13/huebox.git
agy plugin install ./huebox/antigravity/app
```

then open **Settings → Appearance → Preset**, select **Clawd**, and click **Apply**. you can also open the plugin card with [customization://clawd-theme](customization://clawd-theme) and click **Apply** there.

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

then run `/theme` inside Codex CLI and select **clawd**. it appears in the Codex CLI picker as `clawd (custom)`. to make it the default, add this to `~/.codex/config.toml`:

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

this themes the app chrome (background, foreground, accent, diff colors, and fonts). syntax highlighting in code blocks stays controlled by the app's code theme selector. the app's **Codex themes** submenu lists built-in code themes only and does not read `.tmTheme` files, so Clawd will not appear there; use the import flow above.

#### revert

open **Settings → Appearance**, select a built-in base preset (or the **Default** appearance), and apply it. this replaces the custom theme without changing your other settings. for manual cleanup, remove the `[desktop.appearanceDarkChromeTheme]` tables and `appearanceDarkCodeThemeId` from `~/.codex/config.toml`, then restart the app.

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

5. **install your theme** using the same steps as Clawd, replacing `clawd` with your `name` (for example `opencode/<name>.json` and `~/.config/opencode/themes/<name>.json`).

the build script rewrites the OpenCode, Antigravity CLI, Antigravity App, Codex CLI, and ChatGPT desktop app themes, updates `antigravity/app/plugin.json` and the palette swatches, and tracks its outputs in `.theme-manifest.json`. if you rename the theme, files generated under the previous name are removed automatically. use `node scripts/build-theme.mjs --palette <path> --out <dir>` to build from a different palette into another folder.

## repository layout

```text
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
tests/build-theme.test.mjs     generator tests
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
