import mongoose from 'mongoose';
import { INITIALS } from './User.js';

export const VISITS = ['General', 'Follow-up', 'Vaccination'];
export const STATUSES = ['waiting', 'called', 'done', 'cancelled'];
export const ACTIVE = ['waiting', 'called'];

export const TRANSITIONS = {
  waiting: ['called', 'cancelled'],
  called: ['done', 'cancelled'],
  done: [],
  cancelled: [],
};

const { ObjectId } = mongoose.Schema.Types;

const historySchema = new mongoose.Schema(
  {
    status: { type: String, enum: STATUSES, required: true },
    at: { type: Date, default: Date.now },
    by: { type: ObjectId, ref: 'User', default: null },
    counter: { type: Number, default: null },
  },
  { _id: false },
);

// Private notes staff leave on a token. Never shown to patients.
const noteSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 300 },
    author: { type: String, required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

// One rating per finished visit, written by the patient who owned the token.
const feedbackSchema = new mongoose.Schema(
  {
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, default: '', maxlength: 300 },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const ticketSchema = new mongoose.Schema(
  {
    number: { type: Number, required: true, unique: true, min: 101 },
    initials: {
      type: String,
      required: [true, 'Enter initials.'],
      trim: true,
      uppercase: true,
      match: [INITIALS, 'Initials must be 2 or 3 letters.'],
    },
    visit: {
      type: String,
      required: [true, 'Choose a visit type.'],
      enum: { values: VISITS, message: 'Choose a valid visit type.' },
    },
    status: { type: String, enum: STATUSES, default: 'waiting' },
    priority: { type: Boolean, default: false },
    counter: { type: Number, min: 1, max: 6, default: null },
    owner: { type: ObjectId, ref: 'User', default: null },
    issuedAt: { type: Date, default: Date.now },
    calledAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    // While this is in the future the patient has stepped away and is skipped, but keeps their place.
    heldUntil: { type: Date, default: null },
    // The booked time, when the token came from an appointment check-in.
    appointment: { type: Date, default: null },
    history: { type: [historySchema], default: [] },
    notes: { type: [noteSchema], default: [] },
    feedback: { type: feedbackSchema, default: null },
  },
  { timestamps: true, optimisticConcurrency: true },
);

ticketSchema.index({ status: 1, priority: -1, issuedAt: 1 });
ticketSchema.index({ issuedAt: -1 });
// A patient account can hold only one active token. Walk-ins (owner: null) are not covered.
ticketSchema.index(
  { owner: 1 },
  {
    unique: true,
    name: 'one_active_token_per_owner',
    partialFilterExpression: { owner: { $type: 'objectId' }, status: { $in: ACTIVE } },
  },
);

ticketSchema.virtual('label').get(function () {
  return `A-${this.number}`;
});

export const Ticket = mongoose.model('Ticket', ticketSchema);
