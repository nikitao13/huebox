import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import http from 'node:http';
import test from 'node:test';

import { resolvePalette } from '../lib/palette.mjs';
import { openInBrowser, renderPreview, startPreview } from '../lib/preview.mjs';

const COLORS = {
  background: '#1A1B26',
  text: '#C0CAF5',
  accent: '#7AA2F7',
  red: '#F7768E',
  yellow: '#E0AF68',
  green: '#9ECE6A',
  blue: '#7AA2F7',
  purple: '#9D7CD8',
  cyan: '#7DCFFF',
};
const theme = (extra = {}) => ({ name: 'harbor', colors: { ...COLORS }, ...extra });

const SYNTAX_ROLES = Object.keys(resolvePalette(theme()).syntax);
const DIFF_ROLES = Object.keys(resolvePalette(theme()).diff);

// Every syntax and diff role gets a color nothing else has.
function uniqueRoles() {
  const hex = (n) => `#F0${n.toString(16).padStart(2, '0')}0F`.toUpperCase();
  const section = (roles, offset) => Object.fromEntries(roles.map((role, i) => [role, hex(offset + i)]));
  return { syntax: section(SYNTAX_ROLES, 16), diff: section(DIFF_ROLES, 64) };
}

function library(themes) {
  return {
    list: () => Object.keys(themes).map((name) => ({ name, displayName: name, file: `${name}.json`, builtIn: false })),
    load: (name) => {
      const found = themes[name ?? Object.keys(themes)[0]];
      if (found instanceof Error) throw found;
      return found;
    },
  };
}

async function serve(t, options) {
  const server = await startPreview(options);
  t.after(() => server.close());
  const base = server.url.replace(/\/$/, '');
  const get = async (path, init) => {
    const response = await fetch(base + path, init);
    return { status: response.status, headers: response.headers, body: await response.text() };
  };
  const version = async (path = '/') => (await get(`/_version?path=${encodeURIComponent(path)}`)).body;
  return { ...server, get, version };
}

const render = (extra) => renderPreview({ input: theme(extra), themes: [], isRequested: true });

test('every syntax and diff role is defined and used', () => {
  const overrides = uniqueRoles();
  const html = render({ overrides });
  for (const [section, prefix] of [['syntax', 's'], ['diff', 'd']]) {
    for (const [role, color] of Object.entries(overrides[section])) {
      assert.ok(html.includes(`--${section}-${role}:${color}`), `${section}.${role} is not defined`);
      assert.ok(html.includes(`var(--${section}-${role})`), `${section}.${role} has no style rule`);
      assert.match(html, new RegExp(`class="[^"]*\\b${prefix}-${role}\\b`), `${section}.${role} is not on the page`);
    }
  }
});

test('changed words use the shades Claude Code uses', () => {
  const html = render({ overrides: { shades: { green500: '#010203', red500: '#040506' } } });
  assert.ok(html.includes('--word-added:#010203'));
  assert.ok(html.includes('--word-removed:#040506'));
  assert.match(html, /class="word-added"/);
  assert.match(html, /class="word-removed"/);
});

test('lists the nine colors in order and counts overrides', () => {
  const html = render({ overrides: { core: { surface: '#222222', raised: '#333333' } } });
  const positions = Object.entries(COLORS).map(([name, hex]) => html.indexOf(`>${name}</span> <code>${hex}</code>`));
  assert.ok(positions.every((p) => p > 0), String(positions));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  assert.match(html, /2 colors are set by hand/);
  assert.doesNotMatch(render().replace(/<script>[\s\S]*<\/script>/, ''), /set by hand/);
});

test('warns about unreadable colors and stays quiet for a readable palette', () => {
  const readable = render();
  assert.doesNotMatch(readable, /Hard to read/);
  assert.match(readable, /All text colors you typed are readable/);

  const html = render({ colors: { ...COLORS, red: '#553333' } });
  assert.match(html, /Hard to read/);
  assert.match(html, /colors\.red/);
  assert.match(html, /\d\.\d:1 on [^<]+, aim for 4\.5:1/);
});

