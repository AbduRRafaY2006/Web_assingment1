import mongoose from 'mongoose';
import { HttpError } from '../lib/http.js';

export function notFound(req, res) {
  res.status(404).json({ error: `No route for ${req.method} ${req.originalUrl}.` });
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...(err.fields && { fields: err.fields }) });
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const fields = Object.fromEntries(Object.entries(err.errors).map(([path, e]) => [path, e.message]));
    return res.status(422).json({ error: Object.values(fields)[0], fields });
  }
  if (err instanceof mongoose.Error.VersionError) {
    return res.status(409).json({ error: 'Someone else changed this token just now. Refresh and try again.' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request body is not valid JSON.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'The request body is too large.' });
  }
  if (err.code === 11000) {
    return res.status(409).json({ error: 'That record already exists.' });
  }

  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
}
