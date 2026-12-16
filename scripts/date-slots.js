/*
 * Upcoming dates from authored rules, soonest first.
 * Rule rows have the columns rule, value and capacity (see docs/store.md, "Installation dates").
 * Bookings are simulated, so some dates show as full.
 */

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DEFAULTS = { lead_days: 1, days_ahead: 30, max_bookings: 0 };

const text = (value) => String(value ?? '').trim();
const wholeNumber = (value) => (/^\d+$/.test(text(value)) ? Number(text(value)) : null);

/** A local date as YYYY-MM-DD. */
function toIsoDate(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  return toIsoDate(new Date(year, month - 1, day)) === value;
}

function readRules(rows) {
  const rules = {
    ...DEFAULTS, weekdays: new Set(), dates: new Set(), windows: [],
  };
  rows.forEach((row) => {
    const rule = text(row.rule).toLowerCase();
    const value = text(row.value);
    const capacity = text(row.capacity) ? wholeNumber(row.capacity) : Infinity;
    const weekday = DAYS.indexOf(value.toLowerCase());
    if (!rule && !value) return;
    if (rule in DEFAULTS && wholeNumber(value) !== null) rules[rule] = wholeNumber(value);
    else if (rule === 'closed_weekday' && weekday >= 0) rules.weekdays.add(weekday);
    else if (rule === 'closed_date' && isIsoDate(value)) rules.dates.add(value);
    else if (rule === 'window' && value && capacity !== null) rules.windows.push({ label: value, capacity });
    else {
      // eslint-disable-next-line no-console
      console.warn('date-slots: skipped a rule that could not be read', row);
    }
  });
  return rules;
}

/** Simulated bookings from 0 to max. The same date and window always give the same number. */
function bookings(date, label, max) {
  const size = 67108859;
  const hash = [...`${label} ${date}`]
    .reduce((sum, char) => ((sum + char.codePointAt(0)) ** 2 + 48271) % size, 7);
  return Math.floor((hash / size) * (max + 1));
}

/**
 * @param {object[]} rows Rule rows
 * @param {Date} [today]
 * @returns {{date: string, full: boolean, windows: {label: string, full: boolean}[]}[]}
 */
export default function upcomingDates(rows, today = new Date()) {
  const rules = readRules(rows);
  const result = [];
  for (let days = rules.lead_days; days <= rules.days_ahead; days += 1) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
    const date = toIsoDate(day);
    if (!rules.weekdays.has(day.getDay()) && !rules.dates.has(date)) {
      const windows = rules.windows.map(({ label, capacity }) => ({
        label,
        full: bookings(date, label, rules.max_bookings) >= capacity,
      }));
      result.push({ date, full: windows.length > 0 && windows.every(({ full }) => full), windows });
    }
  }
  return result;
}
