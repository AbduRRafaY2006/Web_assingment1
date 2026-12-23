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
  const types = { avgMinutes: 'number', openCounters: 'number', intakeOpen: 'boolean', announcement: 'string' };
  const keys = Object.keys(body);
  if (keys.length === 0 || keys.some((k) => !(k in types))) {
    throw new HttpError(400, 'Send avgMinutes, openCounters, intakeOpen and/or announcement.');
  }
  const messages = { number: 'Enter a whole number.', boolean: 'Use true or false.', string: 'Enter some text.' };
  for (const key of keys) {
    if (typeof body[key] !== types[key]) {
      throw new HttpError(422, messages[types[key]], { [key]: messages[types[key]] });
    }
  }

  await Settings.current();
  const settings = await Settings.findByIdAndUpdate('queue', { $set: body }, { returnDocument: 'after', runValidators: true });
  queueChanged('settings');
  res.json({ settings: presentSettings(settings) });
});

export default router;
