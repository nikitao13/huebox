import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import test from 'node:test';

import { listThemes, loadTheme, openTheme } from '../lib/library.mjs';
import { startPreview } from '../lib/preview.mjs';
import { createStudio } from '../lib/studio.mjs';
import { CONFIGS, palette, sandbox, sandboxAppData, writeConfigs } from './helpers.mjs';

const MINE = palette('mine', 'Mine');
const FILE = '.huebox/themes/mine.json';
const RED = '#FF0000';

// A preview with a studio over a sandboxed home, started on the user's theme "mine".
async function studio(t, { requested = 'mine', paletteFile, options = {} } = {}) {
  const box = sandbox(t);
  sandboxAppData(box.context.env, box.context.home);
  box.write(FILE, `${JSON.stringify(MINE, null, 2)}\n`);
  const wanted = paletteFile
    ? { name: 'outside', file: box.at(paletteFile), isFile: true, load: () => loadTheme(box.context, 'mine') }
    : { name: requested, load: () => loadTheme(box.context, requested) };
  if (paletteFile) box.write(paletteFile, JSON.stringify(palette('outside', 'Outside')));

  const server = await startPreview({
    list: () => listThemes(box.context),
    load: (name) => (name === undefined ? wanted.load() : loadTheme(box.context, name)),
    studio: createStudio(box.context, wanted),
    ...options,
  });
  t.after(() => server.close());
  const { port } = new URL(server.url);
  const host = `127.0.0.1:${port}`;
  const token = (await send(port, { path: '/' })).body.match(/<meta name="huebox-token" content="([^"]+)">/)[1];
  const headers = {
    host,
    origin: `http://${host}`,
    'sec-fetch-site': 'same-origin',
    'x-huebox-token': token,
    'content-type': 'application/json',
  };
  // A header set to undefined is left out of the request.
  const post = async (route, body, { headers: extra = {}, raw } = {}) => {
    const sent = Object.fromEntries(Object.entries({ ...headers, ...extra }).filter(([, value]) => value !== undefined));
    const answer = await send(port, { method: 'POST', path: route, headers: sent }, raw ?? JSON.stringify(body));
    return { ...answer, data: answer.headers['content-type'].startsWith('application/json') && JSON.parse(answer.body) };
  };
  const draft = (change = {}) => ({ colors: { ...MINE.colors, ...change }, overrides: structuredClone(MINE.overrides ?? {}) });
  const revision = (name = 'mine') => openTheme(box.context, name).revision;
  const save = (change, extra) => post('/_save', { theme: null, revision: revision(), ...draft(change) }, extra);
  return { box, server, port, host, token, headers, post, draft, revision, save };
}

function send(port, options, body) {
  return new Promise((resolve, reject) => {
    let answered = false;
    const request = http.request({ host: '127.0.0.1', port, agent: false, ...options }, (response) => {
      answered = true;
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => {
        request.destroy();
        resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString() });
      });
    });
    // A server that stops reading may reset the connection after it has answered.
    request.on('error', (error) => !answered && reject(error));
    request.end(body);
  });
}

test('the page carries the token and what it is showing', async (t) => {
  const s = await studio(t);
  const home = await send(s.port, { path: '/' });
  const attributes = `data-theme="" data-revision="${s.revision()}" data-can-save="true"`;
  assert.match(home.body, new RegExp(`<body data-version="[0-9a-f]{16}" ${attributes}>`));
  assert.equal(Buffer.from(s.token, 'base64url').length, 32);
  assert.match((await send(s.port, { path: '/mine' })).body, /data-theme="mine" data-revision="[0-9a-f]{64}" data-can-save="true"/);
  assert.match((await send(s.port, { path: '/clawd' })).body, /data-theme="clawd" [^>]*data-can-save="false"/);

  const version = (await send(s.port, { path: '/_version?path=%2F' })).body;
  assert.equal((await send(s.port, { path: '/_version?path=%2F' })).body, version);
  assert.ok(home.body.includes(`data-version="${version}"`));

  const head = await send(s.port, { method: 'HEAD', path: '/' });
  assert.deepEqual([head.status, head.body], [200, '']);
  assert.notEqual((await studio(t)).token, s.token);
});

