// Appointment rules. All times use the server's local time zone, like the "today" summary.
export const OPEN_HOUR = 9;
export const CLOSE_HOUR = 17;
export const SLOT_MINUTES = 30;
export const SLOT_CAPACITY = 2;
export const DAYS_AHEAD = 14;
export const CHECK_IN_MINUTES = 15; // before and after the slot

const MINUTE = 60_000;

/** "2026-12-28" → local midnight, or null when it is not a real date. */
export function parseDay(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [y, m, d] = text.split('-').map(Number);
  const day = new Date(y, m - 1, d);
  return day.getMonth() === m - 1 && day.getDate() === d ? day : null;
}

export function dayAfter(day, n = 1) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + n);
}

/** Every slot of a day, including past ones. Closed on Sundays. */
export function slotsOf(day) {
  if (day.getDay() === 0) return [];
  const slots = [];
  for (let min = OPEN_HOUR * 60; min < CLOSE_HOUR * 60; min += SLOT_MINUTES) {
    slots.push(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, min));
  }
  return slots;
}

export function isBookable(slot, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return slot > now && slot < dayAfter(today, DAYS_AHEAD + 1) && slotsOf(slot).some((s) => s.getTime() === slot.getTime());
}

export function checkInWindow(slot) {
  return {
    from: new Date(slot.getTime() - CHECK_IN_MINUTES * MINUTE),
    until: new Date(slot.getTime() + CHECK_IN_MINUTES * MINUTE),
  };
}
