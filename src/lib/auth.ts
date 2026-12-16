import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

const COOKIE = 'ms_admin';

function sign(value: string) {
  const secret = process.env.ADMIN_SECRET;
  if (!secret) throw new Error('Falta ADMIN_SECRET');
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

export function checkPassword(password: string) {
  const expected = process.env.ADMIN_PASSWORD ?? '';
  const a = Buffer.from(password);
  const b = Buffer.from(expected);
  return expected.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function startSession() {
  const expires = Date.now() + 1000 * 60 * 60 * 24 * 7;
  const value = `${expires}.${sign(String(expires))}`;
  (await cookies()).set(COOKIE, value, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 7 });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function isAdmin() {
  const value = (await cookies()).get(COOKIE)?.value;
  if (!value) return false;
  const [expires, sig] = value.split('.');
  if (!expires || !sig || Number(expires) < Date.now()) return false;
  const expected = sign(expires);
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

export async function requireAdmin() {
  if (!(await isAdmin())) redirect('/admin/login');
}
