# install by hand

[`npx @nokeeffe/huebox`](../README.md) does all of this for you. these are the steps to add a theme yourself, without huebox. they install Clawd; for another theme, replace `clawd` with its name in `themes/`.

> **already have a config file?** the settings shown below go *into* your existing file. add the setting next to what's there rather than replacing the file or pasting a second copy of the same section.

click an app to expand its steps.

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

#### the Claude desktop app

the Code tab of the desktop app doesn't read theme files, so a small mod colors it instead. it needs Claude Code 2.1.324 or later in the app. put its three files in `~/.claude/skills/huebox-theme`:

```sh
mod=~/.claude/skills/huebox-theme
raw=https://raw.githubusercontent.com/nikitao13/huebox/main/claude/desktop
mkdir -p "$mod/.claude-plugin" "$mod/hooks"
curl -fsSL "$raw/hooks.json" -o "$mod/hooks/hooks.json"
curl -fsSL "$raw/clawd.js" -o "$mod/hooks/register.js"
curl -fsSL "$raw/plugin.json" -o "$mod/.claude-plugin/plugin.json"
```

on Windows in PowerShell:

```powershell
$mod = "$HOME\.claude\skills\huebox-theme"
$raw = "https://raw.githubusercontent.com/nikitao13/huebox/main/claude/desktop"
New-Item -ItemType Directory -Force "$mod\.claude-plugin", "$mod\hooks" | Out-Null
curl.exe -fsSL "$raw/hooks.json" -o "$mod\hooks\hooks.json"
curl.exe -fsSL "$raw/clawd.js" -o "$mod\hooks\register.js"
curl.exe -fsSL "$raw/plugin.json" -o "$mod\.claude-plugin\plugin.json"
```

then open a new session in the app's Code tab.

#### revert

- run `/theme` and choose a built-in theme.
- to remove Clawd completely, delete `~/.claude/themes/clawd.json`.
- to give the desktop app its own look back, delete the `~/.claude/skills/huebox-theme` folder. chats already open keep the colors; new ones have the app's own. if a new chat still has them, open **Settings** from the Code tab, search for `code appearance` and select **Remove colors**.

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
<summary><strong>Pi</strong> &middot; custom theme file</summary>

<a id="user-content-install-pi"></a>

### install Pi

Pi loads custom themes from `<agent-dir>/themes`, normally `~/.pi/agent/themes`. download Clawd:

```sh
mkdir -p ~/.pi/agent/themes
curl -fsSL https://raw.githubusercontent.com/nikitao13/huebox/main/pi/clawd.json \
  -o ~/.pi/agent/themes/clawd.json
```

on Windows in PowerShell:

```powershell
New-Item -ItemType Directory -Force "$HOME\.pi\agent\themes" | Out-Null
curl.exe -fsSL https://raw.githubusercontent.com/nikitao13/huebox/main/pi/clawd.json -o "$HOME\.pi\agent\themes\clawd.json"
```

then run `/reload` inside Pi, open `/settings`, and select **clawd** as the theme. to make it the default, set `theme` in `~/.pi/agent/settings.json`. if the file already has other settings, add only the `theme` line:

```json
{
  "theme": "clawd"
}
```

if it names a pair such as `"light/dark"`, change only the name after the slash.

Pi themes color the interface, panels, diffs, syntax highlighting and HTML exports; the terminal background stays the terminal's own. if `PI_CODING_AGENT_DIR` is set, use that folder instead of `~/.pi/agent`.

#### revert

- open `/settings` and choose `system` to follow your terminal again, or `dark` or `light`.
- if Pi is open and keeps the old colors, run `/reload` or restart it.
- to remove Clawd completely, delete `~/.pi/agent/themes/clawd.json`.

</details>

<details>
<summary><strong>ChatGPT desktop app</strong> &middot; dark-only appearance import</summary>

<a id="user-content-install-chatgpt-desktop-app"></a>

### install ChatGPT desktop app

the ChatGPT desktop app includes Codex, but it uses its own Appearance theme rather than a `.tmTheme` file. Clawd is **dark-only** here.

1. open **Settings → Appearance** and switch to **Dark**.
2. choose **Import theme** and paste the contents of [`codex/clawd-theme.txt`](../codex/clawd-theme.txt).
3. submit the import.

this themes the app chrome (background, foreground, accent, and diff colors); it doesn't set any fonts. importing also switches the app's dark code theme to **Codex**; pick another one afterwards if you prefer different syntax highlighting. the app's **Codex themes** submenu lists built-in code themes only and does not read `.tmTheme` files, so Clawd will not appear there; use the import flow above.

#### revert

