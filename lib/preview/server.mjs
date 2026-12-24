/*
 * Serves the preview on this computer. Nothing is cached: every request loads the theme again, and the
 * open page reloads itself when what it would be sent has changed.
 */
import { spawn } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import http from 'node:http';

import { SCRIPT } from './client.mjs';
import {
  cssVariables,
  loadErrorPage,
  notFoundPage,
  renderPreview,
  resolvedColors,
  resultList,
  warningList,
} from './page.mjs';
import { NO_APPS_FOUND, NOTHING_TO_REVERT } from '../report.mjs';

const messageOf = (error) => String(error?.message ?? error);

const MAX_BODY = 64 * 1024;
// What an error's code means to the page. Any other error is a fault here, not in the request.
const STATUS = { INVALID: 400, UNKNOWN: 404, CHANGED: 409, BUILT_IN: 409, TAKEN: 409, TOO_LARGE: 413 };

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string';
const isTheme = (value) => value === null || isText(value);

// Colors are worked out here, not in the browser: one source of truth, and one hashed script is enough for the CSP.
// Each route: the fields its body must have, no more and no fewer, and what it answers with.
const COLOR_FIELDS = { colors: isObject, overrides: isObject };
const ROUTES = {
  '/_draft': {
    fields: COLOR_FIELDS,
    act(studio, draft) {
      const { palette, warnings } = studio.draft(draft);
      return { variables: cssVariables(palette), resolved: resolvedColors(palette), warnings: warningList(warnings) };
    },
  },
  '/_save': {
    fields: { theme: isTheme, revision: isText, ...COLOR_FIELDS },
    act: (studio, { theme, revision, ...draft }) => studio.save(theme ?? undefined, draft, revision),
  },
  '/_create': {
    fields: { name: isText, ...COLOR_FIELDS },
    act: (studio, { name, ...draft }) => ({ path: `/${studio.create(name, draft)}` }),
  },
  '/_apply': {
    fields: { theme: isTheme },
    act: (studio, { theme }) => ({ results: resultList(studio.apply(theme ?? undefined), NO_APPS_FOUND) }),
  },
  '/_revert': {
    fields: {},
    act: (studio) => ({ results: resultList(studio.revert(), NOTHING_TO_REVERT) }),
  },
};

const CSP = [
  "default-src 'none'",
  `script-src 'sha256-${createHash('sha256').update(SCRIPT).digest('base64')}'`,
  "style-src 'unsafe-inline'",
  'img-src data:',
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

function themeNameFrom(path) {
  try {
    return decodeURIComponent(path.slice(1));
  } catch {
    return null;
  }
}

function pageFor(path, { list, load, applyCommand, studio, token }) {
  const name = path === '/' ? undefined : themeNameFrom(path);
  if (name === null || !path.startsWith('/') || (name !== undefined && path.slice(1).includes('/'))) {
    return { status: 404, html: notFoundPage() };
  }

  try {
    let themes = [];
    let notice;
    try {
      themes = list();
    } catch (error) {
      // The requested theme does not depend on the library, so it can still be shown.
      if (name !== undefined) throw error;
      notice = `The saved themes could not be listed: ${messageOf(error)}`;
    }
    if (name !== undefined && !themes.some((theme) => theme.name === name)) {
      return { status: 404, html: notFoundPage() };
    }
    // With a studio, the palette and its revision come from the same read of the file.
    const opened = studio?.open(name);
    const input = opened ? opened.input : load(name);
    const session = opened && { token, theme: name ?? '', revision: opened.revision, canSave: opened.canSave };
    const isRequested = name === undefined;
    const html = renderPreview({ input, themes, isRequested, name, applyCommand, notice, studio: session });
    return { status: 200, html };
  } catch (error) {
    return { status: 500, html: loadErrorPage(messageOf(error)) };
  }
}

// Puts the page's own hash into it, for the script to compare against.
function versioned(page) {
  const version = createHash('sha256').update(page.html).digest('hex').slice(0, 16);
  return { ...page, version, html: page.html.replace('data-version=""', `data-version="${version}"`) };
}

// No CORS headers, ever: without them another site can neither read an answer nor send the token.
function respond(request, response, status, type, body, extra = {}) {
  response.writeHead(status, {
    'Content-Type': `${type}; charset=utf-8`,
    'Content-Length': Buffer.byteLength(body),
    'Content-Security-Policy': CSP,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Cross-Origin-Opener-Policy': 'same-origin',
    ...extra,
  });
  response.end(request.method === 'HEAD' ? undefined : body);
}

const respondJson = (request, response, status, data, extra) =>
  respond(request, response, status, 'application/json', JSON.stringify(data), extra);

// A refused request's body is not wanted, so the connection does not stay open for the rest of it.
const refuse = (request, response, status, message) =>
  respondJson(request, response, status, { error: message }, { Connection: 'close' });

// A web page elsewhere can point its own host name at 127.0.0.1 and read what is served here.
function isOwnHost(request) {
  const port = request.socket.localPort;
  return [`127.0.0.1:${port}`, `localhost:${port}`].includes(request.headers.host);
}

// Digests are compared, which are of one length whatever was sent, in a time that tells nothing.
const digest = (text) => createHash('sha256').update(text).digest();
const isToken = (sent, token) => timingSafeEqual(digest(String(sent ?? '')), digest(token));

/** Why a request that changes things is turned away, or undefined when it may go ahead. */
function refusalOf({ headers }, token) {
  const site = headers['sec-fetch-site'];
  if (headers.origin !== `http://${headers.host}` || (site !== undefined && site !== 'same-origin')) {
    return [403, 'Only the preview page itself can do this.'];
  }
  if (!isToken(headers['x-huebox-token'], token)) {
    return [403, 'This page is from an earlier preview. Reload it and try again.'];
  }
  if (headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return [415, 'The request has to be application/json.'];
  }
  return undefined;
}

const invalid = (message) => Object.assign(new Error(message), { code: 'INVALID' });
const tooLarge = () => Object.assign(new Error('The request is too large.'), { code: 'TOO_LARGE' });

/** The body as text. Stops reading past the limit, and drops a client that takes longer than `timeout`. */
function readBody(request, timeout) {
  return new Promise((resolve, reject) => {
    if (Number(request.headers['content-length']) > MAX_BODY) return reject(tooLarge());
    const chunks = [];
    let size = 0;
    const timer = setTimeout(() => request.destroy(), timeout);
    const settle = (action, value) => {
      clearTimeout(timer);
      action(value);
    };
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size <= MAX_BODY) return chunks.push(chunk);
      request.pause();
      settle(reject, tooLarge());
    });
    request.on('end', () => settle(resolve, Buffer.concat(chunks).toString('utf8')));
    request.on('error', (error) => settle(reject, error));
    request.on('close', () => settle(reject, new Error('The request was cut off.')));
  });
}

