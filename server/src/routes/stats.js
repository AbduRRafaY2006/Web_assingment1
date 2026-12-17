import { Router } from 'express';
import { Ticket, VISITS } from '../models/Ticket.js';
import { Settings } from '../models/Settings.js';
import { requireRole } from '../middleware/auth.js';

const router = Router();
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const MINUTE = 60_000;

const waitMs = { $cond: [{ $ne: ['$calledAt', null] }, { $subtract: ['$calledAt', '$issuedAt'] }, null] };
const serviceMs = {
  $cond: [
    { $and: [{ $eq: ['$status', 'done'] }, { $ne: ['$calledAt', null] }] },
    { $subtract: ['$closedAt', '$calledAt'] },
    null,
  ],
};
const toMinutes = (ms) => (ms == null ? null : Math.round((ms / MINUTE) * 10) / 10);

router.get('/today', requireRole('staff'), async (req, res) => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);

  const [[facets], settings, oldestWaiting] = await Promise.all([
    Ticket.aggregate([
      { $match: { issuedAt: { $gte: start } } },
      {
        $facet: {
          status: [{ $group: { _id: '$status', n: { $sum: 1 } } }],
          timing: [{ $group: { _id: null, wait: { $avg: waitMs }, service: { $avg: serviceMs }, longest: { $max: waitMs } } }],
          visits: [
            {
              $group: {
                _id: '$visit',
                issued: { $sum: 1 },
                served: { $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] } },
                wait: { $avg: waitMs },
              },
            },
          ],
          hours: [{ $group: { _id: { $hour: { date: '$issuedAt', timezone: TZ } }, n: { $sum: 1 } } }],
        },
      },
    ]),
    Settings.current(),
    Ticket.findOne({ status: 'waiting' }).sort({ issuedAt: 1 }).lean(),
  ]);

  const status = { waiting: 0, called: 0, done: 0, cancelled: 0 };
  for (const { _id, n } of facets.status) status[_id] = n;
  const issued = Object.values(status).reduce((a, b) => a + b, 0);
  const timing = facets.timing[0] ?? {};

  const visits = VISITS.map((visit) => {
    const row = facets.visits.find((v) => v._id === visit);
    return { visit, issued: row?.issued ?? 0, served: row?.served ?? 0, avgWait: toMinutes(row?.wait) };
  });

  const hourCounts = new Map(facets.hours.map((h) => [h._id, h.n]));
  const nowHour = new Date().getHours();
  const firstHour = Math.min(nowHour, ...hourCounts.keys());
  const hours = [];
  for (let h = firstHour; h <= nowHour; h++) hours.push({ hour: h, issued: hourCounts.get(h) ?? 0 });

  res.json({
    date: start.toISOString(),
    issued,
    status,
    cancelRate: issued ? Math.round((status.cancelled / issued) * 100) : 0,
    avgWait: toMinutes(timing.wait),
    avgService: toMinutes(timing.service),
    longestWait: toMinutes(timing.longest),
    oldestWaitingSince: oldestWaiting?.issuedAt ?? null,
    configuredMinutes: settings.avgMinutes,
    visits,
    hours,
  });
});

export default router;
