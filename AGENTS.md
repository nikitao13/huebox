# huebox

- a new `version` in `package.json` on `main` is published to npm. change it only when the owner asks.
- the owner and agents working for them may push to `main`. everyone else opens a pull request.
- run `npm run hooks:install` once per clone. hooks, tests and CI hold the other rules, and say what to do when one is broken.
