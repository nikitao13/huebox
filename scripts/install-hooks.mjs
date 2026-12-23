#!/usr/bin/env node
// Points git at the committed hooks in .githooks. Run once per clone: npm run hooks:install
import { execFileSync } from 'node:child_process';

execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'inherit' });
console.log('huebox: git hooks installed (.githooks)');
