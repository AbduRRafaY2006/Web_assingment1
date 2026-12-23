import { describe, test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256-signing';

const { createApp } = await import('../src/app.js');
const { User } = await import('../src/models/User.js');
const { Ticket } = await import('../src/models/Ticket.js');
const { Settings } = await import('../src/models/Settings.js');
const { Sequence } = await import('../src/models/Sequence.js');

const app = createApp();
const PASSWORD = 'correct-horse-9';
let mongo;

async function makeUser(username, role, initials) {
  return User.create({ username, role, initials, passwordHash: await User.hashPassword(PASSWORD) });
}

async function signIn(username) {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ username, password: PASSWORD }).expect(200);
  return agent;
}

function json(req) {
  return req.set('Content-Type', 'application/json');
}

let staff, alice, bob;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([User.init(), Ticket.init()]);
  await Promise.all([makeUser('staff1', 'staff', 'RN'), makeUser('alice', 'patient', 'AL'), makeUser('bob', 'patient', 'BO')]);
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({ username: { $nin: ['staff1', 'alice', 'bob'] } }),
    Ticket.deleteMany({}),
    Settings.deleteMany({}),
    Sequence.deleteMany({}),
  ]);
  [staff, alice, bob] = await Promise.all([signIn('staff1'), signIn('alice'), signIn('bob')]);
});

describe('authentication', () => {
  test('register creates a patient, hashes the password and sets an httpOnly cookie', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ username: 'New.User', password: 'long-enough-1', initials: 'nu', role: 'staff' })
      .expect(201);

    assert.equal(res.body.user.username, 'new.user');
    assert.equal(res.body.user.role, 'patient', 'role in the body must be ignored');
    assert.equal(res.body.user.initials, 'NU');
    assert.equal(res.body.user.passwordHash, undefined);
    assert.match(res.headers['set-cookie'][0], /HttpOnly/);
    assert.match(res.headers['set-cookie'][0], /SameSite=Strict/);

    const stored = await User.findOne({ username: 'new.user' }).select('+passwordHash');
    assert.notEqual(stored.passwordHash, 'long-enough-1');
    assert.match(stored.passwordHash, /^\$2[aby]\$12\$/);
  });

  test('register rejects invalid fields with 422 and per-field messages', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ username: 'x', password: 'short', initials: 'A1' })
      .expect(422);
    assert.deepEqual(Object.keys(res.body.fields).sort(), ['initials', 'password', 'username']);
  });

  test('register rejects a taken username with 409', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ username: 'alice', password: 'long-enough-1', initials: 'AL' })
      .expect(409);
  });

  test('login with a wrong password returns 401', async () => {
    const res = await request(app).post('/api/auth/login').send({ username: 'alice', password: 'nope-nope-nope' }).expect(401);
    assert.equal(res.body.error, 'Wrong username or password.');
  });

  test('a tampered session cookie is treated as signed out', async () => {
    await request(app).get('/api/auth/me').set('Cookie', 'cq_session=not.a.jwt').expect(401);
  });

  test('logout clears the session', async () => {
    await json(alice.post('/api/auth/logout')).expect(204);
    await alice.get('/api/auth/me').expect(401);
  });
});

describe('patient workflow', () => {
  test('a patient takes a token and sees their position and estimate', async () => {
    const res = await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    assert.equal(res.headers.location, '/api/tickets/101');
    assert.equal(res.body.ticket.label, 'A-101');
    assert.equal(res.body.ticket.initials, 'AL');
    assert.equal(res.body.ticket.mine, true);
    assert.equal(res.body.ticket.position, 1);
    assert.equal(res.body.ticket.estimatedWait, 8);
  });

  test('invalid visit type returns 422 and does not use up a token number', async () => {
    const bad = await alice.post('/api/tickets').send({ visit: 'Surgery' }).expect(422);
    assert.ok(bad.body.fields.visit);
    const ok = await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    assert.equal(ok.body.ticket.number, 101);
  });

  test('a patient cannot hold two active tokens (409)', async () => {
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await alice.post('/api/tickets').send({ visit: 'Vaccination' }).expect(409);
  });

  test('a patient can cancel their own waiting token', async () => {
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    const res = await alice.patch('/api/tickets/101').send({ status: 'cancelled' }).expect(200);
    assert.equal(res.body.ticket.status, 'cancelled');
    assert.equal(res.body.ticket.history.length, 2);
  });

  test("other patients' initials are hidden in the list", async () => {
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await bob.post('/api/tickets').send({ visit: 'Follow-up' }).expect(201);
    const res = await bob.get('/api/tickets').expect(200);
    const [a, b] = res.body.tickets;
    assert.equal(a.initials, null);
    assert.equal(b.initials, 'BO');
    assert.equal(res.body.counts.waiting, 2);
  });
});

