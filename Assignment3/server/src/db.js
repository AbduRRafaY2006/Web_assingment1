import mongoose from 'mongoose';
import { User } from './models/User.js';
import { Ticket } from './models/Ticket.js';
import { Appointment } from './models/Appointment.js';

export async function connectDb(uri) {
  await mongoose.connect(uri);
  // Wait for indexes, including the one-active-token and no-overbooking rules.
  await Promise.all([User.init(), Ticket.init(), Appointment.init()]);
}
