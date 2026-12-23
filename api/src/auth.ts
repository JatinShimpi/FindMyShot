import crypto from 'crypto';
import { FastifyRequest } from 'fastify';

// New on every start, so old links and sessions stop working after a restart.
const SECRET = crypto.randomBytes(32);
const SESSION_MS = 12 * 60 * 60 * 1000;
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 10 * 60 * 1000;

const LOOPBACK_IPS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function sign(...parts: string[]): string {
  // JSON keeps the parts unambiguous: ["a","bc"] and ["ab","c"] never collide.
  return crypto.createHmac('sha256', SECRET).update(JSON.stringify(parts)).digest('base64url');
}

function matches(expected: string, given: unknown): boolean {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * True when the request comes from a browser on this laptop. The Host check
 * stops DNS rebinding, and the forwarded check stops tunnels and proxies from
 * making remote visitors look local.
 */
export function isOwner(req: FastifyRequest): boolean {
  const host = (req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
  return LOOPBACK_IPS.has(req.ip)
    && LOOPBACK_HOSTS.has(host)
    && !req.headers['x-forwarded-for']
    && !req.headers.forwarded;
}

export function createSession(eventId: string): string {
  const expires = String(Date.now() + SESSION_MS);
  return `${expires}.${sign('session', eventId, expires)}`;
}

export function hasAccess(req: FastifyRequest, eventId: string): boolean {
  if (isOwner(req)) return true;
  const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1] || '';
  const [expires, signature] = token.split('.');
  return Number(expires) > Date.now() && matches(sign('session', eventId, expires), signature);
}

// <img> tags can't send a session header, so each photo link carries a signature.
export const photoSignature = (eventId: string, fileId: string) => sign('photo', eventId, fileId);
export const isPhotoSignature = (eventId: string, fileId: string, given: unknown) =>
  matches(photoSignature(eventId, fileId), given);

// Only handed out for faces that matched the visitor's own selfie.
export const eraseToken = (eventId: string, profileId: string) => sign('erase', eventId, profileId);
export const isEraseToken = (eventId: string, profileId: string, given: unknown) =>
  matches(eraseToken(eventId, profileId), given);

/** Slows down passcode guessing. */
export class FailureLimiter {
  private failures = new Map<string, { count: number; resetAt: number }>();

  isBlocked(key: string): boolean {
    const entry = this.failures.get(key);
    if (entry && entry.resetAt <= Date.now()) {
      this.failures.delete(key);
      return false;
    }
    return !!entry && entry.count >= MAX_FAILURES;
  }

  /** Counted before the slow hash check, so parallel guesses can't slip by. */
  attempt(key: string): void {
    const entry = this.failures.get(key);
    if (entry) entry.count++;
    else this.failures.set(key, { count: 1, resetAt: Date.now() + FAILURE_WINDOW_MS });
  }

  clear(key: string): void {
    this.failures.delete(key);
  }
}
