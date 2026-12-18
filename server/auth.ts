import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { loadStore } from './store';

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export const CUSTOMER_COOKIE_NAME = 'fuglu_cust_session';
export const ADMIN_COOKIE_NAME = 'fuglu_admin_session';

export interface SessionPayload {
  sub: string;
  role: 'customer' | 'admin';
  email: string;
  name: string;
  exp: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derivedBuf.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, keyBuf);
}

export function signToken(payload: Omit<SessionPayload, 'exp'>, ttlMs = 1000 * 60 * 60 * 24 * 7): string {
  const full: SessionPayload = {
    ...payload,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(full), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function setSessionCookie(res: Response, cookieName: string, token: string, maxAgeSec = 60 * 60 * 24 * 7) {
  res.append(
    'Set-Cookie',
    `${cookieName}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearSessionCookie(res: Response, cookieName: string) {
  res.append(
    'Set-Cookie',
    `${cookieName}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function passesCsrfCheck(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with']) {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function extractBearer(req: Request): SessionPayload | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    const verified = verifyToken(token);
    if (verified) return verified;
  }
  return null;
}

export function extractRoleSession(req: Request, role: 'customer' | 'admin'): SessionPayload | null {
  const bearer = extractBearer(req);
  if (bearer && bearer.role === role) return bearer;

  const cookies = parseCookies(req);
  const cookieName = role === 'admin' ? ADMIN_COOKIE_NAME : CUSTOMER_COOKIE_NAME;
  const rawCookie = cookies[cookieName];
  if (!rawCookie) return null;
  if (!passesCsrfCheck(req)) return null;
  const verified = verifyToken(rawCookie);
  if (verified && verified.role === role) return verified;
  return null;
}

export interface AuthenticatedRequest extends Request {
  session?: SessionPayload;
}

export function requireCustomer(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const session = extractRoleSession(req, 'customer');
  if (!session || session.role !== 'customer') {
    return res.status(401).json({ error: 'Customer authentication required' });
  }
  const db = loadStore();
  const exists = db.customers.some((c) => c.id === session.sub);
  if (!exists) {
    return res.status(401).json({ error: 'Customer account not found' });
  }
  req.session = session;
  return next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const session = extractRoleSession(req, 'admin');
  if (!session || session.role !== 'admin') {
    return res.status(403).json({ error: 'Admin privileges required' });
  }
  req.session = session;
  return next();
}
