// Vercel entry point: one function serves the whole Express API (see vercel.json).
// Everywhere else, server/src/server.js starts the same app.
import { config, assertConfig } from '../server/src/config.js';
import { connectDb } from '../server/src/db.js';
import { createApp } from '../server/src/app.js';

const app = createApp();
let connecting = null;

// A warm function reuses its connection. A failed attempt is forgotten so the next request tries again.
function ready() {
  connecting ??= connectDb(config.mongoUri).catch((err) => {
    connecting = null;
    throw err;
  });
  return connecting;
}

export default async function handler(req, res) {
  try {
    assertConfig();
    await ready();
  } catch (err) {
    console.error('Startup failed:', err.message);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'The server is not ready. Please try again in a moment.' }));
    return;
  }
  app(req, res);
}
