import { describe, test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { dayAfter, isBookable, parseDay, slotsOf } from '../src/lib/schedule.js';
import { app, Appointment, clear, minutesFromNow, signIn, start, stop, Ticket, userId } from '../test-support/helpers.js';

let staff, alice, bob, cara;
before(async () => {
  await start();
  [staff, alice, bob, cara] = await Promise.all(['staff1', 'alice', 'bob', 'cara'].map(signIn));
});
after(stop);
beforeEach(clear);

// The next day the clinic is open, so the tests pass on any weekday and at any hour.
const midnight = new Date(new Date().setHours(0, 0, 0, 0));
const openDay = [1, 2].map((n) => dayAfter(midnight, n)).find((d) => slotsOf(d).length);
const date = openDay.toLocaleDateString('en-CA');
const slot = slotsOf(openDay)[3].toISOString();
const later = slotsOf(openDay)[4].toISOString();

const book = (who, body = {}) => who.post('/api/appointments').send({ visit: 'General', slot, ...body });
const due = async (username, minutes = 5) =>
  (await Appointment.create({ patient: await userId(username), visit: 'Follow-up', slot: minutesFromNow(minutes), seat: 1 })).id;
const act = (who, id, action) => who.post(`/api/appointments/${id}/${action}`).send({});

describe('schedule rules', () => {
  test('slots run 09:00 to 16:30, never on Sunday, and only up to 14 days ahead', () => {
    const monday = new Date(2026, 11, 28);
    const slots = slotsOf(monday);
    assert.equal(slots.length, 16);
    assert.deepEqual([slots[0].getHours(), slots.at(-1).getHours(), slots.at(-1).getMinutes()], [9, 16, 30]);
    assert.equal(slotsOf(new Date(2026, 11, 27)).length, 0);
    const now = new Date(2026, 11, 28, 10, 10);
    assert.equal(isBookable(slots[2], now), false, '10:00 has passed');
    assert.equal(isBookable(slots[3], now), true);
    assert.equal(isBookable(new Date(2026, 11, 28, 10, 40), now), false, 'not a slot');
    assert.equal(isBookable(slotsOf(new Date(2027, 0, 11))[0], now), true);
    assert.equal(isBookable(slotsOf(new Date(2027, 0, 12))[0], now), false);
    assert.equal(parseDay('2026-02-30'), null);
  });
});

describe('booking', () => {
  test('a patient books a slot and the free places go down', async () => {
    const res = await book(alice).expect(201);
    assert.equal(res.body.appointment.status, 'booked');
    const { slots } = (await bob.get(`/api/appointments/slots?date=${date}`).expect(200)).body;
    assert.equal(slots.find((s) => s.slot === slot).free, 1);
    assert.equal(slots.find((s) => s.slot === later).free, 2);
    assert.equal((await alice.get('/api/appointments')).body.appointments.length, 1);
    assert.equal((await bob.get('/api/appointments')).body.appointments.length, 0);
  });

  test('simultaneous requests cannot overbook a slot', async () => {
    const results = await Promise.all([alice, bob, cara].map((who) => book(who)));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 201, 409]);
    assert.equal(await Appointment.countDocuments({ status: 'booked' }), 2);
  });

  test('one upcoming appointment per patient; cancelling frees the place', async () => {
    const { id } = (await book(alice).expect(201)).body.appointment;
    await book(alice, { slot: later }).expect(409);
    await act(alice, id, 'cancel').expect(200);
    await act(alice, id, 'cancel').expect(409);
    await book(alice, { slot: later }).expect(201);
  });

  test('a missed appointment does not block a new one', async () => {
    const id = await due('alice', -60);
    assert.equal((await alice.get('/api/appointments')).body.appointments[0].status, 'missed');
    await act(alice, id, 'check-in').expect(409);
    await book(alice).expect(201);
  });

  test('invalid input is rejected', async () => {
    const past = slotsOf(dayAfter(openDay, -7))[0]?.toISOString();
    for (const bad of [undefined, 'soon', { $gt: '' }, past, minutesFromNow(61).toISOString()]) {
      const res = await book(alice, { slot: bad }).expect(422);
      assert.ok(res.body.fields.slot);
    }
    assert.ok((await book(alice, { visit: 'Surgery' }).expect(422)).body.fields.visit);
    await alice.get('/api/appointments/slots?date=2026-02-30').expect(400);
    await act(alice, 'nope', 'cancel').expect(400);
    await act(alice, '64b7f0000000000000000000', 'cancel').expect(404);
    assert.equal(await Appointment.countDocuments(), 0);
  });
});

describe('check-in', () => {
  test('turns the booking into a priority token, even while intake is paused', async () => {
    await bob.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await staff.patch('/api/settings').send({ intakeOpen: false }).expect(200);
    const id = await due('alice');
    const res = await act(alice, id, 'check-in').expect(201);
    assert.equal(res.body.appointment.status, 'checked-in');
    assert.equal(res.body.appointment.token, 'A-102');
    assert.equal(res.body.ticket.priority, true);
    assert.equal(res.body.ticket.position, 1);
    assert.equal(res.body.ticket.visit, 'Follow-up');
  });

  test('a double click creates one token', async () => {
    const id = await due('alice');
    const results = await Promise.all([act(alice, id, 'check-in'), act(alice, id, 'check-in')]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal(await Ticket.countDocuments(), 1);
  });

  test('too early is 409, and an active token leaves the booking untouched', async () => {
    const early = await due('alice', 60);
    await act(alice, early, 'check-in').expect(409);
    await bob.post('/api/tickets').send({ visit: 'General' }).expect(201);
    const id = await due('bob');
    await act(bob, id, 'check-in').expect(409);
    assert.equal((await Appointment.findById(id)).status, 'booked');
    await bob.patch('/api/tickets/101').send({ status: 'cancelled' }).expect(200);
    await act(bob, id, 'check-in').expect(201);
  });
});

describe('access', () => {
  test('signed-out users get 401 and other patients get 403', async () => {
    await request(app).get(`/api/appointments/slots?date=${date}`).expect(401);
    await request(app).post('/api/appointments').send({ visit: 'General', slot }).expect(401);
    const id = await due('alice');
    await act(bob, id, 'cancel').expect(403);
    await act(bob, id, 'check-in').expect(403);
    assert.equal((await Appointment.findById(id)).status, 'booked');
  });

  test('staff see the day with initials and can check in or cancel, but not book', async () => {
    await book(alice).expect(201);
    await book(bob, { slot: later }).expect(201);
    const { appointments } = (await staff.get(`/api/appointments?date=${date}`).expect(200)).body;
    assert.deepEqual(appointments.map((a) => a.initials), ['AL', 'BO']);
    await staff.get('/api/appointments').expect(400);
    await book(staff).expect(403);
    await act(staff, appointments[1].id, 'cancel').expect(200);

    const res = await act(staff, await due('cara'), 'check-in').expect(201);
    const ticket = await Ticket.findOne({ number: res.body.ticket.number });
    assert.ok(ticket.owner.equals(await userId('cara')), 'the token belongs to the patient, not to staff');
    assert.equal((await alice.get('/api/appointments')).body.appointments[0].initials, undefined);
  });
});
