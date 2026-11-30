import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { db, transaction } from './db';
import { ApiError } from './validation';
export const digest = (s: string) => createHash('sha256').update(s).digest('hex');
export function hashPassword(password: string) { const salt = randomBytes(16).toString('hex'); return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`; }
export function verifyPassword(password: string, encoded: string) {
  const [salt, value] = encoded.split(':'); if (!salt || !value) return false;
  const hash = Buffer.from(value, 'hex'); const candidate = scryptSync(password, salt, 64);
  return hash.length === candidate.length && timingSafeEqual(hash, candidate);
}
export async function authState() {
  const configured = !!(await db.query("SELECT key FROM settings WHERE key='password'")).rowCount;
  const token = (await cookies()).get('library_session')?.value;
  const authenticated = !!token && !!(await db.query('SELECT token_hash FROM sessions WHERE token_hash=$1 AND expires_at>now()', [digest(token)])).rowCount;
  return { configured, authenticated };
}
export async function requireAuth() { if (!(await authState()).authenticated) throw new ApiError(401, 'Войдите в библиотеку'); }
export function checkOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin || new URL(origin).host !== request.headers.get('host')) throw new ApiError(403, 'Запрос с другого сайта отклонён');
}
const attempts = new Map<string, { count: number; until: number }>();
export async function login(request: Request) {
  const { password, setup } = await request.json();
  if (typeof password !== 'string' || password.length < 10 || password.length > 200) throw new ApiError(400, 'Пароль должен содержать от 10 до 200 символов');
  // Global window is intentional: do not trust client-supplied proxy/IP headers on a LAN.
  const key = 'local-library'; const attempt = attempts.get(key);
  if (attempt && attempt.until > Date.now() && attempt.count >= 10) throw new ApiError(429, 'Слишком много попыток. Повторите через 15 минут');
  await transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(481929)');
    const saved = (await client.query("SELECT value FROM settings WHERE key='password'")).rows[0]?.value;
    if (!saved) {
      if (!setup) throw new ApiError(409, 'Сначала установите пароль');
      await client.query("INSERT INTO settings(key,value) VALUES ('password',$1)", [hashPassword(password)]);
    } else if (setup) throw new ApiError(409, 'Пароль уже установлен. Войдите');
    else if (!verifyPassword(password, saved)) {
      attempts.set(key, { count: attempt && attempt.until > Date.now() ? attempt.count + 1 : 1, until: Date.now() + 900000 });
      throw new ApiError(401, 'Неверный пароль');
    }
    const token = randomBytes(32).toString('hex');
    await client.query('DELETE FROM sessions WHERE expires_at<now()');
    await client.query("INSERT INTO sessions VALUES ($1,now()+interval '7 days')", [digest(token)]);
    (await cookies()).set('library_session', token, { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true', maxAge: 604800, path: '/' });
  });
  attempts.delete(key);
  return { ok: true };
}
export async function logout() {
  const jar = await cookies(); const token = jar.get('library_session')?.value;
  if (token) await db.query('DELETE FROM sessions WHERE token_hash=$1', [digest(token)]);
  jar.delete('library_session'); return { ok: true };
}
