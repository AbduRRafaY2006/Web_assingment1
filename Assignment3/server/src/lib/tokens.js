import { Ticket, ACTIVE } from '../models/Ticket.js';
import { Sequence } from '../models/Sequence.js';
import { HttpError } from './http.js';
import { queueChanged } from './events.js';

const ALREADY_ACTIVE = 'You already have an active token. Cancel it before taking another.';

/** Creates a waiting token. Shared by "Take a number", walk-ins and appointment check-in. */
export async function issueToken({ owner = null, by, ...fields }) {
  if (owner && (await Ticket.exists({ owner, status: { $in: ACTIVE } }))) throw new HttpError(409, ALREADY_ACTIVE);

  const ticket = new Ticket({ ...fields, owner, history: [{ status: 'waiting', by }] });
  // Validate before drawing a number so rejected requests leave no gaps in the sequence.
  await ticket.validate({ pathsToSkip: ['number'] });
  ticket.number = await Sequence.nextToken();
  try {
    await ticket.save();
  } catch (err) {
    if (err.code === 11000 && err.keyPattern?.owner) throw new HttpError(409, ALREADY_ACTIVE);
    throw err;
  }
  queueChanged('issued', ticket.label);
  return ticket;
}
