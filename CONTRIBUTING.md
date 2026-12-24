# contributing to huebox

thanks for helping.

1. `npm run hooks:install`, once per clone
2. branch from `main`: `git switch -c fix/some-bug`
3. make your change. if it touches a palette or the generator, run `npm run build` too
4. run `npm run check` and `npm test`
5. open a pull request titled like `fix(windows-terminal): keep existing defaults`. it is squash-merged, so the title becomes the commit subject

the hooks and checks tell you when a name or title does not fit. [docs/developing.md](docs/developing.md) says how the themes are built.
