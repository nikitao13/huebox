/*
 * PowerShell as an app: the colors of the line you type, in a marked block at the end of the profile of
 * Windows PowerShell and of PowerShell 7. See lib/apps.mjs for what an app is.
 */
import path from 'node:path';

import { findOnPath, readText } from './files.mjs';
import { setBlock } from './profile-edit.mjs';

const SHELLS = [
  { command: 'powershell', name: 'Windows PowerShell', onlyOn: 'win32' },
  { command: 'pwsh', name: 'PowerShell 7' },
];

// Asks for the profile and whether it may run. Base64 keeps a path with any letters whole in any console
// encoding. No double quotes, which Windows would have to escape on the command line.
const SCRIPT =
  '[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -Compress ' +
  '@{ profile = [string]$PROFILE.CurrentUserCurrentHost; policy = [string](Get-ExecutionPolicy) })))';

// The first breaks Windows PowerShell when huebox runs from PowerShell 7; the second hides the policy
// that a new window gets.
const LEFT_OUT = ['PSMODULEPATH', 'PSEXECUTIONPOLICYPREFERENCE'];

const findShells = (context) =>
  SHELLS.filter(({ onlyOn }) => !onlyOn || onlyOn === context.platform)
    .map((shell) => ({ ...shell, file: findOnPath(context, shell.command) }))
    .filter(({ file }) => file);

const isProfile = (file) =>
  path.isAbsolute(file) && /\.ps1$/i.test(file) && !/[\u0000-\u001f\u007f-\u009f]/.test(file);

// The first start of Windows PowerShell after a boot can take more than 15 seconds.
const TIMEOUT = 60_000;

/** `{ profile, policy }` as the shell at `file` tells it, or undefined when it does not. */
export function askShell(context, file) {
  const env = Object.fromEntries(Object.entries(context.env).filter(([name]) => !LEFT_OUT.includes(name.toUpperCase())));
  const result = context.run(file, ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], { env, timeout: TIMEOUT });
  if (result.error || result.status !== 0) return undefined;
  try {
    const { profile, policy } = JSON.parse(Buffer.from(result.stdout.trim(), 'base64').toString('utf8'));
    return typeof policy === 'string' && isProfile(profile) ? { profile, policy } : undefined;
  } catch {
    return undefined;
  }
}

/** Why a profile there would only print an error in every new window, or undefined when it would run. */
function whyBlocked(policy, platform) {
  const name = policy.toLowerCase();
  // Someone chose this, so nothing weaker is suggested.
  if (name === 'allsigned') return 'it only runs scripts that are signed.';
  // Undefined means the default, which on Windows is Restricted.
  if (name !== 'restricted' && !(name === 'undefined' && platform === 'win32')) return undefined;
  return 'it is set not to run a profile. To allow it, run: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned';
}

/** Why huebox cannot edit this profile, or undefined when it can. */
function whyUnusable(profile) {
  let text;
  try {
    text = readText(profile) ?? '';
  } catch (error) {
    return `${error.message}.`;
  }
  try {
    setBlock(text, ['huebox'], '');
    return undefined;
  } catch (error) {
    return `${profile} was not changed: ${error.message}.`;
  }
}

/** Where each shell that can run a profile keeps it, and a note for each that is left alone. */
function findProfiles(context, shells) {
  const profiles = new Map();
  const left = [];
  for (const { name, file } of shells) {
    const answer = askShell(context, file);
    const why = answer
      ? (whyBlocked(answer.policy, context.platform) ?? whyUnusable(answer.profile))
      : 'it did not say where its profile is.';
    if (why) {
      left.push(`Skipped ${name}: ${why}`);
    } else {
      // Two shells can share a profile. Windows ignores the case of its path.
      const key = context.platform === 'win32' ? answer.profile.toLowerCase() : answer.profile;
      profiles.set(key, answer.profile);
    }
  }
  return { profiles: [...profiles.values()], left };
}

export const powershell = {
  id: 'powershell',
  label: 'PowerShell',
  holdsOne: true,
  // Only looks for the programs, as status asks every time.
  isFound: (context) => findShells(context).length > 0,
  plan(context, { palette, files }) {
    const shells = findShells(context);
    if (shells.length === 0) throw new Error('PowerShell was not found. Install PowerShell, then run this again.');
    const { profiles, left } = findProfiles(context, shells);
    if (profiles.length === 0) return { skipped: left };
    // The colors go into the profile itself, not a file it sources, so they outlast deleting ~/.huebox.
    // A new block goes at the end, so it wins.
    // As it is read back from a profile.
    const value = files[`powershell/${palette.name}.ps1`].trimEnd();
    return {
      files: [],
      settings: profiles.map((profile) => ({
        path: profile,
        format: 'profile',
        keys: ['huebox'],
        value,
        initial: setBlock('', ['huebox'], value),
        // Only huebox writes a block of its own.
        isOwn: () => true,
      })),
      // What a skipped shell has from before stays, for revert to remove.
      keepsRest: left.length > 0,
      notes: ['Open a new PowerShell window to see it.', ...left],
    };
  },
};
