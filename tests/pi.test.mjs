// Pi's own behavior: its agent directory can start with ~, and its theme setting can name a light/dark pair.
import assert from 'node:assert/strict';
import test from 'node:test';

import { APPS } from '../lib/apps.mjs';
import { applyTheme, getStatus, installThemes, revertTheme } from '../lib/themes.mjs';
import { CONFIGS, palette, sandbox, writeConfigs } from './helpers.mjs';

const SETTINGS = '.pi/agent/settings.json';
const REVERT_NOTE = 'Restart Pi or run /reload if it is still showing the old colors.';
const statusOf = (box) => getStatus(box.context).find(({ id }) => id === 'pi');

test('PI_CODING_AGENT_DIR expands a leading ~ the way Pi does', (t) => {
  for (const { platform, dir, folder } of [
    { platform: 'linux', dir: '~/pi-work', folder: 'pi-work' },
    { platform: 'win32', dir: '~\\pi-work', folder: 'pi-work' },
    { platform: 'linux', dir: '~', folder: '' },
  ]) {
    const box = sandbox(t);
    box.context.platform = platform;
    box.context.env.PI_CODING_AGENT_DIR = dir;

    const [result] = applyTheme(box.context, { palette: palette(), apps: ['pi'] });

    assert.equal(result.state, 'done', result.error);
    const settings = folder ? `${folder}/settings.json` : 'settings.json';
    const theme = folder ? `${folder}/themes/huebox.json` : 'themes/huebox.json';
    assert.match(box.read(settings), /"theme": "huebox"/);
    assert.ok(box.exists(theme));
    assert.equal(box.exists('.pi'), false);
  }
});

test('a light and dark pair naming the applied theme is in use and goes back to the original', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: palette(), apps: ['pi'] });
  box.write(SETTINGS, box.read(SETTINGS).replace('"huebox"', '"light/huebox"'));

  assert.deepEqual(
    (({ theme, active, current }) => [theme, active, current])(statusOf(box)),
    ['fixture', true, 'light/huebox'],
  );

  const [result] = revertTheme(box.context, { apps: ['pi'] });

  assert.deepEqual([result.state, result.notes], ['done', [REVERT_NOTE]]);
  assert.equal(box.read(SETTINGS), CONFIGS[SETTINGS]);
  assert.equal(box.exists('.pi/agent/themes/huebox.json'), false);
});

test('a light and dark pair naming an installed theme is in use and goes back to the original', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  installThemes(box.context, { palettes: [palette('one', 'One')], apps: ['pi'] });
  box.write(SETTINGS, box.read(SETTINGS).replace('"system"', '"light/one"'));

  assert.deepEqual(
    (({ theme, active, current }) => [theme, active, current])(statusOf(box)),
    ['one', true, 'light/one'],
  );

  const [result] = revertTheme(box.context, { apps: ['pi'] });

  assert.deepEqual([result.state, result.notes], ['done', [REVERT_NOTE]]);
  assert.equal(box.read(SETTINGS), CONFIGS[SETTINGS]);
  assert.equal(box.exists('.pi/agent/themes/one.json'), false);
});

test('a pair that still names a removed theme is reported as a leftover', (t) => {
  const box = sandbox(t);
  const notes = APPS.find(({ id }) => id === 'pi').leftovers(box.context, ['huebox'], () => '{"theme":"light/huebox"}');
  assert.match(notes.join('\n'), /still names a theme that was removed/);
});

test('reverting Pi tells an open session how to drop the removed colors', (t) => {
  const box = sandbox(t);
  writeConfigs(box);
  applyTheme(box.context, { palette: palette(), apps: ['pi'] });

  const [result] = revertTheme(box.context, { apps: ['pi'] });

  assert.deepEqual(result.notes, [REVERT_NOTE]);
});