describe('staff workflow', () => {
  test('call next takes priority tokens first and assigns the counter', async () => {
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await bob.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await staff.patch('/api/tickets/102').send({ priority: true }).expect(200);

    const res = await staff.post('/api/queue/next').send({ counter: 2 }).expect(200);
    assert.equal(res.body.ticket.label, 'A-102');
    assert.equal(res.body.ticket.status, 'called');
    assert.equal(res.body.ticket.counter, 2);
  });

  test('a counter serves one patient at a time', async () => {
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await bob.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await staff.post('/api/queue/next').send({ counter: 1 }).expect(200);
    await staff.post('/api/queue/next').send({ counter: 1 }).expect(409);
    await staff.patch('/api/tickets/101').send({ status: 'done' }).expect(200);
    await staff.post('/api/queue/next').send({ counter: 1 }).expect(200);
  });

  test('call next on an empty queue returns 409', async () => {
    const res = await staff.post('/api/queue/next').send({ counter: 1 }).expect(409);
    assert.equal(res.body.error, 'Nobody is waiting.');
  });

  test('staff issue walk-in tokens with server-side validation', async () => {
    await staff.post('/api/tickets').send({ initials: 'Z9', visit: 'General' }).expect(422);
    const res = await staff.post('/api/tickets').send({ initials: 'zk', visit: 'Follow-up' }).expect(201);
    assert.equal(res.body.ticket.initials, 'ZK');
    assert.equal(res.body.ticket.walkIn, true);
  });

  test('changing settings updates the estimates', async () => {
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await bob.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await staff.patch('/api/settings').send({ avgMinutes: 10, openCounters: 1 }).expect(200);
    const res = await bob.get('/api/tickets/102').expect(200);
    assert.equal(res.body.ticket.estimatedWait, 20);
  });

  test('settings out of range return 422', async () => {
    const res = await staff.patch('/api/settings').send({ avgMinutes: 99 }).expect(422);
    assert.ok(res.body.fields.avgMinutes);
  });

  test('impossible status changes return 409', async () => {
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await staff.patch('/api/tickets/101').send({ status: 'cancelled' }).expect(200);
    await staff.patch('/api/tickets/101').send({ status: 'called', counter: 1 }).expect(409);
  });

  test('only closed tokens can be deleted', async () => {
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await json(staff.delete('/api/tickets/101')).expect(409);
    await staff.patch('/api/tickets/101').send({ status: 'cancelled' }).expect(200);
    await json(staff.delete('/api/tickets/101')).expect(204);
    await staff.get('/api/tickets/101').expect(404);
  });

  test("today's summary counts tokens by status and visit", async () => {
    await alice.post('/api/tickets').send({ visit: 'Vaccination' }).expect(201);
    await staff.post('/api/queue/next').send({ counter: 1 }).expect(200);
    await staff.patch('/api/tickets/101').send({ status: 'done' }).expect(200);
    const res = await staff.get('/api/stats/today').expect(200);
    assert.equal(res.body.issued, 1);
    assert.equal(res.body.status.done, 1);
    assert.equal(res.body.visits.find((v) => v.visit === 'Vaccination').served, 1);
  });
});

describe('unauthorized and forbidden operations', () => {
  test('signed-out users cannot read or create tokens (401)', async () => {
    await request(app).get('/api/tickets').expect(401);
    await request(app).post('/api/tickets').send({ visit: 'General' }).expect(401);
    await request(app).post('/api/queue/next').send({ counter: 1 }).expect(401);
  });

  test('a patient cannot call, prioritise or delete tokens (403)', async () => {
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await alice.patch('/api/tickets/101').send({ status: 'called', counter: 1 }).expect(403);
    await alice.patch('/api/tickets/101').send({ priority: true }).expect(403);
    await json(alice.delete('/api/tickets/101')).expect(403);
    await alice.post('/api/queue/next').send({ counter: 1 }).expect(403);
  });

  test("a patient cannot cancel someone else's token (403)", async () => {
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    const res = await bob.patch('/api/tickets/101').send({ status: 'cancelled' }).expect(403);
    assert.equal(res.body.error, 'Patients can only cancel their own token.');
    assert.equal((await Ticket.findOne({ number: 101 })).status, 'waiting');
  });

  test('a patient cannot change settings or read staff statistics (403)', async () => {
    await alice.patch('/api/settings').send({ avgMinutes: 1 }).expect(403);
    await alice.get('/api/stats/today').expect(403);
  });

  test('non-JSON writes are refused (415), which blocks form-based CSRF', async () => {
    await staff.post('/api/queue/next').type('form').send('counter=1').expect(415);
  });

  test('unknown token numbers return 404 and malformed ones 400', async () => {
    await alice.get('/api/tickets/999').expect(404);
    await alice.get('/api/tickets/abc').expect(400);
  });
});

