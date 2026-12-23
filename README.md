<p align="center">
  <img src="assets/logo.svg" width="112" height="112" alt="Clawd logo">
</p>

<h1 align="center">Clawd</h1>

<p align="center">
  A warm charcoal-and-clay dark theme for OpenCode, Antigravity CLI,<br>
  Antigravity App, Codex CLI, and the ChatGPT desktop app.
</p>

<p align="center">
  <a href="#user-content-install-opencode"><img src="https://img.shields.io/badge/OpenCode-Install-D97757?style=flat-square&amp;labelColor=1F1F1F" alt="Install Clawd for OpenCode"></a>
  <a href="#user-content-install-antigravity-cli"><img src="https://img.shields.io/badge/Antigravity_CLI-Install-D97757?style=flat-square&amp;labelColor=1F1F1F" alt="Install Clawd for Antigravity CLI"></a>
  <a href="#user-content-install-antigravity-app"><img src="https://img.shields.io/badge/Antigravity_App-Install-D97757?style=flat-square&amp;labelColor=1F1F1F" alt="Install Clawd for Antigravity App"></a>
  <a href="#user-content-install-codex-cli"><img src="https://img.shields.io/badge/Codex_CLI-Install-D97757?style=flat-square&amp;labelColor=1F1F1F" alt="Install Clawd for Codex CLI"></a>
  <a href="#user-content-install-chatgpt-desktop-app"><img src="https://img.shields.io/badge/ChatGPT_app-Install-D97757?style=flat-square&amp;labelColor=1F1F1F" alt="Install Clawd for the ChatGPT desktop app"></a>
</p>

<p align="center"><sub>Pick your platform to jump straight to its install steps.</sub></p>

---

Clawd is the default theme, matched to Claude Desktop's dark palette: neutral charcoal surfaces, off-white text, a clay accent, and syntax colors that stay readable without shouting. Every theme file is generated from [`palette.json`](palette.json) — [make it your own](#make-it-your-own) by editing the palette and rebuilding.

## Install

Click a platform below to expand its steps.

<details>
<summary><strong>OpenCode</strong> &middot; global theme file</summary>

<a id="user-content-install-opencode"></a>

### Install OpenCode

OpenCode themes are JSON files in your global themes folder. Download Clawd:

```sh
mkdir -p ~/.config/opencode/themes
curl -fsSL https://raw.githubusercontent.com/nikitao13/clawd-theme/main/opencode/clawd.json \
  -o ~/.config/opencode/themes/clawd.json
```

On Windows in PowerShell:

```powershell
New-Item -ItemType Directory -Force "$HOME\.config\opencode\themes" | Out-Null
curl.exe -fsSL https://raw.githubusercontent.com/nikitao13/clawd-theme/main/opencode/clawd.json -o "$HOME\.config\opencode\themes\clawd.json"
```

Restart OpenCode, then run `/themes` and select **clawd**. To make it the default, set `theme.name` to `clawd` in `~/.config/opencode/cli.json`:

```json
{
  "$schema": "https://opencode.ai/v2/cli.json",
  "theme": {
    "name": "clawd"
  }
}
```

#### Revert

- Run `/themes` and select **opencode** to return to the OpenCode default.
- If you changed `theme.name` in `~/.config/opencode/cli.json`, set it back to `opencode` or remove the `theme` block.
- To remove Clawd completely, delete `~/.config/opencode/themes/clawd.json`.

</details>

<details>
<summary><strong>Antigravity CLI</strong> &middot; import from GitHub</summary>

<a id="user-content-install-antigravity-cli"></a>

### Install Antigravity CLI

Import Clawd directly from GitHub. Run this inside Antigravity CLI:

```text
/theme import https://github.com/nikitao13/clawd-theme/blob/main/antigravity/cli/clawd.json
```

Importing writes the theme to `~/.gemini/antigravity-cli/themes/clawd.json` and activates it. Use `/theme` to switch to another scheme or `/theme clawd` to come back. To make it the default, set `colorScheme` in `~/.gemini/antigravity-cli/settings.json`:

```json
{
  "colorScheme": "clawd"
}
```

<details>
<summary>Manual install</summary>

Copy `antigravity/cli/clawd.json` to `~/.gemini/antigravity-cli/themes/clawd.json`, then restart Antigravity CLI or run `/theme clawd`.

</details>

#### Revert

- Run `/theme terminal` to return to Antigravity CLI's default terminal colors, or `/theme dark` to use the built-in dark scheme. Running `/theme` alone opens the picker.
- If you changed `colorScheme` in `~/.gemini/antigravity-cli/settings.json`, set it back to `terminal` or remove the line.
- To remove Clawd completely, run `/theme delete clawd` (or delete `~/.gemini/antigravity-cli/themes/clawd.json`).

</details>

<details>
<summary><strong>Antigravity App</strong> &middot; plugin from a local clone</summary>

<a id="user-content-install-antigravity-app"></a>

### Install Antigravity App

Install the plugin from a local clone of this repository:

```sh
git clone https://github.com/nikitao13/clawd-theme.git
agy plugin install ./clawd-theme/antigravity/app
```

