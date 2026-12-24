import { Ticket } from '../models/Ticket.js';
import { Settings } from '../models/Settings.js';

export const SERVICE_ORDER = { priority: -1, issuedAt: 1 };

// Waiting and present: leaves out patients who have stepped away.
export function inLine(now = new Date()) {
  return { status: 'waiting', $or: [{ heldUntil: null }, { heldUntil: { $lte: now } }] };
}

// Each open counter serves one patient at a time, so the line moves openCounters at once.
export function estimateMinutes(position, settings) {
  return Math.ceil(position / settings.openCounters) * settings.avgMinutes;
}

export async function queueContext() {
  const [settings, waiting] = await Promise.all([
    Settings.current(),
    Ticket.find(inLine(), { _id: 1 }).sort(SERVICE_ORDER).lean(),
  ]);
  const positions = new Map(waiting.map((t, i) => [String(t._id), i + 1]));
  return { settings, positions };
}

export function presentSettings(settings) {
  return {
    avgMinutes: settings.avgMinutes,
    openCounters: settings.openCounters,
    intakeOpen: settings.intakeOpen !== false,
    announcement: settings.announcement ?? '',
  };
}

// Patients see other people's tokens without initials. History is only shown to staff and the owner.
export function presentTicket(ticket, viewer, ctx, { withHistory = false } = {}) {
  const isStaff = viewer?.role === 'staff';
  const mine = Boolean(viewer && ticket.owner && ticket.owner.equals(viewer._id));
  const position = ctx.positions.get(String(ticket._id)) ?? null;

  const out = {
    number: ticket.number,
    label: ticket.label,
    initials: isStaff || mine ? ticket.initials : null,
    visit: ticket.visit,
    status: ticket.status,
    priority: ticket.priority,
    counter: ticket.counter,
    issuedAt: ticket.issuedAt,
    calledAt: ticket.calledAt,
    closedAt: ticket.closedAt,
    walkIn: !ticket.owner,
    heldUntil: ticket.status === 'waiting' && ticket.heldUntil > new Date() ? ticket.heldUntil : null,
    appointment: isStaff || mine ? (ticket.appointment ?? null) : null,
    mine,
    position,
    estimatedWait: position ? estimateMinutes(position, ctx.settings) : null,
    feedback:
      (isStaff || mine) && ticket.feedback?.rating
        ? { rating: ticket.feedback.rating, comment: ticket.feedback.comment, at: ticket.feedback.at }
        : null,
    noteCount: isStaff ? (ticket.notes?.length ?? 0) : undefined,
  };
  if (withHistory && (isStaff || mine)) {
    out.history = ticket.history.map(({ status, at, counter }) => ({ status, at, counter }));
  }
  if (withHistory && isStaff) {
    out.notes = (ticket.notes ?? []).map(({ text, author, at }) => ({ text, author, at }));
  }
  return out;
}
