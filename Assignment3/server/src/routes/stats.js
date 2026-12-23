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
          stars: [
            { $match: { 'feedback.rating': { $gte: 1 } } },
            { $group: { _id: '$feedback.rating', n: { $sum: 1 } } },
          ],
          counters: [
            { $match: { status: 'done', counter: { $ne: null } } },
            { $group: { _id: '$counter', served: { $sum: 1 }, service: { $avg: serviceMs }, wait: { $avg: waitMs } } },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ]),
    Settings.current(),
    Ticket.findOne({ status: 'waiting' }).sort({ issuedAt: 1 }).lean(),
  ]);
  const recentComments = await Ticket.find({ issuedAt: { $gte: start }, 'feedback.comment': { $nin: ['', null] } })
    .sort({ 'feedback.at': -1 })
    .limit(5)
    .lean();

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

  const stars = [5, 4, 3, 2, 1].map((rating) => ({ rating, n: facets.stars.find((s) => s._id === rating)?.n ?? 0 }));
  const ratingCount = stars.reduce((a, s) => a + s.n, 0);
  const ratingSum = stars.reduce((a, s) => a + s.n * s.rating, 0);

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
    feedback: {
      count: ratingCount,
      avgRating: ratingCount ? Math.round((ratingSum / ratingCount) * 10) / 10 : null,
      stars,
      recent: recentComments.map((t) => ({
        label: `A-${t.number}`,
        rating: t.feedback.rating,
        comment: t.feedback.comment,
        at: t.feedback.at,
      })),
    },
    counters: facets.counters.map((c) => ({
      counter: c._id,
      served: c.served,
      avgService: toMinutes(c.service),
      avgWait: toMinutes(c.wait),
    })),
  });
});

// Spreadsheet-safe cell: quote when needed and neutralise formula prefixes (CSV injection).
function csvCell(value) {
  if (value == null) return '';
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

router.get('/export.csv', requireRole('staff'), async (req, res) => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const tickets = await Ticket.find({ issuedAt: { $gte: start } }).sort({ number: 1 }).lean();

  const header = [
    'token', 'initials', 'visit', 'status', 'priority', 'walk_in', 'counter',
    'issued_at', 'called_at', 'closed_at', 'wait_min', 'service_min', 'rating', 'comment', 'notes',
  ];
  const rows = tickets.map((t) => {
    const wait = t.calledAt ? toMinutes(t.calledAt - t.issuedAt) : null;
    const service = t.status === 'done' && t.calledAt && t.closedAt ? toMinutes(t.closedAt - t.calledAt) : null;
    return [
      `A-${t.number}`, t.initials, t.visit, t.status, t.priority ? 'yes' : 'no', t.owner ? 'no' : 'yes', t.counter,
      t.issuedAt, t.calledAt, t.closedAt, wait, service, t.feedback?.rating, t.feedback?.comment,
      (t.notes ?? []).map((n) => `${n.author}: ${n.text}`).join(' | '),
    ];
  });

  const csv = [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
  const day = start.toLocaleDateString('en-CA');
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="clinic-queue-${day}.csv"`,
  });
  res.send(`\uFEFF${csv}\r\n`);
});

export default router;
