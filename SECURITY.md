# security policy

## reporting a vulnerability

report security issues privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. please do not open a public issue for security problems.

include the affected version, steps to reproduce, and what you expected to happen.

## supported versions

only the latest published version of `@nokeeffe/huebox` receives security fixes.

## scope

huebox runs locally and edits theme and config files under your home directory. relevant reports include path traversal, writes outside the expected locations, or unsafe handling of theme names and palette files supplied by the user.
