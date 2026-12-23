import mongoose from 'mongoose';
import { config } from './config.js';
import { connectDb } from './db.js';
import { User } from './models/User.js';
import { Ticket } from './models/Ticket.js';
import { Settings } from './models/Settings.js';
import { Appointment } from './models/Appointment.js';
import { dayAfter, slotsOf } from './lib/schedule.js';
import { Sequence, TOKEN_BASE } from './models/Sequence.js';

const STAFF_PASSWORD = process.env.SEED_STAFF_PASSWORD || 'staff-demo-2026';
const PATIENT_PASSWORD = process.env.SEED_PATIENT_PASSWORD || 'patient-demo-2026';

const users = [
  { username: 'staff1', role: 'staff', initials: 'RN' },
  { username: 'staff2', role: 'staff', initials: 'DK' },
  { username: 'patient1', role: 'patient', initials: 'SH' },
  { username: 'patient2', role: 'patient', initials: 'BT' },
  { username: 'patient3', role: 'patient', initials: 'ZN' },
  { username: 'patient4', role: 'patient', initials: 'KH' },
];

// Earlier visits today, so the summary view has real timings to show.
// [initials, visit, status, wait minutes, service minutes]
const earlier = [
  ['HA', 'General', 'done', 6, 7],
  ['UM', 'Vaccination', 'done', 9, 4],
  ['IQ', 'Follow-up', 'done', 11, 9],
  ['NS', 'General', 'done', 14, 8],
  ['RF', 'General', 'cancelled', null, null],
  ['TA', 'Vaccination', 'done', 7, 3],
  ['YB', 'Follow-up', 'done', 12, 10],
  ['SM', 'General', 'done', 16, 6],
  ['AQ', 'General', 'done', 10, 9],
  ['MJ', 'Vaccination', 'done', 5, 4],
  ['OK', 'Follow-up', 'done', 13, 11],
  ['LZ', 'General', 'done', 9, 7],
];

// The six demo records carried over from Assignments 1 and 2.
// [initials, visit, status, priority, minutes ago, owner username]
const current = [
  ['AK', 'General', 'done', false, 55, null],
  ['MR', 'Follow-up', 'called', false, 40, null],
  ['SH', 'Vaccination', 'waiting', false, 30, 'patient1'],
  ['BT', 'General', 'waiting', true, 20, 'patient2'],
  ['ZN', 'General', 'waiting', false, 12, 'patient3'],
  ['FA', 'Follow-up', 'cancelled', false, 5, null],
];

const minutes = (m) => m * 60_000;

async function seed() {
  await connectDb(config.mongoUri);
  await Promise.all([User.deleteMany({}), Ticket.deleteMany({}), Settings.deleteMany({}), Sequence.deleteMany({}), Appointment.deleteMany({})]);

  const created = {};
  for (const u of users) {
    const password = u.role === 'staff' ? STAFF_PASSWORD : PATIENT_PASSWORD;
    created[u.username] = await User.create({ ...u, passwordHash: await User.hashPassword(password) });
  }
  const staff = created.staff1._id;

  const now = Date.now();
  const midnight = new Date().setHours(0, 0, 0, 0);
  // Spread the earlier visits over the last four hours, but never before midnight.
  const windowStart = Math.max(midnight + minutes(1), now - minutes(240));
  const windowEnd = now - minutes(60);
  const step = Math.max(0, (windowEnd - windowStart) / earlier.length);

  const docs = [];
  let number = TOKEN_BASE;

  earlier.forEach(([initials, visit, status, wait, service], i) => {
    const issuedAt = new Date(Math.min(windowStart + step * i, now - minutes(61)));
    const history = [{ status: 'waiting', at: issuedAt, by: staff }];
    const doc = { number: ++number, initials, visit, status, issuedAt, history };
    if (status === 'done') {
      const rating = [5, 4, 5, 3, 4, 5, 2, 4, 5, 4, 3, 5][i];
      const comments = { 0: 'Quick and friendly.', 3: 'Waited a bit longer than the estimate.', 6: 'Board was hard to read from the back.' };
      doc.feedback = { rating, comment: comments[i] ?? '', at: new Date(issuedAt.getTime() + minutes(wait + service + 2)) };
      doc.counter = (i % 2) + 1;
      doc.calledAt = new Date(issuedAt.getTime() + minutes(wait));
      doc.closedAt = new Date(doc.calledAt.getTime() + minutes(service));
      history.push({ status: 'called', at: doc.calledAt, by: staff, counter: doc.counter });
      history.push({ status: 'done', at: doc.closedAt, by: staff, counter: doc.counter });
    } else {
      doc.closedAt = new Date(issuedAt.getTime() + minutes(4));
      history.push({ status: 'cancelled', at: doc.closedAt, by: staff });
    }
    docs.push(doc);
  });

  for (const [initials, visit, status, priority, ago, owner] of current) {
    const issuedAt = new Date(now - minutes(ago));
    const doc = {
      number: ++number,
      initials,
      visit,
      status,
      priority,
      issuedAt,
      owner: owner ? created[owner]._id : null,
      history: [{ status: 'waiting', at: issuedAt, by: owner ? created[owner]._id : staff }],
    };
    if (status === 'done' || status === 'called') {
      doc.counter = 1;
      doc.calledAt = new Date(issuedAt.getTime() + minutes(8));
      doc.history.push({ status: 'called', at: doc.calledAt, by: staff, counter: 1 });
    }
    if (status === 'done') {
      doc.closedAt = new Date(doc.calledAt.getTime() + minutes(7));
      doc.history.push({ status: 'done', at: doc.closedAt, by: staff, counter: 1 });
    }
    if (status === 'cancelled') {
      doc.closedAt = new Date(issuedAt.getTime() + minutes(2));
      doc.history.push({ status: 'cancelled', at: doc.closedAt, by: staff });
    }
    docs.push(doc);
  }

  const mr = docs.find((d) => d.initials === 'MR');
  if (mr) mr.notes = [{ text: 'Brought previous lab results.', author: 'staff1', at: new Date(now - minutes(35)) }];

  await Ticket.insertMany(docs);
  await Sequence.create({ _id: 'ticket', value: number - TOKEN_BASE });
  await Settings.create({
    _id: 'queue',
    avgMinutes: 8,
    openCounters: 2,
    intakeOpen: true,
    announcement: 'Flu vaccinations available today without an appointment.',
  });

  // patient4 can check in straight away, whatever time the demo runs. The other two are on the next open day.
  const today = new Date(midnight);
  const nextDay = [1, 2].map((n) => slotsOf(dayAfter(today, n))).find((slots) => slots.length);
  await Appointment.insertMany([
    { patient: created.patient4._id, visit: 'Follow-up', slot: new Date(Math.ceil((now + minutes(5)) / minutes(5)) * minutes(5)), seat: 1 },
    { patient: created.patient1._id, visit: 'General', slot: nextDay[2], seat: 1 },
    { patient: created.patient2._id, visit: 'Vaccination', slot: nextDay[2], seat: 2 },
  ]);

  console.log(`Seeded ${users.length} users and ${docs.length} tokens (A-${TOKEN_BASE + 1} to A-${number}).`);
  console.log(`Staff: staff1 / ${STAFF_PASSWORD}   Patients: patient1..patient4 / ${PATIENT_PASSWORD}`);
}

try {
  await seed();
} finally {
  await mongoose.disconnect();
}
