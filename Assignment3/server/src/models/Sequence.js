import mongoose from 'mongoose';

const sequenceSchema = new mongoose.Schema({ _id: String, value: Number }, { versionKey: false });

// Atomic counter that replaces SQLite AUTOINCREMENT. Token numbers start at 101.
export const TOKEN_BASE = 100;

sequenceSchema.statics.nextToken = async function () {
  const seq = await this.findOneAndUpdate(
    { _id: 'ticket' },
    { $inc: { value: 1 } },
    { upsert: true, returnDocument: 'after' },
  );
  return TOKEN_BASE + seq.value;
};

export const Sequence = mongoose.model('Sequence', sequenceSchema);
