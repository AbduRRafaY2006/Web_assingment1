export function clock(date) {
  return new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

/** Local calendar day as YYYY-MM-DD, the format the API expects. */
export function dayKey(date) {
  return new Date(date).toLocaleDateString('en-CA');
}

export function dayLabel(date) {
  return new Date(date).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

export function minutesSince(date, now = Date.now()) {
  return Math.max(0, Math.floor((now - new Date(date).getTime()) / 60_000));
}

export function duration(minutes) {
  if (minutes == null) return '—';
  if (minutes < 1) return '<1 min';
  // Round before splitting, so 119.7 gives "2 h" and not "1 h 60 min".
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export const VISITS = [
  { value: 'General', hint: 'Check-up or new concern' },
  { value: 'Follow-up', hint: 'Review after a previous visit' },
  { value: 'Vaccination', hint: 'Scheduled or walk-in shot' },
];

export const STATUS_LABEL = {
  waiting: 'Waiting',
  called: 'Called',
  done: 'Done',
  cancelled: 'Cancelled',
};

export const APPOINTMENT_LABEL = {
  booked: 'Booked',
  'checked-in': 'Checked in',
  cancelled: 'Cancelled',
  missed: 'Missed',
};

export const FILTERS = [
  { key: 'active', label: 'Active', statuses: ['waiting', 'called'] },
  { key: 'waiting', label: 'Waiting', statuses: ['waiting'] },
  { key: 'called', label: 'Called', statuses: ['called'] },
  { key: 'done', label: 'Done', statuses: ['done'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
  { key: 'all', label: 'All', statuses: [] },
];

export function filterQuery(key) {
  return (FILTERS.find((f) => f.key === key) ?? FILTERS[0]).statuses.join(',');
}

export function filterCount(key, counts) {
  const f = FILTERS.find((x) => x.key === key);
  const statuses = f.statuses.length ? f.statuses : Object.keys(counts);
  return statuses.reduce((sum, s) => sum + (counts[s] ?? 0), 0);
}
