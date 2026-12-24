import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Runs the Vercel entry point the way Vercel does: no server.js, settings only from the environment.
let mongo, handler;
before(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(process.env, {
    NODE_ENV: 'test',
    VERCEL: '1',
    CLINIC_TZ: 'Asia/Karachi',
    MONGO_URI: mongo.getUri('clinic'),
    JWT_SECRET: 'test-secret-that-is-long-enough-for-hs256-signing',
  });
  ({ default: handler } = await import('../../api/index.mjs'));
});
after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

test('the Vercel function connects by itself and serves the API', async () => {
  // Several cold requests at once must share one connection.
  const all = await Promise.all([1, 2, 3].map(() => request(handler).get('/api/health')));
  assert.deepEqual(all.map((r) => r.status), [200, 200, 200]);

  const agent = request.agent(handler);
  await agent.post('/api/auth/register').send({ username: 'cloud', password: 'long-enough-1', initials: 'CL' }).expect(201);
  const res = await agent.post('/api/tickets').send({ visit: 'General' }).expect(201);
  assert.equal(res.body.ticket.label, 'A-101');

  // 09:00 in Pakistan is 04:00 UTC, whatever time zone the host uses. 2026-12-28 is a Monday.
  const slots = await agent.get('/api/appointments/slots?date=2026-12-28').expect(200);
  assert.equal(slots.body.slots[0].slot, '2026-12-28T04:00:00.000Z');
});

test('the event stream is switched off, so it cannot hold a function open', async () => {
  await request(handler).get('/api/events').expect(204);
});
