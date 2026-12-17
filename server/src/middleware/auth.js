import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User } from '../models/User.js';
import { HttpError } from '../lib/http.js';

export const COOKIE = 'cq_session';

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.production,
    path: '/',
  };
}

export function startSession(res, user) {
  const token = jwt.sign({ sub: user.id }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: `${config.sessionHours}h`,
  });
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: config.sessionHours * 3600 * 1000 });
}

export function endSession(res) {
  res.clearCookie(COOKIE, cookieOptions());
}

// Attaches req.user when a valid session cookie is present. Never rejects on its own.
export async function authenticate(req, res, next) {
  const token = req.cookies?.[COOKIE];
  if (!token) return next();
  try {
    const { sub } = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    req.user = await User.findById(sub);
  } catch {
    req.user = null;
  }
  if (!req.user) endSession(res);
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) throw new HttpError(401, 'Sign in to continue.');
  next();
}

export function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) throw new HttpError(401, 'Sign in to continue.');
    if (req.user.role !== role) throw new HttpError(403, `Only ${role} accounts can do this.`);
    next();
  };
}

// Mutating requests must be JSON. Browsers cannot send that cross-site without a CORS
// preflight (which this API never approves), so together with SameSite=Strict it blocks CSRF.
export function requireJson(req, res, next) {
  const type = (req.get('content-type') ?? '').toLowerCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || type.startsWith('application/json')) return next();
  throw new HttpError(415, 'Send requests as application/json.');
}
