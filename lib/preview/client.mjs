/*
 * The page script. It stays constant so the CSP can name it by hash. It is written as ordinary functions
 * and put together from their source, so no function here may use anything from this module except the
 * other functions listed in SCRIPT.
 */
import * as logic from './logic.mjs';

// What the page looked like, kept over a reload the page does by itself.
function keepView(path, status) {
  const panel = document.querySelector('.panel');
  const open = [...document.querySelectorAll('details[open]')].map((details) => details.id);
  const view = { scroll: scrollY, panel: panel ? panel.scrollTop : 0, open, status };
  sessionStorage.setItem('huebox-view:' + path, JSON.stringify(view));
}

function restoreView() {
  const key = 'huebox-view:' + location.pathname;
  const text = sessionStorage.getItem(key);
  if (text === null) return '';
  sessionStorage.removeItem(key);
  const view = JSON.parse(text);
  for (const id of view.open) {
    const details = document.getElementById(id);
    if (details) details.open = true;
  }
  const panel = document.querySelector('.panel');
  if (panel) panel.scrollTop = view.panel;
  scrollTo(0, view.scroll);
  return view.status || '';
}

// The only HTML this script puts into the page: the warnings and results the server made. Every theme
// name, color and error message in them was escaped there (page.mjs). All else goes in as text.
function insertServerHtml(node, html) {
  node.innerHTML = html;
}