open **Settings → Appearance** and select a built-in base preset. this replaces the custom theme and also sets the matching code theme. for manual cleanup, remove the `[desktop.appearanceDarkChromeTheme]` tables and `appearanceDarkCodeThemeId` from `~/.codex/config.toml`, then restart the app.

</details>

<details>
<summary><strong>VS Code</strong> &middot; theme extension</summary>

<a id="user-content-install-vs-code"></a>

### install VS Code

the theme is a small extension: two files, and no code. put them in a folder you will keep, since VS Code loads the theme from there:

```sh
dir=~/huebox-theme
raw=https://raw.githubusercontent.com/nikitao13/huebox/main/vscode
mkdir -p "$dir/themes"
curl -fsSL "$raw/package.json" -o "$dir/package.json"
curl -fsSL "$raw/clawd-color-theme.json" -o "$dir/themes/huebox-color-theme.json"
```

on Windows in PowerShell:

```powershell
$dir = "$HOME\huebox-theme"
$raw = "https://raw.githubusercontent.com/nikitao13/huebox/main/vscode"
New-Item -ItemType Directory -Force "$dir\themes" | Out-Null
curl.exe -fsSL "$raw/package.json" -o "$dir\package.json"
curl.exe -fsSL "$raw/clawd-color-theme.json" -o "$dir\themes\huebox-color-theme.json"
```

then, in VS Code, open the Command Palette, run **Developer: Install Extension from Location...** and choose that folder. run **Preferences: Color Theme** and choose **huebox**. copying the folder into `~/.vscode/extensions` is not enough: VS Code only loads what is in its list of extensions, which the command adds it to.

only the profile you are in gets the extension.

#### revert

- run **Preferences: Color Theme** and choose the theme you had before.
- to remove Clawd completely, uninstall **huebox** in the Extensions view and delete the `huebox-theme` folder.

</details>

<details>
<summary><strong>PowerShell</strong> &middot; colors in your profile</summary>

<a id="user-content-install-powershell"></a>

### install PowerShell

this colors the line you type. download Clawd next to your profile:

```powershell
New-Item -ItemType Directory -Force (Split-Path $PROFILE) | Out-Null
Invoke-WebRequest -UseBasicParsing https://raw.githubusercontent.com/nikitao13/huebox/main/powershell/clawd.ps1 -OutFile (Join-Path (Split-Path $PROFILE) 'huebox-clawd.ps1')
```

then open your profile in an editor (on Windows, `notepad $PROFILE`) and add this line at the end:

```powershell
. (Join-Path (Split-Path $PROFILE) 'huebox-clawd.ps1')
```

open a new window to see it. if PowerShell says that running scripts is disabled, allow your own with `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. Windows PowerShell and PowerShell 7 have a profile each, so do this in both if you use both.

`huebox apply powershell` writes the colors into the profile itself, between two marker lines.

#### revert

- remove that line from your profile and delete `huebox-clawd.ps1` beside it.
- open a new window.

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

restart Windows Terminal, then open **Settings → Defaults → Appearance → Color scheme** and choose **Clawd**. it colors every shell you open in Windows Terminal. a profile that has its own color scheme keeps it. if you have one scheme for light mode and one for dark, change only the `dark` one, in `settings.json`.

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

<details>
<summary><strong>Ghostty</strong> &middot; theme file</summary>

<a id="user-content-install-ghostty"></a>

### install Ghostty

for macOS and Linux. these steps have not been tried in a running Ghostty yet. Ghostty loads themes from `~/.config/ghostty/themes`. download Clawd:

```sh
mkdir -p ~/.config/ghostty/themes
curl -fsSL https://raw.githubusercontent.com/nikitao13/huebox/main/ghostty/clawd \
  -o ~/.config/ghostty/themes/clawd
```

then add this line to your Ghostty config, usually `~/.config/ghostty/config`. if you already have a `theme` line, change that one instead. in a pair such as `theme = light:Rose Pine Dawn,dark:Rose Pine`, change only the name after `dark:`:

```text
theme = clawd
```

reload Ghostty with Cmd+Shift+, on macOS or Ctrl+Shift+, on Linux. colors you set in your config yourself win over the theme.

Ghostty can read more than one config file, and later ones win: `~/.config/ghostty/config`, then `config.ghostty` beside it (1.3.0 and later), then on macOS `config` and `config.ghostty` in `~/Library/Application Support/com.mitchellh.ghostty`. files named by `config-file` lines come after all of these.

`huebox apply ghostty` does this for you: it writes the theme to `~/.config/ghostty/themes/huebox` and sets `theme = huebox` in your config.

#### revert

- if you used huebox, run `huebox revert ghostty`.
- otherwise, remove `theme = clawd` or put your old `theme` line back.
- reload Ghostty.
- to remove Clawd completely, delete `~/.config/ghostty/themes/clawd`.

</details>
