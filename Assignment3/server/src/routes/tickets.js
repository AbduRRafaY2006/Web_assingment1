import { Router } from 'express';
import { Ticket, STATUSES, VISITS, TRANSITIONS, ACTIVE } from '../models/Ticket.js';
import { Sequence } from '../models/Sequence.js';
import { Settings } from '../models/Settings.js';
import { HttpError } from '../lib/http.js';
import { queueChanged } from '../lib/events.js';
import { queueContext, presentTicket, presentSettings, SERVICE_ORDER } from '../lib/queue.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

async function findByNumber(raw) {
  if (!/^\d{1,6}$/.test(raw)) throw new HttpError(400, 'Token number must be a whole number.');
  const ticket = await Ticket.findOne({ number: Number(raw) });
  if (!ticket) throw new HttpError(404, `Token A-${raw} was not found.`);
  return ticket;
}

function checkCounter(counter, settings) {
  if (!Number.isInteger(counter) || counter < 1 || counter > settings.openCounters) {
    throw new HttpError(422, `Choose a counter from 1 to ${settings.openCounters}.`, {
      counter: `Choose a counter from 1 to ${settings.openCounters}.`,
    });
  }
}

async function assertCounterFree(counter) {
  const busy = await Ticket.findOne({ status: 'called', counter }, { number: 1 });
  if (busy) {
    throw new HttpError(409, `Counter ${counter} is still serving A-${busy.number}. Close that visit first.`);
  }
}

router.get('/', async (req, res) => {
  const { status = '', visit = '', q = '', mine = '' } = req.query;
  const isStaff = req.user.role === 'staff';
  const filter = {};

  if (status) {
    const wanted = String(status).split(',');
    const bad = wanted.find((s) => !STATUSES.includes(s));
    if (bad) throw new HttpError(400, `Unknown status "${bad}".`);
    filter.status = { $in: wanted };
  }
  if (visit) {
    if (!VISITS.includes(visit)) throw new HttpError(400, `Unknown visit type "${visit}".`);
    filter.visit = visit;
  }
  if (mine === 'true') filter.owner = req.user._id;

  const term = String(q).trim().toUpperCase().replace(/^A-?/, '');
  if (term) {
    if (/^\d{1,6}$/.test(term)) {
      filter.$expr = { $regexMatch: { input: { $toString: '$number' }, regex: `^${term}` } };
    } else if (isStaff && /^[A-Z]{1,3}$/.test(term)) {
      filter.initials = { $regex: `^${term}` };
    } else {
      filter._id = null;
    }
  }

  const [tickets, ctx, totals] = await Promise.all([
    Ticket.find(filter).sort({ number: 1 }),
    queueContext(),
    Ticket.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);

  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const { _id, n } of totals) counts[_id] = n;

  res.json({
    tickets: tickets.map((t) => presentTicket(t, req.user, ctx)),
    counts,
    settings: presentSettings(ctx.settings),
  });
});

router.get('/:number', async (req, res) => {
  const ticket = await findByNumber(req.params.number);
  res.json({ ticket: presentTicket(ticket, req.user, await queueContext(), { withHistory: true }) });
});

router.post('/', async (req, res) => {
  const isStaff = req.user.role === 'staff';
  const body = req.body ?? {};

  if (!isStaff && !(await Settings.current()).intakeOpen) {
    throw new HttpError(409, 'The clinic is not taking new numbers right now. Please ask at the front desk.');
  }
  if (!isStaff && (await Ticket.exists({ owner: req.user._id, status: { $in: ACTIVE } }))) {
    throw new HttpError(409, 'You already have an active token. Cancel it before taking another.');
  }

  const ticket = new Ticket({
    initials: isStaff ? body.initials : req.user.initials,
    visit: body.visit,
    owner: isStaff ? null : req.user._id,
    history: [{ status: 'waiting', by: req.user._id }],
  });
  // Validate before drawing a number so rejected requests leave no gaps in the sequence.
  await ticket.validate({ pathsToSkip: ['number'] });
  ticket.number = await Sequence.nextToken();

  try {
    await ticket.save();
  } catch (err) {
    if (err.code === 11000 && err.keyPattern?.owner) {
      throw new HttpError(409, 'You already have an active token. Cancel it before taking another.');
    }
    throw err;
  }

  queueChanged('issued', ticket.label);
  res
    .status(201)
    .location(`/api/tickets/${ticket.number}`)
    .json({ ticket: presentTicket(ticket, req.user, await queueContext()) });
});

