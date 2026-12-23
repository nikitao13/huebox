# contributing to huebox

thanks for helping. this repo is small; these rules keep `main` releasable.

## workflow

1. branch from `main`: `git switch -c fix/some-bug`
2. make your change
3. run `npm run check`, `npm test` and `npm pack --dry-run`
4. open a pull request and fill in the template
5. `main` is squash-merged only, so the PR title becomes the squash commit subject. title it `<type>(<optional-scope>): <lowercase summary>`, for example `fix(windows-terminal): keep existing defaults`; the `pr-title` check enforces this

## branch names

`<type>/<name>`, lowercase, where `<type>` is `feat`, `fix`, `chore`, `docs`, `refactor`, `test` or `release` (for example `feat/new-theme`). `dependabot/*` branches are exempt. the `branch-name` check enforces this on pull requests.

## PR titles

`<type>(<optional-scope>): <lowercase summary>` with the same type list, lowercase, no trailing period (for example `feat(themes): add a new built-in theme`). the `pr-title` check enforces this; Dependabot is configured to use `chore(deps): ...`.

## local hooks

`npm run hooks:install` sets `core.hooksPath` to `.githooks`, which blocks direct pushes to `main` and badly named branches on your machine. GitHub's ruleset enforces the same rules remotely; `--no-verify` only skips the local check.

## generated files

palettes live in `themes/`. after changing a palette or the generator, run `npm run build` and commit the results. `npm run check` fails if generated files are stale. `npm test` includes the README checks.

## releases

maintainers bump `version` in `package.json` in a PR. when it lands on `main`, the `check` workflow publishes `@nokeeffe/huebox@<version>` to npm using trusted publishing (OIDC, no npm token), then tags `v<version>` and creates the GitHub release. if the tag already exists the job skips; if the version is already on npm it skips only the publish step.