test('the token is not on error pages', async (t) => {
  const s = await studio(t);
  s.box.write('.huebox/themes/broken.json', '{ oops');
  for (const route of ['/nope', '/broken']) {
    const { body } = await send(s.port, { path: route });
    assert.ok(!body.includes(s.token) && !body.includes('huebox-token"'), route);
  }
});

test('a palette file is shown from / and cannot be saved over', async (t) => {
  const s = await studio(t, { paletteFile: 'outside.json' });
  assert.match((await send(s.port, { path: '/' })).body, /<h1>Outside<\/h1>/);
  assert.match((await send(s.port, { path: '/' })).body, /data-can-save="false"/);
  const before = s.box.snapshot();
  const answer = await s.post('/_save', { theme: null, revision: 'x', ...s.draft({ red: RED }) });
  assert.equal(answer.status, 409);
  assert.deepEqual(s.box.snapshot(), before);
});

const BAD_REQUESTS = [
  ['a host with another port', (s) => ({ host: '127.0.0.1:1', origin: 'http://127.0.0.1:1' }), 403],
  ['a host without a port', () => ({ host: '127.0.0.1', origin: 'http://127.0.0.1' }), 403],
  ['another host name', (s) => ({ host: `evil.example:${s.port}`, origin: `http://evil.example:${s.port}` }), 403],
  ['no origin', () => ({ origin: undefined }), 403],
  ['a foreign origin', () => ({ origin: 'http://evil.example' }), 403],
  ['the origin null', () => ({ origin: 'null' }), 403],
  ['an origin with another port', () => ({ origin: 'http://127.0.0.1:1' }), 403],
  ['cross-site fetch metadata', () => ({ 'sec-fetch-site': 'cross-site' }), 403],
  ['same-site fetch metadata', () => ({ 'sec-fetch-site': 'same-site' }), 403],
  ['no token', () => ({ 'x-huebox-token': undefined }), 403],
  ['a wrong token', (s) => ({ 'x-huebox-token': 'A'.repeat(s.token.length) }), 403],
  ['a short token', (s) => ({ 'x-huebox-token': s.token.slice(0, -1) }), 403],
  ['text/plain', () => ({ 'content-type': 'text/plain' }), 415],
  ['a form', () => ({ 'content-type': 'application/x-www-form-urlencoded' }), 415],
  ['no content type', () => ({ 'content-type': undefined }), 415],
];

test('each check on a change turns it away on its own', async (t) => {
  const s = await studio(t);
  writeConfigs(s.box);
  const before = s.box.snapshot();
  const bodies = {
    '/_draft': s.draft(),
    '/_save': { theme: null, revision: s.revision(), ...s.draft({ red: RED }) },
    '/_create': { name: 'other', ...s.draft() },
    '/_apply': { theme: null },
    '/_revert': {},
  };
  for (const [label, headers, status] of BAD_REQUESTS) {
    for (const [route, body] of Object.entries(bodies)) {
      const answer = await s.post(route, body, { headers: headers(s) });
      assert.equal(answer.status, status, `${label} on ${route}`);
      assert.ok(!answer.body.includes(s.token), label);
    }
  }
  assert.deepEqual(s.box.snapshot(), before);
  assert.equal(s.box.exists('.huebox/state.json'), false);
});

test('the same request passes with nothing wrong, also as localhost and without fetch metadata', async (t) => {
  const s = await studio(t);
  assert.equal((await s.save({ red: RED })).status, 200);
  const local = { host: `localhost:${s.port}`, origin: `http://localhost:${s.port}`, 'sec-fetch-site': undefined };
  assert.equal((await s.save({ red: '#FF1111' }, { headers: local })).status, 200);
  const typed = { 'content-type': 'Application/JSON; charset=utf-8' };
  assert.equal((await s.save({ red: '#FF2222' }, { headers: typed })).status, 200);
});

