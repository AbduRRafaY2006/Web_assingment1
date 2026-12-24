import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { authenticate, requireJson } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/errors.js';
import authRoutes from './routes/auth.js';
import ticketRoutes, { queueRouter } from './routes/tickets.js';
import settingsRoutes from './routes/settings.js';
import statsRoutes from './routes/stats.js';
import appointmentRoutes from './routes/appointments.js';
import boardRoutes from './routes/board.js';

const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');

export function createApp() {
  const app = express();
  if (config.production) app.set('trust proxy', 1);

  app.use(helmet());
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.use(requireJson);
  api.use(authenticate);
  api.get('/health', (req, res) => res.json({ ok: true }));
  api.use('/auth', authRoutes);
  api.use('/tickets', ticketRoutes);
  api.use('/queue', queueRouter);
  api.use('/appointments', appointmentRoutes);
  api.use('/settings', settingsRoutes);
  api.use('/stats', statsRoutes);
  api.use('/', boardRoutes);
  api.use(notFound);
  app.use('/api', api);

  // In production the API also serves the built React app from the same origin.
  if (existsSync(clientDist)) {
    app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
