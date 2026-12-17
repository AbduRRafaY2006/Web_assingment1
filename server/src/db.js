import mongoose from 'mongoose';
import { User } from './models/User.js';
import { Ticket } from './models/Ticket.js';

export async function connectDb(uri) {
  await mongoose.connect(uri);
  // Wait for indexes, including the one-active-token-per-patient rule.
  await Promise.all([User.init(), Ticket.init()]);
}