describe('public board', () => {
  test('shows token numbers and counters without any initials', async () => {
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await bob.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await staff.post('/api/queue/next').send({ counter: 2 }).expect(200);

    const res = await request(app).get('/api/board').expect(200);
    assert.deepEqual(res.body.serving.map((s) => [s.label, s.counter]), [['A-101', 2]]);
    assert.equal(res.body.waitingCount, 1);
    assert.doesNotMatch(JSON.stringify(res.body), /"AL"|"BO"|initials/);
  });
});

describe('semester project features', () => {
  async function finishedVisit() {
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await staff.post('/api/queue/next').send({ counter: 1 }).expect(200);
    await staff.patch('/api/tickets/101').send({ status: 'done' }).expect(200);
  }

  test('a patient rates their own finished visit once', async () => {
    await finishedVisit();
    const res = await alice.post('/api/tickets/101/feedback').send({ rating: 4, comment: 'Quick visit' }).expect(201);
    assert.deepEqual([res.body.ticket.feedback.rating, res.body.ticket.feedback.comment], [4, 'Quick visit']);
    await alice.post('/api/tickets/101/feedback').send({ rating: 5 }).expect(409);
  });

  test('feedback is validated and limited to the owner of a done visit', async () => {
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await alice.post('/api/tickets/101/feedback').send({ rating: 5 }).expect(409);
    await staff.post('/api/queue/next').send({ counter: 1 }).expect(200);
    await staff.patch('/api/tickets/101').send({ status: 'done' }).expect(200);
    const bad = await alice.post('/api/tickets/101/feedback').send({ rating: 9 }).expect(422);
    assert.ok(bad.body.fields.rating);
    await bob.post('/api/tickets/101/feedback').send({ rating: 5 }).expect(403);
    await staff.post('/api/tickets/101/feedback').send({ rating: 5 }).expect(403);
  });

  test('staff notes are private to staff', async () => {
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
    await staff.post('/api/tickets/101/notes').send({ text: '' }).expect(422);
    await alice.post('/api/tickets/101/notes').send({ text: 'hi' }).expect(403);
    const res = await staff.post('/api/tickets/101/notes').send({ text: 'Needs wheelchair' }).expect(201);
    assert.equal(res.body.ticket.notes[0].text, 'Needs wheelchair');
    assert.equal(res.body.ticket.notes[0].author, 'staff1');
    const own = await alice.get('/api/tickets/101').expect(200);
    assert.equal(own.body.ticket.notes, undefined);
  });

  test('pausing intake blocks patient tokens but not walk-ins', async () => {
    await staff.patch('/api/settings').send({ intakeOpen: false }).expect(200);
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(409);
    await staff.post('/api/tickets').send({ initials: 'WK', visit: 'General' }).expect(201);
    await staff.patch('/api/settings').send({ intakeOpen: 'no' }).expect(422);
    await staff.patch('/api/settings').send({ intakeOpen: true }).expect(200);
    await alice.post('/api/tickets').send({ visit: 'General' }).expect(201);
  });

  test('announcements show on the public board and are validated', async () => {
    await alice.patch('/api/settings').send({ announcement: 'hi' }).expect(403);
    await staff.patch('/api/settings').send({ announcement: 'x'.repeat(201) }).expect(422);
    await staff.patch('/api/settings').send({ announcement: 'Doctor delayed 15 min' }).expect(200);
    const board = await request(app).get('/api/board').expect(200);
    assert.equal(board.body.settings.announcement, 'Doctor delayed 15 min');
  });

  test('summary includes ratings and counters, and CSV export is staff-only and injection-safe', async () => {
    await finishedVisit();
    await alice.post('/api/tickets/101/feedback').send({ rating: 5, comment: '=HYPERLINK("x")' }).expect(201);
    const stats = await staff.get('/api/stats/today').expect(200);
    assert.equal(stats.body.feedback.avgRating, 5);
    assert.equal(stats.body.counters[0].counter, 1);
    assert.equal(stats.body.counters[0].served, 1);

    await alice.get('/api/stats/export.csv').expect(403);
    const csv = await staff.get('/api/stats/export.csv').expect(200);
    assert.match(csv.headers['content-type'], /text\/csv/);
    assert.match(csv.text, /A-101,AL,General,done/);
    assert.match(csv.text, /"'=HYPERLINK\(""x""\)"/);
  });
});
