import { Router } from 'express';
import { Ticket } from '../models/Ticket.js';
import { Settings } from '../models/Settings.js';
import { config } from '../config.js';
import { queueEvents } from '../lib/events.js';
import { estimateMinutes, inLine, presentSettings, SERVICE_ORDER } from '../lib/queue.js';

const router = Router();

// Public waiting-room screen: token numbers and counters only, never initials.
router.get('/board', async (req, res) => {
  const [settings, serving, waiting] = await Promise.all([
    Settings.current(),
    Ticket.find({ status: 'called' }).sort({ calledAt: -1 }).lean(),
    Ticket.find(inLine(), { number: 1, priority: 1 }).sort(SERVICE_ORDER).lean(),
  ]);

  res.json({
    serving: serving.map((t) => ({ label: `A-${t.number}`, counter: t.counter, calledAt: t.calledAt })),
    next: waiting.slice(0, 6).map((t) => ({ label: `A-${t.number}`, priority: t.priority })),
    waitingCount: waiting.length,
    newcomerWait: estimateMinutes(waiting.length + 1, settings),
    settings: presentSettings(settings),
    updatedAt: new Date().toISOString(),
  });
});

// Server-sent events: tells open screens that the queue changed so they refetch at once.
router.get('/events', (req, res) => {
  // Serverless copies of the API share no memory, so they cannot pass events on. Clients poll there instead.
  if (config.serverless) return res.status(204).end();

  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });
  res.flushHeaders();
  res.write('retry: 5000\n\n');

  const send = (event) => res.write(`event: queue\ndata: ${JSON.stringify(event)}\n\n`);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25_000);
  queueEvents.on('change', send);

  req.on('close', () => {
    clearInterval(heartbeat);
    queueEvents.off('change', send);
  });
});

export default router;
