<p align="center">
  <img src="assets/logo.svg" width="112" height="112" alt="Clawd logo">
</p>

<h1 align="center">Clawd</h1>

<p align="center">A warm charcoal-and-clay dark theme for OpenCode, Antigravity CLI, and Antigravity App.</p>

Clawd is matched to Claude Desktop's dark palette: neutral charcoal surfaces, off-white text, a clay accent, and syntax colors that stay readable without shouting.

## Install

### OpenCode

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

### Antigravity CLI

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

### Antigravity App

Install the plugin from a local clone of this repository:

```sh
git clone https://github.com/nikitao13/clawd-theme.git
agy plugin install ./clawd-theme/antigravity/app
```

Then open **Settings → Appearance → Preset**, select **Clawd**, and click **Apply**. You can also open the plugin card with [customization://clawd-theme](customization://clawd-theme) and click **Apply** there.

Once the plugin is listed in the Antigravity Marketplace, you'll also be able to install it from **Plugins → Marketplace** inside the app.

## Palette

`palette.json` is the source of truth for every platform.

| Role | Hex |
| --- | --- |
| Canvas | `#191919` |
| Surface | `#1F1F1F` |
| Raised | `#303030` |
| Border | `#282828` |
| Text | `#EFEFEF` |
| Muted text | `#9C9C9C` |
| Accent (clay) | `#D97757` |
| Accent hover | `#BA5B3C` |

Syntax colors: keywords `#CC7BF4`, functions `#70B8FF`, variables and types `#FBAD60`, strings `#9BE963`, numbers `#5EEDED`, comments `#818898`, additions `#32D74B`, removals `#FF2C56`.

## Repository layout

```text
opencode/clawd.json            OpenCode theme
antigravity/cli/clawd.json     Antigravity CLI native theme
antigravity/app/               Antigravity App plugin (theme + logo)
assets/logo.svg                Clawd logo
palette.json                   Source palette
```

To validate the Antigravity App plugin locally:

```sh
agy plugin validate --strict ./antigravity/app
```

Windows Terminal, iTerm2, and PowerShell files are kept in the repository for a later port and are not part of this release.

## License

[MIT](LICENSE)
