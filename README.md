<p align="center">
  <img src="assets/huebox.svg" width="112" height="112" alt="huebox logo">
</p>

<h1 align="center">huebox</h1>

<p align="center">
  one theme for all your terminals, VS Code and AI coding apps.
</p>

<p align="center">
  Claude Code &middot; OpenCode &middot; Codex CLI &middot; Antigravity &middot; Pi &middot; ChatGPT desktop &middot; VS Code &middot; Windows Terminal &middot; iTerm2 &middot; Ghostty &middot; PowerShell
</p>

---

you have five terminals open and every one looks different. huebox makes them match, along with VS Code:

```sh
npx @nokeeffe/huebox
```

that opens a list of themes. move with the arrow keys to see each one, press enter to use it in every supported app you have, or esc to leave everything as it was. it needs [Node.js](https://nodejs.org) 22 or newer and has no dependencies.

to keep it around, install it and type `huebox` from then on:

```sh
npm install -g @nokeeffe/huebox
```

changed your mind? `huebox revert` puts back the theme you had before.

## themes

<p align="center">
  <img src="assets/themes.svg" width="840" alt="the built-in huebox themes, each with a code and diff sample and its colors: Clawd, Arcade, Aubergine, Ember, Fathom, Graphite, Inkwell, Overcast, Rosewood, Understory">
</p>

every built-in theme is checked for contrast, so text, comments and diffs stay readable. already know which one you want?

```sh
huebox fathom                 # everywhere
huebox fathom claude codex    # just in these apps
huebox preview fathom         # look at it in your browser first
```

none of them right? [make your own](#make-your-own) from nine colors.

> **dark only, for now.** on a light terminal, Claude Code, Codex CLI and Pi can be hard to read, because their themes don't change the terminal background. theming the terminal too completes the look: Windows Terminal, iTerm2, Ghostty, or VS Code for the one inside it.
>
> **one theme for light mode and one for dark?** in Ghostty, Pi and Windows Terminal, huebox replaces only the dark one and leaves your light theme alone.

## apps

| app | name | when you see a new theme |
| --- | --- | --- |
| Claude Code | `claude` | open sessions change by themselves, after one restart the first time |
| Antigravity CLI | `antigravity-cli` | open windows change by themselves, after one restart the first time. code colors may need another |
| Antigravity App | `antigravity-app` | after you pick it once in **Settings → Appearance → Preset** |
| OpenCode v2 | `opencode` | after a restart, or right away for [installed themes](#switch-themes-inside-your-apps) |
| Codex CLI | `codex` | after a restart |
| Pi | `pi` | after a restart or `/reload` the first time; after that open sessions change by themselves |
| VS Code | `vscode` | open windows change by themselves |
| Windows Terminal | `windows-terminal` | in a new tab. this colors every shell you open there, apart from profiles with a color scheme of their own |
| iTerm2 | `iterm2` | after you [choose the profile](docs/install-by-hand.md#user-content-install-iterm2) once in iTerm2 |
| Ghostty | `ghostty` | after you reload it with Cmd+Shift+, (Ctrl+Shift+, on Linux) |
| PowerShell | `powershell` | in a new window. it colors the line you type, in Windows PowerShell and PowerShell 7 |
| ChatGPT desktop | `chatgpt` | after you paste it in. huebox copies the import text for you, so this only runs when you name it |

**VS Code:** huebox adds a small extension by itself, only a theme and no code. it colors the editor, its panels and its terminal, in the default profile only.

**PowerShell:** applying a theme adds a marked block at the end of your profile, which `huebox revert` removes. it is tested on Windows, in Windows PowerShell 5.1 and PowerShell 7. where Windows is set not to run profiles, huebox leaves it alone and tells you the command that allows it.

**Ghostty:** for macOS and Linux. huebox adds a theme file and sets `theme` in your Ghostty config. colors you set in that config yourself win over the theme, and huebox names them. it has not been tried in a running Ghostty yet.

**Pi:** huebox writes a custom Pi theme and sets `theme` in Pi's settings, so Pi uses huebox's text, panel, diff and syntax colors instead of deriving them from the terminal. restart Pi or run `/reload` once; after that open sessions change by themselves. if you set `PI_CODING_AGENT_DIR`, huebox writes there instead of `~/.pi/agent`.

**Claude desktop app:** applying a theme also adds a small [mod](https://code.claude.com/docs/en/plugins/mods/overview) in `~/.claude/skills/huebox-theme`, which colors the app's Code tab with `$.theme.set`. it needs Claude Code 2.1.324 or later there. the colors show once a session is running, so a new chat changes after you send your first message. a chat that is already open can keep the colors it has, so start a new one to see a change. ordinary chats and permission prompts keep the app's own look, and picking a theme with `/theme` changes Claude Code in the terminal only. while the mod is there, it covers the app's Appearance settings in the Code tab; `huebox revert claude` gives them back in new chats. if a new chat still has the colors, open **Settings** from the Code tab, search for `code appearance` and select **Remove colors**. another mod that sets a theme competes with this one, and an organization's settings can block it. if you set `CLAUDE_CONFIG_DIR` only in your terminal, the app won't see the mod.

`antigravity` means both the CLI and the app. prefer to do it yourself? see [install by hand](docs/install-by-hand.md).

## commands

| command | what it does |
| --- | --- |
| `huebox` | opens the list of themes |
| `huebox <theme> [apps]` | uses that theme, everywhere or just in those apps |
| `huebox apply [apps]` | puts the theme you're using in apps that don't have it yet, and picks up your edits |
| `huebox install <themes>` | adds themes to [switch between inside your apps](#switch-themes-inside-your-apps) |
| `huebox revert [apps]` | puts your apps back as they were |
| `huebox status` | shows which apps are using a huebox theme |
| `huebox list` | shows the themes you can use |
| `huebox preview [theme]` | shows a theme in your browser, where you can [change it](#make-your-own) and apply it |
| `huebox new <name>` | makes [a theme of your own](#make-your-own) |

add `--dry-run` to `apply`, `install` or `revert` to see what would change first. `huebox --help` has the rest.

### switch themes inside your apps

to have several themes in each app's own menu, install them. this keeps the one you're using:

```sh
huebox install --all
huebox install fathom ember opencode    # or just some, or just in some apps
```

| app | where to switch |
| --- | --- |
| Claude Code, Codex CLI, Antigravity CLI | `/theme` |
| OpenCode | `/themes` |
| Pi | `/settings` (restart Pi or run `/reload` once after installing) |
| Antigravity App | **Settings → Appearance → Preset** |
| Windows Terminal | **Settings → Defaults → Appearance → Color scheme** |
| Ghostty | set `theme = <name>` in your Ghostty config, then reload with Cmd+Shift+, (Ctrl+Shift+, on Linux) |

if they aren't listed yet, restart the app once. VS Code, iTerm2, PowerShell and the ChatGPT app take one theme at a time. run it again after you make or edit a theme.

## what huebox changes

in most apps, huebox adds a theme file and changes one setting: the theme. in VS Code it changes two, the list of extensions and the theme, and in PowerShell it only adds its block to the profile. your comments and other settings stay as they are.

to make `revert` possible it remembers the old setting in `~/.huebox/state.json`, not the rest of your config file. if it gets interrupted, the next run undoes the half-finished change first. if you pick another theme yourself later, `revert` leaves your choice alone. nothing is sent anywhere, and the page `huebox preview` opens is served by your own computer and can't be reached from another one.

## make your own

your themes are built from nine colors. you don't need to fork anything. the quickest way is in your browser:

```sh
huebox preview fathom
```

change any color on the page and see it at once, in a sample chat, code and a diff, with any contrast warnings. **Save** writes your theme; a built-in one is saved as a new theme of yours. **Apply to my apps** does what `huebox apply` does, for every app it finds, and **Revert my apps** what `huebox revert` does. press Ctrl+C in the terminal to stop it.

you can also edit the file yourself:

**1. make one.** it starts with the colors of Clawd, the default theme:

```sh
huebox new harbor-night
```

add `--theme <name>` or `--palette <file>` to start from another theme or file instead.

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

**3. preview it.** the page from above updates when you save the file:

```sh
huebox preview harbor-night
```

**4. use it.** run this again after any later edit:

```sh
huebox harbor-night
```

huebox works out all the other colors from the nine, and keeps the ones you type exactly as you typed them. if a color is hard to read, it tells you which one and where.

each theme is one file, and `name` inside it matches the file name. updating huebox never touches your themes, and `revert` leaves them in place. to share one, send the file; whoever gets it can use it with `huebox apply --palette <file>`. if a built-in theme later gets the same name, yours wins.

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

text in these cannot contain control characters, line breaks included.

## work on huebox itself

see [docs/developing.md](docs/developing.md) for the build, the tests and what is where.

## license

[MIT](LICENSE). `codex/clawd.tmTheme` is adapted from Codex CLI's bundled theme under Apache-2.0; see [`codex/THIRD_PARTY_NOTICES.md`](codex/THIRD_PARTY_NOTICES.md).

huebox and Clawd are not affiliated with or endorsed by Anthropic, OpenAI, Google or the OpenCode project.
