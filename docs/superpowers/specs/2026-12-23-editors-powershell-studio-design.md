# huebox: code editors, PowerShell and the theme studio

## Why

Most people who run Claude Code, OpenCode or Codex do so in the terminal of VS Code, Cursor or Windsurf, which huebox does
not touch. PowerShell's own line colors sit in the tree unfinished. And making a theme means editing JSON by hand, which
keeps out everyone who does not live in a terminal.

## What changes

1. **VS Code, Cursor and Windsurf are apps** (`vscode`, `cursor`, `windsurf`): the editor, its panels and its terminal.
2. **PowerShell is an app** (`powershell`): the colors of the line you type, in Windows PowerShell and PowerShell 7.
3. **`huebox preview` is a theme studio**: change any color and see it at once, save, start a new theme from another, apply
   and revert.

Not here: more terminals (added when someone asks), light themes and comparing dark with light, a published gallery,
editor profiles other than the default one, `huebox install` for editors.

## Code editors

### What was tested (VS Code 1.151.1 on Windows, 2026-12-23, in a throwaway home folder)

| case | result |
| --- | --- |
| extension folder added while closed, not in `extensions.json` | **never loaded** |
| folder added and listed in `extensions.json`, closed or open | loaded, in open windows too |
| theme file rewritten, theme contributed with `_watch: true` | open windows change by themselves |
| folder, entry and setting removed while open | open windows go back |
| no `extensions.json` yet | VS Code lists the folders it finds, ours included |
| `__metadata.installedTimestamp` missing from `package.json` | an open VS Code replaces our entry and drops `pinned` |

macOS and Linux paths, Cursor and Windsurf follow the same code but were not run. Windsurf became Devin Desktop on
2026-06-02 and moved to `~/.devin` and `Devin` (docs.devin.ai/desktop/devin-desktop-faq), so both places are themed.

### Approaches

- **`code --install-extension`**: official, but the command is often not on the PATH (macOS), needs a zip writer, takes
  seconds, and cannot take part in huebox's undo and recovery.
- **`workbench.colorCustomizations`**: no extension, but it puts hundreds of lines in the user's settings and collides with
  colors they set there themselves.
- **Chosen: an extension folder, its entry in `extensions.json`, and `workbench.colorTheme`.** All plain file changes, so
  dry runs, revert and crash recovery work as for every other app. The cost is relying on the entry's format, which VS Code
  has kept since 2022. `extensions.json` is never created: without it VS Code finds the folder by itself, and creating it
  would hide the user's other extensions.

### Decisions

- One fixed theme id, `huebox`, whose file is rewritten, so open windows follow. One theme at a time (`holdsOne`).
- The entry and the manifest are marked `pinned`, so VS Code never updates the extension from the marketplace, where anyone
  could publish something under the same name, and `isMachineScoped`, so settings sync does not look for it elsewhere.
- With `window.autoDetectColorScheme` on, `workbench.colorTheme` is not what decides, so a note says what to do. Revert
  names a preferred light or dark theme that still says `huebox`, and does not change it.
- What only huebox sets is never put back, even with no record of it (Settings Sync, a deleted `~/.huebox`): revert
  removes it.
- An extension folder of ours that is a link or junction is someone's own: apply refuses, and revert leaves it.
- A theme applied again replaces a setting where it is, unless it can be undone exactly, so the record of the change never
  holds the user's lines around it.

## PowerShell

- A marked block at the end of `$PROFILE` holds one guarded `Set-PSReadLineOption -Colors`. Inline, not a sourced file: it
  is plain ASCII whatever the home folder is called, and keeps working if `~/.huebox` is deleted. At the end, so it wins.
- huebox asks each PowerShell where its profile is and whether it may run one. Documents is often in OneDrive, which cannot
  be guessed. **Where scripts are off (`Restricted`, the Windows default, or `AllSigned`) the profile is left alone:** adding
  one would print an error in every new window. huebox says so and never changes the policy.
- A shell whose profile huebox cannot edit (not UTF-8, half a block or two) is skipped the same way, and the other is
  themed. A skipped shell keeps the block and the record it had, so revert still removes it.
- A block edited by hand is kept on revert. Applying another theme replaces it, and says so.
- The colors are validated hex values and nothing else from a theme is written, so a theme file cannot run code.
- `powershell/clawd.ps1` stays, now generated: profiles already source it.

## Theme studio

### Approaches

- **Work out colors in the browser** by serving `palette.mjs`: instant, but the CSP has to allow more than one hashed script.
- **Chosen: the page sends the draft and the server answers with the colors and warnings.** One source of truth, the same
  single hashed script, and a few milliseconds on loopback.

### Decisions

- Saving only ever writes to the user's own themes folder, through the library: never a path from a request. A built-in
  theme or a `--palette` file is saved as a new theme.
- A save changes only the colors that changed, so hand formatting survives. It names the version of the file it started
  from; if the file changed since, nothing is written and the page says so.
- The page still reloads when the file changes, except with unsaved changes: then it offers to.
- Apply uses what is saved. With unsaved changes to a theme of the user's own, the button saves first and says so.
- The controls have fixed neutral colors, so a theme with unreadable colors can still be repaired.
- Without the studio's actions the page renders read-only, which is what a published gallery would use.

### Security

The page can now change things, so each request that does (POST) needs all of:

1. a `Host` that is exactly this server's address and port (stops DNS rebinding);
2. an `Origin` that is exactly this server;
3. the session's token, 32 random bytes in the page, sent as a header and compared in constant time;
4. `Content-Type: application/json`, and a body of at most 64 KB.

There are no CORS headers, so other sites can neither send the token header nor read the page. `GET` never changes anything.
Everything shown is escaped; the CSP allows one script, by hash. Theme data goes through the same strict validation as files.

Accepted limit: another account on the same computer can open the page while it runs, and with it save, apply or revert
themes. It cannot read files or run code through it.
