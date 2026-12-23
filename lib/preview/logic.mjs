/*
 * The parts of the studio's script that need no page, so that they can be tested in Node. Their source is
 * put into the script as it is (client.mjs), so each one uses only its arguments, the others here and
 * what every browser has.
 */

/** A typed color as #rrggbb, or null. `alpha` also allows #rrggbbaa. */
export function parseHex(text, alpha) {
  const digits = text.trim().replace(/^#/, '');
  if (!/^[0-9a-f]+$/i.test(digits)) return null;
  if (digits.length === 3) return '#' + digits.replace(/./g, '$&$&');
  return digits.length === 6 || (alpha && digits.length === 8) ? '#' + digits : null;
}

/** What a color input can show: no alpha, lowercase. */
export function pickerValue(hex) {
  return hex.slice(0, 7).toLowerCase();
}

/** The color picked in a color input, keeping how see-through the old one was. */
export function withAlpha(picked, previous) {
  return picked + previous.slice(7);
}

/** A theme name made from what was typed. */
export function slugFrom(text) {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/*
 * A draft is what the server takes: { colors, overrides }, the overrides only those set by hand.
 * `section` is 'colors' or a section of the overrides. None of these functions changes the draft given.
 */
export function withColor(draft, section, key, value) {
  const next = JSON.parse(JSON.stringify(draft));
  if (section === 'colors') next.colors[key] = value;
  else next.overrides[section] = { ...next.overrides[section], [key]: value };
  return next;
}

export function withoutOverride(draft, section, key) {
  const next = JSON.parse(JSON.stringify(draft));
  if (next.overrides[section]) delete next.overrides[section][key];
  if (next.overrides[section] && Object.keys(next.overrides[section]).length === 0) delete next.overrides[section];
  return next;
}

export function withoutOverrides(draft) {
  return { colors: { ...draft.colors }, overrides: {} };
}

/** Whether two drafts would save differently. The case of a color does not count. */
export function isChanged(saved, current) {
  const listed = (draft) =>
    [['colors', draft.colors], ...Object.entries(draft.overrides)]
      .flatMap(([section, values]) =>
        Object.entries(values).map(([key, value]) => section + '.' + key + '=' + value.toLowerCase()),
      )
      .sort()
      .join();
  return listed(saved) !== listed(current);
}

/**
 * How the buttons are. `acting` names the request that is running, or is empty; `invalid` is a field
 * that is not a color, `refused` a draft the server turned down, `cut` a server that cannot be asked.
 */
export function buttonsFor({ canSave, dirty, invalid, refused, acting, cut }) {
  const blocked = acting !== '' || cut;
  const broken = invalid || refused;
  let reason = '';
  if (dirty && !canSave) reason = 'Save it as a new theme first.';
  else if (dirty && broken) reason = 'Fix the color first.';
  let apply = dirty && canSave ? 'Save and apply' : 'Apply to my apps';
  if (acting === 'apply') apply = 'Applying...';
  return {
    save: { disabled: blocked || broken || !dirty || !canSave },
    copy: { disabled: blocked || broken },
    undo: { disabled: blocked, hidden: !dirty && !invalid },
    apply: { disabled: blocked || reason !== '', label: apply, reason: cut ? '' : reason },
    revert: { disabled: blocked, label: acting === 'revert' ? 'Reverting...' : 'Revert my apps' },
  };
}

/** What to say once the apps were themed or put back; `hasSaved` when the theme was saved first. */
export function describeOutcome({ action, hasSaved, hasFailed }) {
  const done = action === 'apply' ? 'Applied.' : 'Reverted.';
  return (hasSaved ? 'Saved. ' : '') + (hasFailed ? 'Some apps failed. See the list.' : done);
}

/**
 * Returns `ask()`, which has `send` make one request at a time. Asked again while one is running, it
 * sends once more afterwards, so the last answer is always for the latest values and no older answer can
 * arrive after it. `receive(error, answer, isOutdated)` gets each one.
 */
export function latestOnly(send, receive) {
  let running = false;
  let again = false;
  return async function ask() {
    again = true;
    if (running) return;
    running = true;
    while (again) {
      again = false;
      try {
        const answer = await send();
        receive(null, answer, again);
      } catch (error) {
        receive(error, null, again);
      }
    }
    running = false;
  };
}
