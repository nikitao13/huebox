# security policy

## reporting a vulnerability

report security issues privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. please do not open a public issue for security problems.

include the affected version, steps to reproduce, and what you expected to happen.

## supported versions

only the latest published version of `@nokeeffe/huebox` receives security fixes.

## scope

huebox runs locally. it edits theme and config files under your home directory, adds a block to your PowerShell profile, and `huebox preview` runs a server on your computer whose page can save, apply and revert themes. relevant reports include path traversal, writes outside the expected locations, unsafe handling of theme names and palette files supplied by the user, anything from a theme ending up as code in the profile, or a way for a website to reach that server. another account on the same computer can open the page while it runs; that limit is known.