test('escapes strings from themes, the list and errors', async (t) => {
  const hostile = `<img src=x onerror="alert('1')">`;
  const server = await serve(t, {
    list: () => [
      { name: 'harbor', displayName: hostile },
      { name: hostile, displayName: hostile, error: hostile },
    ],
    load: (name) => {
      if (name && name !== 'harbor') throw new Error(hostile);
      return theme({ displayName: hostile, description: hostile });
    },
  });
  for (const path of ['/', `/${encodeURIComponent(hostile)}`]) {
    const { body } = await server.get(path);
    assert.ok(!body.includes('<img'), path);
    assert.ok(body.includes('&lt;img'), path);
  }
});

test('shows the apply command that fits how the theme was asked for', async (t) => {
  const inLibrary = await serve(t, library({ harbor: theme() }));
  assert.match((await inLibrary.get('/')).body, /npx @nokeeffe\/huebox apply --theme harbor</);

  const fromFile = await serve(t, { list: () => [], load: () => theme() });
  assert.match((await fromFile.get('/')).body, /apply --palette &lt;your file&gt;</);

  const sameName = await serve(t, {
    ...library({ harbor: theme() }),
    applyCommand: 'npx @nokeeffe/huebox apply --palette mine.json',
  });
  assert.match((await sameName.get('/')).body, /apply --palette mine\.json</);
  assert.match((await sameName.get('/harbor')).body, /apply --theme harbor</);
});

test('links the other themes, marks the current one and flags broken ones', async (t) => {
  const server = await serve(t, {
    list: () => [
      { name: 'harbor', displayName: 'Harbor' },
      { name: 'dusk', displayName: 'Dusk' },
      { name: 'oops', displayName: 'Oops', error: 'bad json' },
    ],
    load: () => theme(),
  });
  const { body } = await server.get('/dusk');
  assert.match(body, /href="\/dusk" aria-current="page"/);
  assert.match(body, /href="\/harbor"/);
  assert.match(body, /href="\/oops"[^<]*>Oops <span[^>]*>needs a fix/);
  assert.doesNotMatch(body, /href="\/"/);
});

test('a palette file is linked from the saved themes, as it is not one of them', async (t) => {
  const server = await serve(t, {
    list: () => [{ name: 'harbor', displayName: 'Harbor' }],
    load: () => theme(),
    applyCommand: 'npx @nokeeffe/huebox apply --palette mine.json',
  });
  assert.match((await server.get('/harbor')).body, /href="\/">Your palette file</);
  assert.doesNotMatch((await server.get('/')).body, /Your palette file/);
});

test('a broken theme shows its message and recovers once fixed', async (t) => {
  const themes = { harbor: new Error('Unexpected token } in harbor.json') };
  const server = await serve(t, library(themes));

  const broken = await server.get('/');
  assert.equal(broken.status, 500);
  assert.match(broken.body, /Unexpected token \} in harbor\.json/);
  assert.match(broken.body, /<script>/);
  const before = await server.version();
  assert.ok(broken.body.includes(`data-version="${before}"`));

  themes.harbor = theme();
  assert.notEqual(await server.version(), before);
  assert.equal((await server.get('/')).status, 200);

  themes.harbor = theme({ colors: { ...COLORS, red: 'red' } });
  assert.match((await server.get('/')).body, /palette\.colors\.red must be/);
});

test('the version changes when, and only when, the theme does', async (t) => {
  const themes = { harbor: theme() };
  const server = await serve(t, library(themes));
  const first = await server.version('/harbor');
  assert.equal(await server.version('/harbor'), first);
  assert.ok((await server.get('/harbor')).body.includes(`data-version="${first}"`));

  themes.harbor = theme({ colors: { ...COLORS, accent: '#FF9E64' } });
  const second = await server.version('/harbor');
  assert.notEqual(second, first);
  themes.harbor = theme();
  assert.equal(await server.version('/harbor'), first);
});