/** The body as the route takes it: an object with exactly its fields, each of the right kind. */
function parseBody(text, fields) {
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw invalid('The request is not valid JSON.');
  }
  if (!isObject(body)) throw invalid('The request has to be a JSON object.');
  const unknown = Object.keys(body).find((key) => !Object.hasOwn(fields, key));
  if (unknown !== undefined) throw invalid(`The request has a field huebox does not know: ${unknown}`);
  for (const [key, isValid] of Object.entries(fields)) {
    if (!Object.hasOwn(body, key) || !isValid(body[key])) throw invalid(`The request needs a valid "${key}".`);
  }
  return body;
}

async function change(request, response, route, { studio, bodyTimeout }) {
  try {
    const body = parseBody(await readBody(request, bodyTimeout), route.fields);
    respondJson(request, response, 200, route.act(studio, body));
  } catch (error) {
    // The client is gone, so there is nobody to answer.
    if (request.socket.destroyed) return;
    const status = Object.hasOwn(STATUS, error?.code) ? STATUS[error.code] : 500;
    if (status === 413) return refuse(request, response, status, messageOf(error));
    respondJson(request, response, status, { error: messageOf(error) });
  }
}

async function handle(request, response, source) {
  const { studio, token } = source;
  const isChange = studio !== undefined && request.method === 'POST';
  if (!isOwnHost(request)) {
    if (isChange) return refuse(request, response, 403, 'Forbidden');
    return respond(request, response, 403, 'text/plain', 'Forbidden', { Connection: 'close' });
  }

  const [path, query = ''] = request.url.split('?', 2);
  if (isChange) {
    const refusal = refusalOf(request, token);
    if (refusal) return refuse(request, response, ...refusal);
    if (Object.hasOwn(ROUTES, path)) return change(request, response, ROUTES[path], source);
  }
  const allow = studio && Object.hasOwn(ROUTES, path) ? 'POST' : 'GET, HEAD';
  if (allow === 'POST' || (request.method !== 'GET' && request.method !== 'HEAD')) {
    return respond(request, response, 405, 'text/plain', 'Method not allowed', { Allow: allow });
  }

  if (path === '/_version') {
    const target = new URLSearchParams(query).get('path') ?? '/';
    return respond(request, response, 200, 'text/plain', versioned(pageFor(target, source)).version);
  }
  const page = versioned(pageFor(path, source));
  return respond(request, response, page.status, 'text/html', page.html);
}

/**
 * Serves the preview on 127.0.0.1 and resolves to { url, close() }. With a `studio` (see studio.mjs)
 * the page can also change things; without one it is read-only. `bodyTimeout` is in milliseconds.
 */
export function startPreview({ list, load, port = 0, applyCommand, studio, bodyTimeout = 10_000 }) {
  const sockets = new Set();
  // New for every preview and only ever put into the page. Another account on this computer can open the
  // page while it runs and so get it. That is accepted: the page can save, apply and revert themes, but
  // not read files or run code.
  const token = studio && randomBytes(32).toString('base64url');
  const source = { list, load, applyCommand, studio, token, bodyTimeout };
  const server = http.createServer((request, response) => {
    handle(request, response, source).catch(() => response.destroy());
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });

  const close = () =>
    new Promise((resolve) => {
      server.close(() => resolve());
      for (const socket of sockets) socket.destroy();
    });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve({ url: `http://127.0.0.1:${server.address().port}/`, close });
    });
  });
}

/** Opens the preview in the default browser, if there is a way to. Never throws or waits. */
export function openInBrowser(url, platform = process.platform) {
  const [command, args] =
    platform === 'win32'
      ? // The empty argument is the window title; cmd would otherwise read a quoted URL as one.
        [process.env.ComSpec || 'cmd', ['/c', 'start', '', url.replace(/[&|<>^]/g, '^$&')]]
      : [platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
  } catch {
    // The address is printed too, so it can be opened by hand.
  }
}
