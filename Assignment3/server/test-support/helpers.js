// Shared setup for the feature test files. Each file runs in its own process with its own in-memory MongoDB.
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256-signing';

const { createApp } = await import('../src/app.js');
export const { User } = await import('../src/models/User.js');
export const { Ticket } = await import('../src/models/Ticket.js');
export const { Settings } = await import('../src/models/Settings.js');
export const { Sequence } = await import('../src/models/Sequence.js');
export const { Appointment } = await import('../src/models/Appointment.js');

export const app = createApp();
const PASSWORD = 'correct-horse-9';
let mongo;

export async function start() {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([User.init(), Ticket.init(), Appointment.init()]);
  const passwordHash = await User.hashPassword(PASSWORD);
  await User.create(
    [['staff1', 'staff', 'RN'], ['alice', 'patient', 'AL'], ['bob', 'patient', 'BO'], ['cara', 'patient', 'CA']].map(
      ([username, role, initials]) => ({ username, role, initials, passwordHash }),
    ),
  );
}

export async function stop() {
  await mongoose.disconnect();
  await mongo.stop();
}

export function clear() {
  return Promise.all([Ticket, Settings, Sequence, Appointment].map((M) => M.deleteMany({})));
}

export async function signIn(username) {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ username, password: PASSWORD }).expect(200);
  return agent;
}

export const userId = async (username) => (await User.findOne({ username }))._id;
export const minutesFromNow = (m) => new Date(Date.now() + m * 60_000);
