import { loadCSS } from './aem.js';

/*
 * Pick an available date, soonest first, and a time window if the date has any.
 * Reusable: the caller passes the dates (the shape scripts/date-slots.js returns) and the text.
 */

const PAGE_SIZE = 6;

let idCount = 0;
const nextId = (name) => {
  idCount += 1;
  return `date-picker-${name}-${idCount}`;
};

function create(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

/** "Fri, Dec 18" */
function formatDate(date) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day)
    .toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function buildOption(group, value, label, full, tag) {
  const input = create('input', 'date-picker-input');
  Object.assign(input, {
    type: 'radio', id: nextId('option'), name: group, value, disabled: full,
  });
  const name = create('span', 'date-picker-name', label);
  name.id = nextId('name');
  input.setAttribute('aria-labelledby', name.id);
  const option = create('label', 'date-picker-option', input, name);
  option.htmlFor = input.id;
  if (tag) {
    const note = create('span', 'date-picker-tag', tag);
    note.id = nextId('tag');
    input.setAttribute('aria-describedby', note.id);
    option.append(note);
  }
  return option;
}

/**
 * @param {object} options
 * @param {{date: string, full: boolean, windows: {label: string, full: boolean}[]}[]} options.dates
 * @param {object} options.labels heading, note, soonest, full, more, windows, none, required,
 *   fullDates (with {dates}) and chosen (with {choice})
 * @param {{date: string, window: string}} [options.value] Earlier choice, used if still open
 * @param {() => void} [options.onChange] Called when the visitor changes the date or window
 * @returns {Promise<{element: Element, getValue: Function, clear: Function, focus: Function}>}
 *   getValue() returns { date, window, label }, or null with no date chosen
 */
export default async function buildDatePicker({
  dates, labels, value, onChange = () => {},
}) {
  await loadCSS(`${window.hlx.codeBasePath}/styles/date-picker.css`);

  const dateGroup = nextId('dates');
  const windowGroup = nextId('windows');
  const soonest = dates.findIndex(({ full }) => !full);
  const options = dates.map(({ date, full }, i) => {
    const tag = (full && labels.full) || (i === soonest && labels.soonest) || '';
    return buildOption(dateGroup, date, formatDate(date), full, tag);
  });
  const inputs = options.map((option) => option.querySelector('input'));

  const note = create('p', 'date-picker-note', labels.note);
  note.id = nextId('note');
  const fullDates = create('p', 'date-picker-hidden-text');
  fullDates.id = nextId('full');
  const dateList = create('div', 'date-picker-list', ...options);
  const more = create('button', 'date-picker-more', labels.more);
  more.type = 'button';
  const none = create('p', 'date-picker-none', labels.none);
  none.tabIndex = -1;
  const dateFields = create('fieldset', '', create('legend', '', labels.heading), note);
  dateFields.setAttribute('aria-describedby', `${note.id} ${fullDates.id}`);
  if (soonest < 0) dateFields.append(none);
  else dateFields.append(dateList, more, fullDates);

  const windowList = create('div', 'date-picker-list');
  const windowFields = create('fieldset', '', create('legend', '', labels.windows), windowList);
  windowFields.hidden = true;

  const status = create('p', 'date-picker-hidden-text');
  status.setAttribute('role', 'status');
  const element = create('div', 'date-picker', dateFields, windowFields, status);

  const getValue = () => {
    const date = inputs.find((input) => input.checked)?.value;
    if (!date) return null;
    const time = windowList.querySelector('input:checked')?.value || '';
    return { date, window: time, label: [formatDate(date), time].filter(Boolean).join(', ') };
  };

  const updateRequired = () => {
    inputs[soonest]?.setCustomValidity(getValue() ? '' : labels.required);
  };

  const showWindows = (wanted) => {
    const windows = dates.find(({ date }) => date === getValue()?.date)?.windows || [];
    const open = windows.filter(({ full }) => !full);
    const chosen = open.find(({ label }) => label === wanted) || open[0];
    windowList.replaceChildren(...windows.map((item) => {
      const option = buildOption(windowGroup, item.label, item.label, item.full, item.full ? labels.full : '');
      option.querySelector('input').checked = item === chosen;
      return option;
    }));
    windowFields.hidden = !windows.length;
  };

  let shown = 0;
  const showDates = (count) => {
    shown = Math.min(count, dates.length);
    options.forEach((option, i) => {
      option.hidden = i >= shown;
    });
    more.hidden = shown === dates.length;
    const full = dates.slice(0, shown).filter((item) => item.full);
    fullDates.textContent = full.length
      ? labels.fullDates.replace('{dates}', full.map(({ date }) => formatDate(date)).join('; '))
      : '';
  };

  const changed = () => {
    updateRequired();
    status.textContent = labels.chosen.replace('{choice}', getValue().label);
    onChange();
  };

  // a window the visitor picked is kept when the date changes; a preselected one is not
  let pickedWindow = '';
  dateList.addEventListener('change', () => {
    showWindows(pickedWindow);
    changed();
  });
  windowList.addEventListener('change', (e) => {
    pickedWindow = e.target.value;
    changed();
  });
  more.addEventListener('click', () => {
    const before = shown;
    showDates(shown + PAGE_SIZE);
    const next = inputs.slice(before, shown).find((input) => !input.disabled);
    if (next) next.focus();
    else if (more.hidden) inputs[soonest].focus();
  });

  const saved = dates.findIndex(({ date, full }) => date === value?.date && !full);
  if (saved >= 0) {
    inputs[saved].checked = true;
    showWindows(value.window);
  }
  showDates(Math.max(PAGE_SIZE, soonest + 1, saved + 1));
  updateRequired();

  return {
    element,
    getValue,
    clear: () => {
      inputs.forEach((input) => {
        input.checked = false;
      });
      pickedWindow = '';
      showWindows();
      status.textContent = '';
      updateRequired();
    },
    focus: () => (inputs[soonest] || none).focus(),
  };
}
