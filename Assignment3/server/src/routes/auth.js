import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { User } from '../models/User.js';
import { HttpError } from '../lib/http.js';
import { config } from '../config.js';
import { startSession, endSession, requireAuth } from '../middleware/auth.js';

const router = Router();

const attempts = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => config.test,
  message: { error: 'Too many attempts. Wait a few minutes and try again.' },
});

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Use at least 8 characters.';
  if (password.length > 72) return 'Use at most 72 characters.';
  return null;
}

router.post('/register', attempts, async (req, res) => {
  const { username, password, initials } = req.body ?? {};

  const user = new User({ username, initials, passwordHash: 'pending' });
  const fields = {};
  const invalid = await user.validate(['username', 'initials']).then(() => null, (err) => err);
  if (invalid) for (const [path, e] of Object.entries(invalid.errors)) fields[path] = e.message;
  const passwordError = checkPassword(password);
  if (passwordError) fields.password = passwordError;
  if (Object.keys(fields).length) throw new HttpError(422, 'Check the highlighted fields.', fields);

  if (await User.exists({ username: user.username })) {
    throw new HttpError(409, 'That username is taken.', { username: 'That username is taken.' });
  }

  user.passwordHash = await User.hashPassword(password);
  await user.save();
  startSession(res, user);
  res.status(201).json({ user });
});

router.post('/login', attempts, async (req, res) => {
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    throw new HttpError(400, 'Enter your username and password.');
  }
  const user = await User.findOne({ username: username.trim().toLowerCase() }).select('+passwordHash');
  if (!user || !(await user.checkPassword(password))) {
    throw new HttpError(401, 'Wrong username or password.');
  }
  startSession(res, user);
  res.json({ user });
});

router.post('/logout', (req, res) => {
  endSession(res);
  res.status(204).end();
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

export default router;