router.patch('/:number', async (req, res) => {
  const body = req.body ?? {};
  const keys = Object.keys(body);
  const allowed = ['status', 'priority', 'counter'];
  if (keys.length === 0) throw new HttpError(400, 'Send at least one of: status, priority.');
  const unknown = keys.filter((k) => !allowed.includes(k));
  if (unknown.length) throw new HttpError(400, `These fields cannot be changed: ${unknown.join(', ')}.`);

  const ticket = await findByNumber(req.params.number);
  const isStaff = req.user.role === 'staff';

  if (!isStaff) {
    const own = ticket.owner?.equals(req.user._id);
    if (!own || keys.length !== 1 || body.status !== 'cancelled') {
      throw new HttpError(403, 'Patients can only cancel their own token.');
    }
  }

  const now = new Date();

  if (body.priority !== undefined) {
    if (typeof body.priority !== 'boolean') {
      throw new HttpError(422, 'Priority must be true or false.', { priority: 'Priority must be true or false.' });
    }
    if (ticket.status !== 'waiting') throw new HttpError(409, 'Only waiting tokens can change priority.');
    ticket.priority = body.priority;
  }

  if (body.status !== undefined) {
    const next = body.status;
    if (!STATUSES.includes(next)) {
      throw new HttpError(422, 'Unknown status.', { status: `Use one of: ${STATUSES.join(', ')}.` });
    }
    if (!TRANSITIONS[ticket.status].includes(next)) {
      throw new HttpError(409, `A ${ticket.status} token cannot be changed to ${next}.`);
    }
    if (next === 'called') {
      checkCounter(body.counter, await Settings.current());
      await assertCounterFree(body.counter);
      ticket.counter = body.counter;
      ticket.calledAt = now;
    } else {
      ticket.closedAt = now;
    }
    ticket.status = next;
    ticket.history.push({ status: next, at: now, by: req.user._id, counter: ticket.counter });
  } else if (body.counter !== undefined) {
    throw new HttpError(400, 'A counter is only set when calling a token.');
  }

  await ticket.save();
  queueChanged(body.status ?? 'priority', ticket.label);
  res.json({ ticket: presentTicket(ticket, req.user, await queueContext(), { withHistory: true }) });
});

// Patients rate their own finished visit, once.
router.post('/:number/feedback', async (req, res) => {
  const ticket = await findByNumber(req.params.number);
  if (!ticket.owner?.equals(req.user._id)) throw new HttpError(403, 'You can only rate your own visits.');
  if (ticket.status !== 'done') throw new HttpError(409, 'You can rate a visit once it is done.');
  if (ticket.feedback?.rating) throw new HttpError(409, 'You already rated this visit.');

  const { rating, comment = '' } = req.body ?? {};
  const fields = {};
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) fields.rating = 'Choose 1 to 5 stars.';
  if (typeof comment !== 'string' || comment.trim().length > 300) fields.comment = 'Keep comments under 300 characters.';
  if (Object.keys(fields).length) throw new HttpError(422, Object.values(fields)[0], fields);

  ticket.feedback = { rating, comment: comment.trim(), at: new Date() };
  await ticket.save();
  queueChanged('feedback', ticket.label);
  res.status(201).json({ ticket: presentTicket(ticket, req.user, await queueContext(), { withHistory: true }) });
});

// Staff-only private notes on a token (e.g. "needs wheelchair", "interpreter requested").
router.post('/:number/notes', requireRole('staff'), async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 300) {
    throw new HttpError(422, 'Write a note of 1 to 300 characters.', { text: 'Write a note of 1 to 300 characters.' });
  }
  const ticket = await findByNumber(req.params.number);
  ticket.notes.push({ text, author: req.user.username, at: new Date() });
  await ticket.save();
  queueChanged('note', ticket.label);
  res.status(201).json({ ticket: presentTicket(ticket, req.user, await queueContext(), { withHistory: true }) });
});

router.delete('/:number', requireRole('staff'), async (req, res) => {
  const ticket = await findByNumber(req.params.number);
  if (ACTIVE.includes(ticket.status)) {
    throw new HttpError(409, `${ticket.label} is still ${ticket.status}. Close it before deleting.`);
  }
  await ticket.deleteOne();
  queueChanged('deleted', ticket.label);
  res.status(204).end();
});

export const queueRouter = Router();

// Atomically claims the first waiting token, so two staff pressing "Call next" never get the same patient.
queueRouter.post('/next', requireRole('staff'), async (req, res) => {
  const counter = req.body?.counter;
  checkCounter(counter, await Settings.current());
  await assertCounterFree(counter);

  const now = new Date();
  const ticket = await Ticket.findOneAndUpdate(
    { status: 'waiting' },
    {
      $set: { status: 'called', counter, calledAt: now },
      $push: { history: { status: 'called', at: now, by: req.user._id, counter } },
      $inc: { __v: 1 },
    },
    { sort: SERVICE_ORDER, returnDocument: 'after' },
  );
  if (!ticket) throw new HttpError(409, 'Nobody is waiting.');

  queueChanged('called', ticket.label);
  res.json({ ticket: presentTicket(ticket, req.user, await queueContext(), { withHistory: true }) });
});

export default router;