test('the token is compared in constant time', async (t) => {
  const s = await studio(t);
  const compare = t.mock.method(crypto, 'timingSafeEqual');
  // Without this, the server's named import would not see the mock, or lose it again.
  syncBuiltinESMExports();
  t.after(() => {
    compare.mock.restore();
    syncBuiltinESMExports();
  });

  assert.equal((await s.save({ red: RED })).status, 200);

  assert.equal(compare.mock.callCount(), 1);
  const digest = crypto.createHash('sha256').update(s.token).digest();
  assert.deepEqual(compare.mock.calls[0].arguments, [digest, digest]);
});

test('a body over the limit is refused, whether or not it says how long it is', async (t) => {
  const s = await studio(t);
  const before = s.box.snapshot();
  const big = `${' '.repeat(64 * 1024)}{}`;
  const told = await s.post('/_revert', undefined, { raw: big, headers: { 'content-length': String(big.length) } });
  assert.equal(told.status, 413);
  const chunked = await s.post('/_revert', undefined, { raw: big, headers: { 'transfer-encoding': 'chunked' } });
  assert.equal(chunked.status, 413);
  // Only announced, never sent: the answer does not wait for it.
  const announced = await s.post('/_revert', undefined, { raw: '{}', headers: { 'content-length': '1000000' } });
  assert.equal(announced.status, 413);
  assert.deepEqual(s.box.snapshot(), before);
  assert.equal((await s.save({ red: RED })).status, 200);
});

// Sends the headers and part of a body, and then leaves it at that.
function unfinished(s, route) {
  const request = http.request({ host: '127.0.0.1', port: s.port, method: 'POST', path: route, agent: false, headers: s.headers });
  const closed = new Promise((resolve) => {
    request.on('error', () => {});
    request.on('close', resolve);
  });
  request.write('{"theme":');
  return { request, closed };
}

test('a client that stalls or leaves mid-body does not hang or stop the server', { timeout: 10_000 }, async (t) => {
  const s = await studio(t, { options: { bodyTimeout: 200 } });
  await unfinished(s, '/_apply').closed;

  const leaving = unfinished(s, '/_apply');
  setTimeout(() => leaving.request.destroy(), 50);
  await leaving.closed;

  assert.equal((await s.save({ red: RED })).status, 200);
});

test('a body of the wrong shape is refused', async (t) => {
  const s = await studio(t);
  const before = s.box.snapshot();
  const good = JSON.stringify({ theme: null, revision: s.revision(), ...s.draft({ red: RED }) });
  const fields = JSON.parse(good);
  const bad = [
    '', '{ oops', '[]', 'null', '"text"', '7', '{}',
    JSON.stringify({ ...fields, extra: 1 }),
    JSON.stringify({ ...fields, theme: 7 }),
    JSON.stringify({ ...fields, revision: null }),
    JSON.stringify({ ...fields, colors: [] }),
    JSON.stringify({ ...fields, overrides: null }),
    JSON.stringify({ ...fields, overrides: undefined }),
    JSON.stringify({ ...fields, colors: { ...fields.colors, red: 'red;}' } }),
    good.replace('{', '{"__proto__":{"a":1},'),
    good.replace('{', '{"constructor":1,'),
    good.replace('"colors":{', '"colors":{"__proto__":{"a":1},'),
    good.replace('"overrides":{', '"overrides":{"__proto__":{"a":"#000000"},'),
    good.replace('"core":{', '"core":{"__proto__":"#000000",'),
  ];
  for (const raw of bad) {
    const answer = await s.post('/_save', undefined, { raw });
    assert.equal(answer.status, 400, raw);
    assert.equal(typeof answer.data.error, 'string', raw);
  }
  assert.equal({}.a, undefined);
  assert.deepEqual(s.box.snapshot(), before);
});