Then open **Settings → Appearance → Preset**, select **Clawd**, and click **Apply**. You can also open the plugin card with [customization://clawd-theme](customization://clawd-theme) and click **Apply** there.

Once the plugin is listed in the Antigravity Marketplace, you'll also be able to install it from **Plugins → Marketplace** inside the app.

#### Revert

Open **Settings → Appearance → Preset**, choose **Default** (or another built-in preset), and click **Apply**. Reverting changes the preset; it does not uninstall the plugin.

</details>

<details>
<summary><strong>Codex CLI</strong> &middot; custom tmTheme file</summary>

<a id="user-content-install-codex-cli"></a>

### Install Codex CLI

Codex CLI loads custom themes from `$CODEX_HOME/themes` (normally `~/.codex/themes`). Download Clawd:

```sh
mkdir -p ~/.codex/themes
curl -fsSL https://raw.githubusercontent.com/nikitao13/clawd-theme/main/codex/clawd.tmTheme \
  -o ~/.codex/themes/clawd.tmTheme
```

Then run `/theme` inside Codex CLI and select **clawd**. It appears in the Codex CLI picker as `clawd (custom)`. To make it the default, add this to `~/.codex/config.toml`:

```toml
[tui]
theme = "clawd"
```

#### Revert

- Run `/theme` and choose a bundled theme (for example `catppuccin-mocha` or `ada`).
- To return to the automatic default, remove `theme = "clawd"` from `[tui]` in `~/.codex/config.toml`. Codex CLI then uses Catppuccin Mocha on dark terminals and Catppuccin Latte on light terminals.
- To remove Clawd completely, delete `~/.codex/themes/clawd.tmTheme`.

</details>

<details>
<summary><strong>ChatGPT desktop app</strong> &middot; dark-only appearance import</summary>

<a id="user-content-install-chatgpt-desktop-app"></a>

### Install ChatGPT desktop app

The ChatGPT desktop app includes Codex, but it uses its own Appearance theme rather than a `.tmTheme` file. Clawd is **dark-only** here.

1. Open **Settings → Appearance** and switch to **Dark**.
2. Choose **Import theme** and paste the contents of [`codex/clawd-theme.txt`](codex/clawd-theme.txt).
3. Submit the import.

This themes the app chrome (background, foreground, accent, diff colors, and fonts). Syntax highlighting in code blocks stays controlled by the app's code theme selector. The app's **Codex themes** submenu lists built-in code themes only and does not read `.tmTheme` files, so Clawd will not appear there; use the import flow above.

#### Revert

Open **Settings → Appearance**, select a built-in base preset (or the **Default** appearance), and apply it. This replaces the custom theme without changing your other settings. For manual cleanup, remove the `[desktop.appearanceDarkChromeTheme]` tables and `appearanceDarkCodeThemeId` from `~/.codex/config.toml`, then restart the app.

</details>

## Palette

`palette.json` is the source of truth for every platform. These swatches show the default Clawd palette.

<p align="center"><sub>Core</sub></p>

<p align="center">
  <img src="assets/palette.svg" width="840" alt="Clawd core palette swatches: Canvas #191919, Surface #1F1F1F, Raised #303030, Border #282828, Text #EFEFEF, Muted text #9C9C9C, Accent #D97757, Accent hover #BA5B3C">
</p>

<p align="center"><sub>Syntax</sub></p>

<p align="center">
  <img src="assets/syntax.svg" width="840" alt="Clawd syntax colors: Keywords #CC7BF4, Functions #70B8FF, Variables and types #FBAD60, Strings #9BE963, Numbers #5EEDED, Comments #818898, Additions #32D74B, Removals #FF2C56">
</p>

## Make it your own

Clawd is the default theme in this repository, but everything is generated from `palette.json`. Fork the repo, change the palette, and rebuild to create your own theme for the same platforms.

Requires Node.js 18 or newer.

1. **Fork and clone** this repository.
2. **Edit [`palette.json`](palette.json):**
   - `name` — lowercase slug used in file names, picker IDs, and commands (for example `midnight-owl`).
   - `displayName` — label shown in theme pickers and plugin listings.
   - `description` — description shown on the Antigravity App plugin.
   - `core`, `ui`, `alpha`, `syntax`, and `diff` — the main colors shared across every platform.
   - `opencode.hueExtras` — extra shade values used by the OpenCode theme ramps.
   - `plugin` — version, author, links, license, and tags for the Antigravity App plugin.
3. **Regenerate every theme file** (and the README swatch strips):

   ```sh
   npm run build
   ```

4. **Check and test:**

   ```sh
   npm run check
   npm test
   ```

5. **Install your theme** using the same steps as Clawd, replacing `clawd` with your `name` (for example `opencode/<name>.json` and `~/.config/opencode/themes/<name>.json`).

The build script rewrites the OpenCode, Antigravity CLI, Antigravity App, Codex CLI, and ChatGPT desktop app themes, updates `antigravity/app/plugin.json` and the palette swatches, and tracks its outputs in `.theme-manifest.json`. If you rename the theme, files generated under the previous name are removed automatically. Use `node scripts/build-theme.mjs --palette <path> --out <dir>` to build from a different palette into another folder.

## Repository layout

```text
opencode/clawd.json            OpenCode theme
antigravity/cli/clawd.json     Antigravity CLI native theme
antigravity/app/               Antigravity App plugin (theme + logo)
codex/clawd.tmTheme            Codex CLI theme
codex/clawd-theme.txt          ChatGPT desktop app share theme
assets/logo.svg                Clawd logo
assets/palette.svg             Core palette swatch strip
assets/syntax.svg              Syntax color swatch strip
palette.json                   Source palette (edit this)
scripts/build-theme.mjs        Theme generator
tests/build-theme.test.mjs     Generator tests
package.json                   Build and test scripts
.theme-manifest.json           Files owned by the generator
```

To validate the Antigravity App plugin locally:

```sh
agy plugin validate --strict ./antigravity/app
```

> Windows Terminal, iTerm2, and PowerShell files are kept in the repository for a later port and are not part of this release.

## License

[MIT](LICENSE). `codex/clawd.tmTheme` is adapted from Codex CLI's bundled theme under Apache-2.0; see [`codex/THIRD_PARTY_NOTICES.md`](codex/THIRD_PARTY_NOTICES.md).
