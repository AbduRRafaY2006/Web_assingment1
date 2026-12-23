import mongoose from 'mongoose';

const settingsSchema = new mongoose.Schema(
  {
    _id: { type: String, default: 'queue' },
    avgMinutes: {
      type: Number,
      default: 8,
      min: [1, 'Use 1 to 60 minutes.'],
      max: [60, 'Use 1 to 60 minutes.'],
      validate: { validator: Number.isInteger, message: 'Use a whole number of minutes.' },
    },
    openCounters: {
      type: Number,
      default: 2,
      min: [1, 'Open 1 to 6 counters.'],
      max: [6, 'Open 1 to 6 counters.'],
      validate: { validator: Number.isInteger, message: 'Use a whole number of counters.' },
    },
    // Staff can pause new patient tokens (end of day, emergencies). Walk-ins still work.
    intakeOpen: { type: Boolean, default: true },
    // Short notice shown on the display board and the patient page.
    announcement: {
      type: String,
      trim: true,
      default: '',
      maxlength: [200, 'Keep the notice under 200 characters.'],
    },
  },
  { versionKey: false },
);

settingsSchema.statics.current = async function () {
  const existing = await this.findById('queue');
  if (existing) return existing;
  return this.findOneAndUpdate(
    { _id: 'queue' },
    { $setOnInsert: { avgMinutes: 8, openCounters: 2 } },
    { upsert: true, returnDocument: 'after' },
  );
};

export const Settings = mongoose.model('Settings', settingsSchema, 'settings');
