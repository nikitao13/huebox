# Clawd for Codex and ChatGPT

Clawd is available for both OpenAI coding surfaces:

- **Codex CLI** — use the custom `clawd.tmTheme` file in this folder.
- **ChatGPT desktop app** (which includes Codex) — import the share theme in `clawd-theme.txt`.

## Codex CLI

1. Copy the custom theme into `$CODEX_HOME/themes` (normally `~/.codex/themes`):

   ```sh
   mkdir -p ~/.codex/themes
   curl -fsSL https://raw.githubusercontent.com/nikitao13/clawd-theme/main/codex/clawd.tmTheme \
     -o ~/.codex/themes/clawd.tmTheme
   ```

2. In Codex CLI, run `/theme` and select **clawd**. You can also make it the default in `~/.codex/config.toml`:

   ```toml
   [tui]
   theme = "clawd"
   ```

### Revert

- Run `/theme` and choose a bundled theme (for example `catppuccin-mocha` or `ada`).
- To return to the automatic default, remove `theme = "clawd"` from the `[tui]` section in `~/.codex/config.toml`. Codex CLI then uses its adaptive default (Catppuccin Mocha on dark terminals, Catppuccin Latte on light terminals).
- To remove the theme completely, delete `~/.codex/themes/clawd.tmTheme`.

## ChatGPT desktop app

The app's custom appearance is an in-app theme, not a file drop-in. Clawd targets **dark mode** because the palette is dark-only. The app's **Codex themes** submenu lists built-in code themes only and does not read `.tmTheme` files; use the import flow below instead.

1. Open **Settings → Appearance** and make sure the app is in **Dark** mode.
2. Choose **Import theme**, paste the contents of [`clawd-theme.txt`](clawd-theme.txt), and submit.
3. The app applies the custom colors immediately.

The app controls the chrome colors (background, foreground, accent, diff colors, fonts). Syntax highlighting in code blocks is still chosen by the app's code theme selector; the share string uses `codex` as its code theme id.

### Revert

Open **Settings → Appearance** and select a built-in base preset to replace the custom colors. If you want to remove the custom theme configuration directly, remove the `[desktop.appearanceDarkChromeTheme]` tables and `appearanceDarkCodeThemeId` from `~/.codex/config.toml` and restart the app.

## Files

| File | Purpose |
| --- | --- |
| `clawd.tmTheme` | Custom theme for Codex CLI |
| `clawd-theme.txt` | Share theme for the ChatGPT desktop app |
| `THIRD_PARTY_NOTICES.md` | Attribution for the Codex theme template |
| `LICENSE-APACHE-2.0` | License for the adapted Codex theme template |
