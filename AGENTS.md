# agent notes for huebox

huebox is a dependency-free Node.js CLI and theme generator published to npm as `@nokeeffe/huebox`. `README.md` and `docs/install-by-hand.md` are the user-facing documentation; keep it in sync with behavior.

## repo rules

- while huebox is in early development, the owner, and agents working for the owner, may push directly to `main` without a PR. run `npm run check`, `npm test` and `npm pack --dry-run` first: CI only runs after the push. outside contributors work on a branch and open a PR.
- `main` has two GitHub rulesets. the owner can bypass the one requiring PRs (squash merge only) and checks. linear history and the ban on force pushes and deletions apply to everyone.
- branch names: `<type>/<lowercase-name>` where `<type>` is `feat`, `fix`, `chore`, `docs`, `refactor`, `test` or `release`, for example `fix/windows-terminal-fragment`. `dependabot/...` branches are allowed. the `branch-name` check enforces this on PRs.
- PR titles are `<type>(<optional-scope>): <lowercase summary>` with the same type list, lowercase, no trailing period, for example `fix(windows-terminal): keep existing defaults`. the `pr-title` check enforces this. PR titles become squash commit subjects.
- before opening a PR, run `npm run check`, `npm test` and `npm pack --dry-run`. CI runs the first two on Ubuntu and Windows with Node 22 and 26.
- commit subjects are lowercase and imperative, matching the existing history (for example `chore: add nine themes`).
- palettes live in `themes/`. if you change a palette or the generator, run `npm run build` and commit the regenerated files. do not hand-edit the generated platform files listed in `.theme-manifest.json`.
- bumping `version` in `package.json` on `main` makes the `check` workflow publish to npm (trusted publishing over OIDC, no token), tag `v<version>` and create a GitHub release.
- never commit `.env` files, tokens or npm credentials. do not add `NODE_AUTH_TOKEN` or npm tokens to workflows.

## local setup

run `npm run hooks:install` once per clone. it sets `core.hooksPath` to `.githooks`, whose `pre-push` hook rejects badly named branches. the hook is fast feedback only (`--no-verify` skips it); GitHub rulesets and required checks are the real enforcement. `package.json` has no `postinstall` on purpose, because huebox is published to npm.

## layout

- `bin/huebox.mjs` CLI entry, `lib/` theme and config logic, `scripts/` build and repo scripts, `tests/` `node --test` suites
- `themes/*.json` source palettes, `.theme-manifest.json` generated-file manifest
- `claude/`, `opencode/`, `codex/`, `antigravity/`, `windows-terminal/`, `iterm2/`, `ghostty/`, `vscode/`, `powershell/`, `assets/` generated outputs
- `.github/workflows/check.yml` CI, npm publish and release, `.github/workflows/ghostty.yml` live Ghostty check, `.github/workflows/branch-name.yml` PR branch-name check, `.github/workflows/pr-title.yml` PR title check