test('routes answer POST only, and a preview without a studio takes no POST at all', async (t) => {
  const s = await studio(t);
  for (const route of ['/_draft', '/_save', '/_create', '/_apply', '/_revert']) {
    for (const method of ['GET', 'HEAD', 'PUT', 'DELETE', 'OPTIONS']) {
      const answer = await send(s.port, { method, path: route });
      assert.deepEqual([answer.status, answer.headers.allow], [405, 'POST'], `${method} ${route}`);
      assert.equal(answer.headers['access-control-allow-origin'], undefined);
    }
  }
  const elsewhere = await s.post('/mine', {});
  assert.deepEqual([elsewhere.status, elsewhere.headers.allow], [405, 'GET, HEAD']);

  const readOnly = await startPreview({ list: () => [], load: () => MINE });
  t.after(() => readOnly.close());
  const { port, host } = new URL(readOnly.url);
  const headers = { ...s.headers, host, origin: `http://${host}` };
  const answer = await send(port, { method: 'POST', path: '/_revert', headers }, '{}');
  assert.deepEqual([answer.status, answer.headers.allow], [405, 'GET, HEAD']);
  // The script is the same on every page; it is the markup that must give it nothing to work with.
  const page = (await send(port, { path: '/' })).body.replace(/<script>[\s\S]*<\/script>/, '');
  assert.doesNotMatch(page, /huebox-token|data-revision|data-can-save|data-theme|<input|<button/);
});

test('every answer has the safety headers and none allows another origin', async (t) => {
  const s = await studio(t);
  const answers = [
    await send(s.port, { path: '/' }),
    await send(s.port, { path: '/nope' }),
    await send(s.port, { path: '/', headers: { host: 'evil.example' } }),
    await send(s.port, { path: '/_save' }),
    await s.save({ red: RED }),
    await s.save({}, { headers: { origin: 'http://evil.example' } }),
  ];
  for (const { headers, status } of answers) {
    assert.equal(headers['referrer-policy'], 'no-referrer', String(status));
    assert.equal(headers['cross-origin-resource-policy'], 'same-origin');
    assert.equal(headers['cross-origin-opener-policy'], 'same-origin');
    assert.equal(headers['x-content-type-options'], 'nosniff');
    assert.ok(!Object.keys(headers).some((name) => name.startsWith('access-control-')));
  }
  assert.match(answers[4].headers['content-type'], /^application\/json/);
});

test('a draft gives the colors and warnings without writing anything', async (t) => {
  const s = await studio(t);
  const before = s.box.snapshot();
  const answer = await s.post('/_draft', { colors: { ...MINE.colors, red: '#553333' }, overrides: { ui: { link: '#ABCDEF' } } });
  assert.equal(answer.status, 200);
  const { variables, resolved, warnings } = answer.data;
  assert.equal(variables['--ui-link'], '#ABCDEF');
  assert.equal(variables['--core-canvas'], MINE.colors.background);
  assert.deepEqual(Object.keys(resolved), ['core', 'ui', 'alpha', 'syntax', 'diff', 'shades']);
  assert.equal(resolved.ui.error, '#553333');
  assert.match(warnings, /Hard to read[\s\S]*colors\.red/);
  // The same names the page declares, so the script can set each one.
  const page = (await send(s.port, { path: '/' })).body;
  for (const name of Object.keys(variables)) assert.ok(page.includes(`${name}:`), name);
  assert.deepEqual(s.box.snapshot(), before);

  const dark = await s.post('/_draft', s.draft({ text: '#000000' }));
  assert.equal(dark.status, 400);
  assert.match(dark.data.error, /must be darker than/);
});