test('unknown paths and malformed URLs are 404, other methods 405, HEAD is fine', async (t) => {
  const server = await serve(t, library({ harbor: theme() }));
  for (const path of ['/nope', '/a/b', '/%E0%A4%A', '/%', '/favicon.ico', '/..%2f..%2fetc']) {
    assert.equal((await server.get(path)).status, 404, path);
  }
  const posted = await server.get('/', { method: 'POST' });
  assert.equal(posted.status, 405);
  assert.equal(posted.headers.get('allow'), 'GET, HEAD');
  const head = await server.get('/', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
  assert.equal((await server.get('/_version?path=%')).status, 200);
});

test('a throwing list() never takes the server down', async (t) => {
  const server = await serve(t, {
    list: () => {
      throw new Error('themes folder is locked');
    },
    load: () => theme(),
  });
  const home = await server.get('/');
  assert.equal(home.status, 200);
  assert.match(home.body, /themes folder is locked/);
  const named = await server.get('/harbor');
  assert.equal(named.status, 500);
  assert.match(named.body, /themes folder is locked/);
  assert.ok((await server.version('/harbor')).length > 0);
});

test('survives thrown values that are not errors', async (t) => {
  const server = await serve(t, {
    list: () => [],
    load: () => {
      throw null;
    },
  });
  assert.equal((await server.get('/')).status, 500);
});

test('sends safe headers, and the CSP hash matches the one inline script', async (t) => {
  const server = await serve(t, library({ harbor: theme() }));
  for (const path of ['/', '/nope']) {
    const { headers, body } = await server.get(path);
    const scripts = [...body.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 1);
    const hash = createHash('sha256').update(scripts[0][1]).digest('base64');
    const csp = headers.get('content-security-policy');
    assert.match(csp, /default-src 'none'/);
    assert.ok(csp.includes(`script-src 'sha256-${hash}'`), csp);
    assert.match(csp, /connect-src 'self'/);
    assert.equal(headers.get('cache-control'), 'no-store');
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.doesNotMatch(body, /(src|href)="https?:|url\(|@import/);
  }
});

test('refuses requests made under another host name', async (t) => {
  const server = await serve(t, library({ harbor: theme() }));
  const status = await new Promise((resolve, reject) => {
    http.get(server.url, { headers: { host: 'evil.example' } }, (res) => resolve(res.statusCode)).on('error', reject);
  });
  assert.equal(status, 403);
});

test('listens on 127.0.0.1 only', async (t) => {
  const server = await serve(t, library({ harbor: theme() }));
  const { hostname, port } = new URL(server.url);
  assert.equal(hostname, '127.0.0.1');
  await assert.rejects(fetch(`http://[::1]:${port}/`));
});

test('close() is quick even with a kept-alive connection', async () => {
  const server = await startPreview(library({ harbor: theme() }));
  const agent = new http.Agent({ keepAlive: true });
  await new Promise((resolve) => http.get(server.url, { agent }, (res) => res.resume().on('end', resolve)));
  const started = Date.now();
  await server.close();
  assert.ok(Date.now() - started < 1000);
  agent.destroy();
});

test('a port already in use rejects', async (t) => {
  const server = await serve(t, library({ harbor: theme() }));
  const port = Number(new URL(server.url).port);
  await assert.rejects(startPreview({ ...library({ harbor: theme() }), port }), /EADDRINUSE/);
});

test('openInBrowser never throws', () => {
  // A platform whose opener is missing here, so nothing really opens.
  const platform = process.platform === 'darwin' ? 'linux' : 'darwin';
  assert.doesNotThrow(() => openInBrowser('http://127.0.0.1:1/', platform));
});
