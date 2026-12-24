import { Router } from 'express';
import mongoose from 'mongoose';
import { Appointment } from '../models/Appointment.js';
import { HttpError } from '../lib/http.js';
import { queueChanged } from '../lib/events.js';
import { presentTicket, queueContext } from '../lib/queue.js';
import { issueToken } from '../lib/tokens.js';
import { checkInWindow, CHECK_IN_MINUTES, dayAfter, isBookable, parseDay, SLOT_CAPACITY, slotsOf } from '../lib/schedule.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

// A booking whose check-in window has passed counts as missed, even before the database says so.
const lapsedBefore = (now) => new Date(now.getTime() - CHECK_IN_MINUTES * 60_000);
const statusOf = (a, now) => (a.status === 'booked' && a.slot < lapsedBefore(now) ? 'missed' : a.status);

function present(a, viewer, now = new Date()) {
  const { from, until } = checkInWindow(a.slot);
  return {
    id: String(a._id),
    visit: a.visit,
    slot: a.slot,
    status: statusOf(a, now),
    checkInFrom: from,
    checkInUntil: until,
    token: a.ticketNumber ? `A-${a.ticketNumber}` : null,
    initials: viewer.role === 'staff' ? (a.patient?.initials ?? null) : undefined,
  };
}

function dayFrom(text) {
  const day = parseDay(text);
  if (!day) throw new HttpError(400, 'Send a date like 2026-12-28.');
  return day;
}

// Patients only reach their own appointments. Staff reach all of them.
async function findOwn(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'That is not an appointment id.');
  const appointment = await Appointment.findById(req.params.id).populate('patient', 'initials');
  if (!appointment) throw new HttpError(404, 'Appointment not found.');
  if (req.user.role !== 'staff' && !appointment.patient?._id.equals(req.user._id)) {
    throw new HttpError(403, 'You can only change your own appointments.');
  }
  return appointment;
}

// Patient: my latest appointments. Staff: everyone on ?date=.
router.get('/', async (req, res) => {
  const isStaff = req.user.role === 'staff';
  let query;
  if (isStaff) {
    const day = dayFrom(req.query.date);
    query = Appointment.find({ slot: { $gte: day, $lt: dayAfter(day) } }).sort({ slot: 1, seat: 1 }).populate('patient', 'initials');
  } else {
    query = Appointment.find({ patient: req.user._id }).sort({ slot: -1 }).limit(20);
  }
  const rows = await query.lean();
  res.json({ appointments: rows.map((a) => present(a, req.user)) });
});

// Free places per slot. Shows numbers only, never who booked.
router.get('/slots', async (req, res) => {
  const day = dayFrom(req.query.date);
  const taken = await Appointment.aggregate([
    { $match: { slot: { $gte: day, $lt: dayAfter(day) }, status: { $in: ['booked', 'checked-in'] } } },
    { $group: { _id: '$slot', n: { $sum: 1 } } },
  ]);
  const used = new Map(taken.map((t) => [t._id.getTime(), t.n]));
  const now = new Date();
  res.json({
    slots: slotsOf(day).map((slot) => ({
      slot,
      free: isBookable(slot, now) ? Math.max(0, SLOT_CAPACITY - (used.get(slot.getTime()) ?? 0)) : 0,
    })),
  });
});

router.post('/', requireRole('patient'), async (req, res) => {
  const { visit, slot: rawSlot } = req.body ?? {};
  const slot = new Date(typeof rawSlot === 'string' ? rawSlot : NaN);
  const now = new Date();
  if (Number.isNaN(slot.getTime()) || !isBookable(slot, now)) {
    throw new HttpError(422, 'Choose one of the available times.', { slot: 'Choose one of the available times.' });
  }

  await Appointment.updateMany(
    { patient: req.user._id, status: 'booked', slot: { $lt: lapsedBefore(now) } },
    { $set: { status: 'missed' } },
  );

  // Try each seat in turn. The unique indexes decide, so simultaneous requests cannot overbook.
  for (let seat = 1; seat <= SLOT_CAPACITY; seat++) {
    try {
      const appointment = await Appointment.create({ patient: req.user._id, visit, slot, seat });
      queueChanged('appointment');
      return res.status(201).json({ appointment: present(appointment, req.user) });
    } catch (err) {
      if (err.code !== 11000) throw err;
      if (err.keyPattern?.patient) {
        throw new HttpError(409, 'You already have an upcoming appointment. Cancel it before booking another.');
      }
    }
  }
  throw new HttpError(409, 'That time was just taken. Please choose another.');
});

router.post('/:id/cancel', async (req, res) => {
  const { _id } = await findOwn(req);
  const appointment = await Appointment.findOneAndUpdate(
    { _id, status: 'booked', slot: { $gte: lapsedBefore(new Date()) } },
    { $set: { status: 'cancelled' } },
    { returnDocument: 'after' },
  ).populate('patient', 'initials');
  if (!appointment) throw new HttpError(409, 'Only upcoming appointments can be cancelled.');
  queueChanged('appointment');
  res.json({ appointment: present(appointment, req.user) });
});

// Arriving for an appointment: turns the booking into a priority token.
// This works while intake is paused, because the place was promised earlier.
router.post('/:id/check-in', async (req, res) => {
  const found = await findOwn(req);
  const now = new Date();
  const status = statusOf(found, now);
  if (status !== 'booked') throw new HttpError(409, `This appointment is already ${status}.`);
  if (!found.patient) throw new HttpError(409, 'This patient account no longer exists.');
  if (now < checkInWindow(found.slot).from) {
    throw new HttpError(409, `Check-in opens ${CHECK_IN_MINUTES} minutes before the appointment.`);
  }

  // Claim the booking first, so a double click cannot create two tokens.
  const claimed = await Appointment.findOneAndUpdate({ _id: found._id, status: 'booked' }, { $set: { status: 'checked-in' } });
  if (!claimed) throw new HttpError(409, 'This appointment was changed just now. Refresh and try again.');

  let ticket;
  try {
    ticket = await issueToken({
      initials: found.patient.initials,
      visit: found.visit,
      owner: found.patient._id,
      by: req.user._id,
      priority: true,
      appointment: found.slot,
    });
  } catch (err) {
    await Appointment.updateOne({ _id: found._id }, { $set: { status: 'booked' } });
    if (err.status === 409 && req.user.role === 'staff') throw new HttpError(409, 'This patient already has an active token.');
    throw err;
  }

  found.status = 'checked-in';
  found.ticketNumber = ticket.number;
  await found.save();
  queueChanged('appointment');
  res.status(201).json({
    appointment: present(found, req.user),
    ticket: presentTicket(ticket, req.user, await queueContext()),
  });
});

export default router;