// The controls of a page that can change things.
function startStudio(token, status) {
  const find = (id) => document.getElementById(id);
  const body = document.body;
  const canSave = body.dataset.canSave === 'true';
  const theme = body.dataset.theme || null;
  const message = find('message');
  const dialog = find('name-dialog');
  const nameField = find('new-name');
  const conflict = find('conflict');
  const warnings = find('warnings');

  const rows = [...document.querySelectorAll('.pick')].map((node) => ({
    node,
    section: node.dataset.section,
    key: node.dataset.key,
    picker: node.querySelector('input[type="color"]'),
    field: node.querySelector('.hex'),
    reset: node.querySelector('.reset'),
    auto: node.querySelector('.auto'),
    bad: node.querySelector('.bad'),
    // The last color this script put in the field.
    shown: node.querySelector('.hex').value,
  }));
  let draft = { colors: {}, overrides: {} };
  for (const row of rows) {
    if (row.section === 'colors' || row.node.dataset.set === 'true') {
      draft = withColor(draft, row.section, row.key, row.shown);
    }
  }
  let saved = draft;
  let worked = {};
  let acting = '';
  let cut = '';
  let refused = '';
  let leaving = false;
  // The version of the theme's file that was last looked at; after "Keep mine" it is not the page's.
  let lastSeen = body.dataset.revision;

  const isSet = (row) => row.section !== 'colors' && draft.overrides[row.section]?.[row.key] !== undefined;
  const isDirty = () => isChanged(saved, draft);
  const hasInvalid = () => rows.some((row) => row.field.getAttribute('aria-invalid') === 'true');
  const say = (text) => {
    message.textContent = text;
  };

  function show(row, value) {
    row.shown = value;
    row.field.value = value;
    row.picker.value = pickerValue(value);
    row.field.removeAttribute('aria-invalid');
    row.bad.hidden = true;
  }

  function mark(row) {
    if (row.section === 'colors') return;
    const set = isSet(row);
    row.node.dataset.set = String(set);
    row.reset.hidden = !set;
    row.auto.hidden = set;
  }

  function refresh() {
    const buttons = buttonsFor({
      canSave,
      dirty: isDirty(),
      invalid: hasInvalid(),
      refused: refused !== '',
      acting,
      cut: cut !== '',
    });
    for (const [id, button] of Object.entries(buttons)) {
      const node = find(id);
      if (!node) continue;
      node.disabled = button.disabled;
      if (button.label) node.textContent = button.label;
      if (button.hidden !== undefined) node.hidden = button.hidden;
    }
    find('reason').textContent = buttons.apply.reason;
    find('reason').hidden = !buttons.apply.reason;
    find('create').disabled = acting !== '' || slugFrom(nameField.value) === '';
    find('editor').inert = acting !== '';

    let fine = 0;
    for (const section of document.querySelectorAll('.section')) {
      const count = section.querySelectorAll('.pick[data-set="true"]').length;
      section.querySelector('.count').textContent = count ? count + ' set' : '';
      fine += count;
    }
    find('fine').querySelector('.count').textContent = fine ? fine + ' set by hand' : '';
    find('all-auto').hidden = fine === 0;
  }

  // The banner over the buttons, with the choices that fit.
  function ask(text, choices) {
    conflict.querySelector('p').textContent = text;
    for (const button of conflict.querySelectorAll('button')) button.hidden = !choices.includes(button.id);
    conflict.hidden = false;
  }

  const fileChanged = () => ask("This theme's file changed.", ['load-file', 'keep-mine']);

  // A request that failed. A server that is gone, or a new one, means this page can do nothing more.
  function fail(error, prefix) {
    if (error.status === undefined) {
      cut = 'stopped';
      say('huebox has stopped. Run huebox preview again to go on.');
    } else if (error.status === 403) {
      cut = 'stale';
      ask(error.message, ['reload-page']);
      say('');
    } else {
      say((prefix || '') + error.message);
    }
    refresh();
  }

  async function post(route, data) {
    const response = await fetch(route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Huebox-Token': token },
      body: JSON.stringify(data),
    });
    const answer = await response.json().catch(() => ({}));
    if (response.ok) return answer;
    const error = new Error(answer.error || 'That did not work (' + response.status + ').');
    error.status = response.status;
    throw error;
  }

  const preview = latestOnly(
    () => post('/_draft', draft),
    (error, answer, isOutdated) => {
      if (error) {
        if (error.status !== 400) return fail(error);
        if (isOutdated) return;
        refused = error.message;
        say(refused);
        return refresh();
      }
      if (refused && message.textContent === refused) say('');
      refused = '';
      worked = answer.resolved;
      for (const [name, color] of Object.entries(answer.variables)) {
        document.documentElement.style.setProperty(name, color);
      }
      for (const row of rows) {
        if (row.section === 'colors' || isSet(row) || row.field.value !== row.shown) continue;
        show(row, worked[row.section][row.key]);
      }
      // Only when different, so that a screen reader is not told the same thing over and over.
      if (warnings.dataset.html !== answer.warnings) {
        warnings.dataset.html = answer.warnings;
        insertServerHtml(warnings, answer.warnings);
      }
      refresh();
    },
  );

  function change(row, value) {
    draft = withColor(draft, row.section, row.key, value);
    show(row, value);
    mark(row);
    if (!cut) say('');
    refresh();
    preview();
  }

  // Takes what is in a hex field, if it was changed.
  function commit(row) {
    if (row.field.value === row.shown) {
      show(row, row.shown);
      return refresh();
    }
    const value = parseHex(row.field.value, row.section === 'alpha');
    if (value) return change(row, value);
    row.field.setAttribute('aria-invalid', 'true');
    row.bad.hidden = false;
    refresh();
  }

  for (const row of rows) {
    row.picker.addEventListener('input', () => {
      change(row, withAlpha(row.picker.value, row.shown));
    });
    row.field.addEventListener('change', () => commit(row));
    row.field.addEventListener('blur', () => commit(row));
    row.field.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') commit(row);
      if (event.key !== 'Escape') return;
      event.preventDefault();
      show(row, row.shown);
      refresh();
    });
    row.reset?.addEventListener('click', () => {
      draft = withoutOverride(draft, row.section, row.key);
      showWorked(row);
      row.field.focus();
      refresh();
      preview();
    });
  }

  // Back to what huebox works out: the last color it said, or until it answers the one shown.
  function showWorked(row) {
    show(row, worked[row.section]?.[row.key] ?? row.shown);
    mark(row);
  }

  function resetAll() {
    const changed = rows.filter((row) => isSet(row) || (row.section !== 'colors' && row.field.ariaInvalid === 'true'));
    draft = withoutOverrides(draft);
    changed.forEach(showWorked);
    // The button goes away with the last color that was set.
    find('fine').querySelector('summary').focus();
    say('');
    refresh();
    preview();
  }

  // The hint belongs under the Fine-tune row, and a closed <details> shows nothing but that row.
  function placeHint() {
    const fine = find('fine');
    if (fine.open) fine.querySelector('summary').after(find('all-auto'));
    else fine.after(find('all-auto'));
  }

  function undo() {
    draft = saved;
    refused = '';
    say('');
    for (const row of rows) {
      const value = row.section === 'colors' ? draft.colors[row.key] : draft.overrides[row.section]?.[row.key];
      show(row, value ?? worked[row.section]?.[row.key] ?? row.shown);
      mark(row);
    }
    refresh();
    preview();
  }

  function reload(text) {
    leaving = true;
    keepView(location.pathname, text);
    location.reload();
  }

  // Sends the draft to be saved, and takes it as what is saved from then on.
  async function send() {
    const sent = draft;
    const { revision } = await post('/_save', { theme, revision: body.dataset.revision, ...sent });
    saved = sent;
    body.dataset.revision = revision;
    lastSeen = revision;
    conflict.hidden = true;
  }

  function saveFailed(error) {
    if (error.status !== 409) return fail(error, 'Not saved. ');
    ask('The file changed since this page read it, so nothing was saved.', ['load-file', 'keep-mine', 'save-copy']);
    refresh();
  }

  async function save() {
    acting = 'save';
    say('Saving...');
    refresh();
    try {
      await send();
      reload('Saved.');
    } catch (error) {
      acting = '';
      say('');
      saveFailed(error);
    }
  }

  // After saving without a reload, so the watcher does not take our own save for someone else's.
  async function adoptPage() {
    const page = await readPage();
    if (page.dataset.revision === body.dataset.revision) body.dataset.version = page.dataset.version;
  }

  async function run(action) {
    const results = find('results');
    const mustSave = action === 'apply' && isDirty();
    acting = action;
    results.textContent = '';
    say(action === 'apply' ? 'Applying...' : 'Reverting...');
    refresh();
    try {
      if (mustSave) await send();
    } catch (error) {
      acting = '';
      say('');
      return saveFailed(error);
    }
    try {
      const answer = await post('/_' + action, action === 'apply' ? { theme } : {});
      insertServerHtml(results, answer.results);
      const hasFailed = results.querySelector('.failed') !== null;
      say(describeOutcome({ action, hasSaved: mustSave, hasFailed }));
    } catch (error) {
      fail(error, mustSave ? 'Saved, but not applied. ' : '');
    }
    if (mustSave) await adoptPage().catch(() => {});
    acting = '';
    refresh();
  }

  function openDialog() {
    find('name-error').textContent = '';
    nameField.value = nameField.defaultValue;
    hint();
    dialog.showModal();
    nameField.select();
  }

  function hint() {
    const slug = slugFrom(nameField.value);
    find('name-hint').textContent = slug && slug !== nameField.value ? 'Will be saved as ' + slug : '';
    find('create').disabled = acting !== '' || slug === '';
  }

  async function create() {
    const name = slugFrom(nameField.value);
    if (!name || acting) return;
    acting = 'create';
    refresh();
    try {
      const { path } = await post('/_create', { name, ...draft });
      leaving = true;
      keepView(path, 'Saved as ' + name + '.');
      location.assign(path);
    } catch (error) {
      acting = '';
      find('name-error').textContent =
        error.status === undefined ? 'huebox has stopped. Run huebox preview again to go on.' : error.message;
      if (error.status === undefined || error.status === 403) fail(error);
      refresh();
    }
  }

  find('save')?.addEventListener('click', save);
  find('copy').addEventListener('click', openDialog);
  find('save-copy').addEventListener('click', openDialog);
  find('undo').addEventListener('click', undo);
  find('reset-all').addEventListener('click', resetAll);
  find('fine').addEventListener('toggle', placeHint);
  placeHint();
  find('apply').addEventListener('click', () => run('apply'));
  find('revert').addEventListener('click', () => run('revert'));
  find('create').addEventListener('click', create);
  find('cancel').addEventListener('click', () => dialog.close());
  nameField.addEventListener('input', hint);
  nameField.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') create();
  });
  find('keep-mine').addEventListener('click', () => {
    conflict.hidden = true;
    find('copy').focus();
  });
  find('load-file').addEventListener('click', () => reload(''));
  find('reload-page').addEventListener('click', () => location.reload());
  addEventListener('beforeunload', (event) => {
    if (leaving || !isDirty()) return;
    event.preventDefault();
    event.returnValue = '';
  });

  say(status);
  refresh();

  return {
    lost() {
      if (leaving || cut) return;
      cut = 'stopped';
      say('huebox has stopped. Run huebox preview again to go on.');
      refresh();
    },
    /** Told the version the server would send now, about once a second. */
    async seen(version) {
      if (cut === 'stopped') {
        cut = '';
        say('');
        refresh();
      }
      if (acting || leaving) return;
      const isStale = lastSeen !== body.dataset.revision;
      // Nothing of the user's to lose, so show what is there now.
      if (!isDirty() && !dialog.open) {
        if (version !== body.dataset.version || isStale) reload('');
        return;
      }
      if (version === body.dataset.version) return;
      const page = await readPage();
      if (acting || leaving) return;
      body.dataset.version = page.dataset.version;
      // The page also changes with the list of themes, which is no reason to ask.
      const revision = page.dataset.revision || '';
      if (revision === lastSeen) return;
      lastSeen = revision;
      // A save that was turned down has already asked, with one choice more.
      if (isDirty() && conflict.hidden) fileChanged();
    },
  };
}

