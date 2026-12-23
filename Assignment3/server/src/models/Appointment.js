import mongoose from 'mongoose';
import { VISITS } from './Ticket.js';
import { SLOT_CAPACITY } from '../lib/schedule.js';

const { ObjectId } = mongoose.Schema.Types;

const appointmentSchema = new mongoose.Schema(
  {
    patient: { type: ObjectId, ref: 'User', required: true },
    visit: {
      type: String,
      required: [true, 'Choose a visit type.'],
      enum: { values: VISITS, message: 'Choose a valid visit type.' },
    },
    slot: { type: Date, required: true },
    // Each slot has numbered seats, so the unique index below makes overbooking impossible.
    seat: { type: Number, required: true, min: 1, max: SLOT_CAPACITY },
    status: { type: String, enum: ['booked', 'checked-in', 'cancelled', 'missed'], default: 'booked' },
    ticketNumber: { type: Number, default: null },
  },
  { timestamps: true },
);

appointmentSchema.index(
  { slot: 1, seat: 1 },
  { unique: true, name: 'one_booking_per_seat', partialFilterExpression: { status: { $in: ['booked', 'checked-in'] } } },
);
appointmentSchema.index(
  { patient: 1 },
  { unique: true, name: 'one_upcoming_per_patient', partialFilterExpression: { status: 'booked' } },
);

export const Appointment = mongoose.model('Appointment', appointmentSchema);
