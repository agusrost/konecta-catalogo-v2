import type { Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { randomToken, sha256 } from './crypto';
import { nowIso, type Env } from './types';

export const ADMIN_COOKIE = 'k_admin';
export const USER_COOKIE = 'k_session';
const ADMIN_TTL_H = 8;
const ADMIN_REMEMBER_D = 30;   // "Mantener la sesión iniciada en este equipo"
const USER_TTL_D = 30;

// Bloqueo por fuerza bruta: 5 intentos fallidos por IP cada 15 minutos
const MAX_FAILS = 5;
const WINDOW_MIN = 15;

export const clientIp = (c: Context<Env>) =>
  c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for') ?? 'local';

const isLocal = (c: Context<Env>) => new URL(c.req.url).hostname === 'localhost';

export async function isLockedOut(c: Context<Env>, scope: 'admin' | 'user') {
  const since = new Date(Date.now() - WINDOW_MIN * 60_000).toISOString();
  const row = await c.env.DB.prepare(
    'SELECT COUNT(*) AS n FROM login_attempts WHERE scope = ? AND ip = ? AND created_at > ?'
  ).bind(scope, clientIp(c), since).first<{ n: number }>();
  return (row?.n ?? 0) >= MAX_FAILS;
}

export async function recordFailure(c: Context<Env>, scope: 'admin' | 'user') {
  await c.env.DB.prepare('INSERT INTO login_attempts (scope, ip, created_at) VALUES (?, ?, ?)')
    .bind(scope, clientIp(c), nowIso()).run();
}

export async function clearFailures(c: Context<Env>, scope: 'admin' | 'user') {
  await c.env.DB.prepare('DELETE FROM login_attempts WHERE scope = ? AND ip = ?')
    .bind(scope, clientIp(c)).run();
}

export async function createSession(c: Context<Env>, kind: 'admin' | 'user', userId: number | null, remember = false) {
  const token = randomToken();
  const ttlMs = kind === 'admin' ? (remember ? ADMIN_REMEMBER_D * 86400_000 : ADMIN_TTL_H * 3600_000) : USER_TTL_D * 86400_000;
  const expires = new Date(Date.now() + ttlMs);
  await c.env.DB.prepare(
    'INSERT INTO sessions (token_hash, kind, user_id, expires_at, created_at, ip) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(await sha256(token), kind, userId, expires.toISOString(), nowIso(), clientIp(c)).run();
  setCookie(c, kind === 'admin' ? ADMIN_COOKIE : USER_COOKIE, token, {
    httpOnly: true,
    secure: !isLocal(c),
    sameSite: 'Lax',
    path: '/',
    expires,
  });
}

export async function readSession(c: Context<Env>, kind: 'admin' | 'user') {
  const token = getCookie(c, kind === 'admin' ? ADMIN_COOKIE : USER_COOKIE);
  if (!token) return null;
  return c.env.DB.prepare(
    'SELECT user_id FROM sessions WHERE token_hash = ? AND kind = ? AND expires_at > ?'
  ).bind(await sha256(token), kind, nowIso()).first<{ user_id: number | null }>();
}

export async function destroySession(c: Context<Env>, kind: 'admin' | 'user') {
  const name = kind === 'admin' ? ADMIN_COOKIE : USER_COOKIE;
  const token = getCookie(c, name);
  if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  deleteCookie(c, name, { path: '/' });
}

// Los formularios POST solo se aceptan si vienen del mismo sitio (protección CSRF)
export function sameOrigin(c: Context<Env>) {
  const origin = c.req.header('origin');
  if (!origin) return true; // algunos navegadores no lo mandan en el mismo sitio
  try {
    const host = c.req.header('host') ?? new URL(c.req.url).host;
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
