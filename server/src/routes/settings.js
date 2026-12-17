import { Router } from 'express';
import { Settings } from '../models/Settings.js';
import { HttpError } from '../lib/http.js';
import { queueChanged } from '../lib/events.js';
import { presentSettings } from '../lib/queue.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  res.json({ settings: presentSettings(await Settings.current()) });
});

router.patch('/', requireRole('staff'), async (req, res) => {
  const body = req.body ?? {};
  const allowed = ['avgMinutes', 'openCounters'];
  const keys = Object.keys(body);
  if (keys.length === 0 || keys.some((k) => !allowed.includes(k))) {
    throw new HttpError(400, 'Send avgMinutes and/or openCounters.');
  }
  for (const key of keys) {
    if (typeof body[key] !== 'number') {
      throw new HttpError(422, 'Enter a whole number.', { [key]: 'Enter a whole number.' });
    }
  }

  await Settings.current();
  const settings = await Settings.findByIdAndUpdate('queue', { $set: body }, { returnDocument: 'after', runValidators: true });
  queueChanged('settings');
  res.json({ settings: presentSettings(settings) });
});

export default router;
