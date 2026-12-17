import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

export const ROLES = ['patient', 'staff'];
export const INITIALS = /^[A-Z]{2,3}$/;

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: [true, 'Choose a username.'],
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^[a-z0-9_.]{3,24}$/, 'Use 3 to 24 letters, numbers, dots or underscores.'],
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'patient' },
    initials: {
      type: String,
      required: [true, 'Enter your initials.'],
      trim: true,
      uppercase: true,
      match: [INITIALS, 'Initials must be 2 or 3 letters.'],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => ({ id: ret._id, username: ret.username, role: ret.role, initials: ret.initials }),
    },
  },
);

userSchema.statics.hashPassword = (plain) => bcrypt.hash(plain, 12);

userSchema.methods.checkPassword = function (plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

export const User = mongoose.model('User', userSchema);