/** The body of this page as the server would send it now. It is only read, never put into the page. */
async function readPage() {
  const response = await fetch(location.pathname, { cache: 'no-store' });
  return new DOMParser().parseFromString(await response.text(), 'text/html').body;
}

// Asks once a second whether the page would be different now.
function watch(studio) {
  const url = '/_version?path=' + encodeURIComponent(location.pathname);
  let timer;
  let busy = false;
  const poll = async () => {
    clearTimeout(timer);
    if (document.hidden || busy) return;
    busy = true;
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (response.ok) {
        const version = await response.text();
        if (studio) await studio.seen(version);
        else if (version !== document.body.dataset.version) {
          keepView(location.pathname, '');
          location.reload();
          return;
        }
      }
    } catch {
      // The preview was stopped; keep the page as it is, and say so if it has controls.
      studio?.lost();
    }
    busy = false;
    timer = setTimeout(poll, 1000);
  };
  document.addEventListener('visibilitychange', poll);
  timer = setTimeout(poll, 1000);
}

function main() {
  const status = restoreView();
  const token = document.querySelector('meta[name=huebox-token]');
  watch(token ? startStudio(token.content, status) : null);
}

const PARTS = [...Object.values(logic), keepView, restoreView, insertServerHtml, startStudio, readPage, watch, main];

// The browser reads line ends as \n before it hashes the script, whatever the files were checked out with.
export const SCRIPT = `\n(() => {\n${PARTS.join('\n\n')}\n\nmain();\n})();\n`.replace(/\r\n?/g, '\n');
