import { describe, test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, clear, minutesFromNow, signIn, start, stop, Ticket } from '../test-support/helpers.js';

let staff, alice, bob;
before(async () => {
  await start();
  [staff, alice, bob] = await Promise.all(['staff1', 'alice', 'bob'].map(signIn));
});
after(stop);
beforeEach(async () => {
  await clear();
  await alice.post('/api/tickets').send({ visit: 'General' }).expect(201); // A-101
  await bob.post('/api/tickets').send({ visit: 'General' }).expect(201); // A-102
});

const callNext = (counter) => staff.post('/api/queue/next').send({ counter });

describe('step away', () => {
  test('a held patient is skipped, then gets their old place back on return', async () => {
    const held = await alice.post('/api/tickets/101/hold').send({ minutes: 20 }).expect(200);
    assert.ok(held.body.ticket.heldUntil);
    assert.equal(held.body.ticket.position, null);
    assert.equal((await bob.get('/api/tickets/102')).body.ticket.position, 1);

    const back = await alice.delete('/api/tickets/101/hold').set('Content-Type', 'application/json').expect(200);
    assert.equal(back.body.ticket.heldUntil, null);
    assert.equal(back.body.ticket.position, 1);
    assert.equal((await bob.get('/api/tickets/102')).body.ticket.position, 2);
  });

  test('"Call next" and the board leave held patients out', async () => {
    await alice.post('/api/tickets/101/hold').send({ minutes: 10 }).expect(200);
    const board = await request(app).get('/api/board').expect(200);
    assert.deepEqual(board.body.next.map((t) => t.label), ['A-102']);
    assert.equal(board.body.waitingCount, 1);
    assert.equal((await callNext(1).expect(200)).body.ticket.number, 102);
    await callNext(2).expect(409); // only the held patient is left
  });

  test('a hold ends by itself when the time runs out', async () => {
    await alice.post('/api/tickets/101/hold').send({ minutes: 10 }).expect(200);
    await Ticket.updateOne({ number: 101 }, { heldUntil: minutesFromNow(-1) });
    const own = await alice.get('/api/tickets/101');
    assert.equal(own.body.ticket.heldUntil, null);
    assert.equal(own.body.ticket.position, 1);
    assert.equal((await callNext(1).expect(200)).body.ticket.number, 101);
  });

  test('staff can end a hold, or call the patient directly', async () => {
    await alice.post('/api/tickets/101/hold').send({ minutes: 30 }).expect(200);
    await staff.delete('/api/tickets/101/hold').set('Content-Type', 'application/json').expect(200);
    await alice.post('/api/tickets/101/hold').send({ minutes: 30 }).expect(200);
    await staff.patch('/api/tickets/101').send({ status: 'called', counter: 1 }).expect(200);
    assert.equal((await Ticket.findOne({ number: 101 })).heldUntil, null);
    await alice.post('/api/tickets/101/hold').send({ minutes: 10 }).expect(409); // already called
  });

  test('only the owner or staff may hold, with a listed duration', async () => {
    await request(app).post('/api/tickets/101/hold').send({ minutes: 10 }).expect(401);
    await bob.post('/api/tickets/101/hold').send({ minutes: 10 }).expect(403);
    await bob.delete('/api/tickets/101/hold').set('Content-Type', 'application/json').expect(403);
    for (const minutes of [undefined, 0, 45, '10', { $gt: 0 }]) {
      const res = await alice.post('/api/tickets/101/hold').send({ minutes }).expect(422);
      assert.ok(res.body.fields.minutes);
    }
    assert.equal((await Ticket.findOne({ number: 101 })).heldUntil, null);
  });
});
