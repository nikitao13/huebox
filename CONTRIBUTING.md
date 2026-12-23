# contributing to huebox

thanks for helping. this repo is small; these rules keep `main` releasable.

## workflow

1. branch from `main`: `git switch -c fix/some-bug`
2. make your change
3. run `npm run check`, `npm test` and `npm pack --dry-run`
4. open a pull request and fill in the template
5. `main` is squash-merged only, so keep the PR title lowercase like the commit history; it becomes the squash commit subject

## branch names

`<type>/<name>`, lowercase, where `<type>` is `feat`, `fix`, `chore`, `docs`, `refactor`, `test` or `release` (for example `feat/new-theme`). `dependabot/*` branches are exempt. the `branch-name` check enforces this on pull requests.

## local hooks

`npm run hooks:install` sets `core.hooksPath` to `.githooks`, which blocks direct pushes to `main` and badly named branches on your machine. GitHub's ruleset enforces the same rules remotely; `--no-verify` only skips the local check.

## generated files

palettes live in `themes/`. after changing a palette or the generator, run `npm run build` and commit the results. `npm run check` fails if generated files are stale. `npm test` includes the README checks.

## releases

maintainers bump `version` in `package.json` in a PR. when it lands on `main`, the `check` workflow tags `v<version>` and creates the GitHub release. publishing to npm is `npm publish` from `main`, which runs `npm run check && npm test` via `prepublishOnly`.
