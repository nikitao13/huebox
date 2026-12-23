# agent notes for huebox

huebox is a dependency-free Node.js CLI and theme generator published to npm as `@nokeeffe/huebox`. `README.md` is the user-facing documentation; keep it in sync with behavior.

## repo rules

- never push directly to `main`. work on a branch and open a PR. `main` is protected by a GitHub ruleset: PR required, squash merge only, linear history, required checks, no force pushes or deletions.
- branch names: `<type>/<lowercase-name>` where `<type>` is `feat`, `fix`, `chore`, `docs`, `refactor`, `test` or `release`, for example `fix/windows-terminal-fragment`. `dependabot/...` branches are allowed. the `branch-name` check enforces this on PRs.
- commit subjects and PR titles are lowercase and imperative, matching the existing history (for example `add nine themes`). PR titles become the squash commit subject.
- before opening a PR, run `npm run check`, `npm test` and `npm pack --dry-run`. CI runs the first two on Ubuntu and Windows with Node 18 and 26.
- palettes live in `themes/`. if you change a palette or the generator, run `npm run build` and commit the regenerated files. do not hand-edit the generated platform files listed in `.theme-manifest.json`.
- bumping `version` in `package.json` on `main` makes the `check` workflow tag `v<version>` and create a GitHub release.
- never commit `.env` files, tokens or npm credentials.

## local setup

run `npm run hooks:install` once per clone. it sets `core.hooksPath` to `.githooks`, whose `pre-push` hook rejects pushes to `main` and badly named branches. the hook is fast feedback only (`--no-verify` skips it); GitHub rulesets and required checks are the real enforcement. `package.json` has no `postinstall` on purpose, because huebox is published to npm.

## layout

- `bin/huebox.mjs` CLI entry, `lib/` theme and config logic, `scripts/` build and repo scripts, `tests/` `node --test` suites
- `themes/*.json` source palettes, `.theme-manifest.json` generated-file manifest
- `claude/`, `opencode/`, `codex/`, `antigravity/`, `windows-terminal/`, `iterm2/`, `assets/` generated outputs
- `.github/workflows/check.yml` CI and release, `.github/workflows/branch-name.yml` PR branch-name check