test('save changes the color, and an edit made elsewhere in between is kept', async (t) => {
  const s = await studio(t);
  const revision = s.revision();
  const answer = await s.save({ red: RED });
  assert.equal(answer.status, 200);
  assert.equal(answer.data.revision, s.revision());
  assert.equal(s.box.read(FILE), `${JSON.stringify(MINE, null, 2)}\n`.replace(MINE.colors.red, RED));

  const late = await s.post('/_save', { theme: 'mine', revision, ...s.draft({ blue: '#0000FF' }) });
  assert.equal(late.status, 409);
  assert.doesNotMatch(s.box.read(FILE), /#0000FF/);

  const builtIn = await s.post('/_save', { theme: 'clawd', revision: s.revision('clawd'), ...s.draft() });
  assert.equal(builtIn.status, 409);
  assert.equal(s.box.exists('.huebox/themes/clawd.json'), false);
});

test('create makes a new theme of your own and never replaces one', async (t) => {
  const s = await studio(t);
  const answer = await s.post('/_create', { name: 'dusk', colors: MINE.colors, overrides: { core: {} } });
  assert.deepEqual([answer.status, answer.data], [200, { path: '/dusk' }]);
  assert.deepEqual(JSON.parse(s.box.read('.huebox/themes/dusk.json')), { name: 'dusk', colors: MINE.colors });
  assert.equal((await send(s.port, { path: answer.data.path })).status, 200);

  const before = s.box.snapshot();
  const cases = [['mine', 409], ['dusk', 409], ['clawd', 409], ['status', 400], ['codex', 400], ['../escape', 400],
    ['a/b', 400], ['Not A Slug', 400], ['', 400], ['__proto__', 400]];
  for (const [name, status] of cases) {
    const refused = await s.post('/_create', { name, ...s.draft() });
    assert.equal(refused.status, status, name);
  }
  assert.deepEqual(s.box.snapshot(), before);
  assert.equal(fs.existsSync(path.join(s.box.context.home, '.huebox/escape.json')), false);
});

test('apply themes the apps with what is saved, and revert puts them back', async (t) => {
  const s = await studio(t);
  writeConfigs(s.box);
  await s.save({ red: RED });

  const applied = await s.post('/_apply', { theme: null });
  assert.equal(applied.status, 200);
  assert.match(applied.data.results, /<b>Codex CLI<\/b> now using mine/);
  assert.match(s.box.read('.claude/settings.json'), /custom:mine|huebox/);
  assert.notEqual(s.box.read('.codex/config.toml'), CONFIGS['.codex/config.toml']);

  const reverted = await s.post('/_revert', {});
  assert.equal(reverted.status, 200);
  assert.match(reverted.data.results, /<b>Codex CLI<\/b> reverted/);
  for (const [file, content] of Object.entries(CONFIGS)) assert.equal(s.box.read(file), content, file);
  assert.match((await s.post('/_revert', {})).data.results, /Nothing to revert/);
});

test('a broken app is shown as failed, and an unknown or broken theme is an error', async (t) => {
  const s = await studio(t);
  writeConfigs(s.box);
  s.box.write('.claude/settings.json', '{ <oops>');
  const answer = await s.post('/_apply', { theme: 'mine' });
  assert.equal(answer.status, 200);
  assert.match(answer.data.results, /class="failed"><p><b>Claude Code<\/b> failed/);
  assert.doesNotMatch(answer.data.results, /<oops>/);
  assert.match(answer.data.results, /<b>Codex CLI<\/b> now using mine/);

  assert.equal((await s.post('/_apply', { theme: 'nope' })).status, 404);
  assert.equal((await s.post('/_apply', { theme: '../mine' })).status, 404);
  s.box.write('.huebox/themes/broken.json', '{ oops');
  assert.equal((await s.post('/_apply', { theme: 'broken' })).status, 400);
});

test('a new theme is refused for the same broken overrides as a draft', async (t) => {
  const s = await studio(t);
  for (const core of [null, 5, 'x', [], { surface: 'red' }]) {
    const sent = { colors: MINE.colors, overrides: { core } };
    assert.equal((await s.post('/_draft', sent)).status, 400, JSON.stringify(core));
    assert.equal((await s.post('/_create', { name: 'dusk', ...sent })).status, 400, JSON.stringify(core));
    assert.equal(s.box.exists('.huebox/themes/dusk.json'), false);
  }
});

test('apply with no app found says so', async (t) => {
  const s = await studio(t);
  const answer = await s.post('/_apply', { theme: null });
  assert.equal(answer.status, 200);
  assert.match(answer.data.results, /No supported apps were found/);
});
