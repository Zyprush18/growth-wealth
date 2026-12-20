import type { FastifyInstance, FastifyRequest } from 'fastify';
import { verify } from 'argon2';
import { prisma } from './db.js';
import { HttpError } from './http.js';

declare module 'fastify' {
  interface FastifyRequest {
    userId: string;
    userTimezone: string;
  }
}

export async function authenticate(request: FastifyRequest) {
  try {
    await request.jwtVerify();
  } catch {
    throw new HttpError(401, 'Token tidak valid atau kedaluwarsa');
  }
  const { sub, typ } = request.user as { sub?: string; typ?: string };
  if (!sub || typ !== 'access') throw new HttpError(401, 'Token tidak valid');
  const user = await prisma.user.findUnique({
    where: { id: sub },
    select: { id: true, timezone: true },
  });
  if (!user) throw new HttpError(401, 'Token tidak valid');
  request.userId = user.id;
  request.userTimezone = user.timezone;
}

export const authHook: never = { preHandler: authenticate } as never;

export async function registerAuth(app: FastifyInstance) {
  const refreshSecret = process.env.JWT_REFRESH_SECRET;
  if (!refreshSecret) throw new Error('Missing env: JWT_REFRESH_SECRET');

  app.post('/auth/login', async (request, reply) => {
    const { email, password } = (request.body ?? {}) as { email?: string; password?: string };
    if (!email || !password) throw new HttpError(422, 'Email dan password wajib diisi');
    const key = `${request.ip}|${email.toLowerCase()}`;
    const failures = loginFailures.get(key) ?? [];
    const recent = failures.filter((t) => Date.now() - t < 15 * 60 * 1000);
    if (recent.length >= 5) throw new HttpError(429, 'Terlalu banyak percobaan login. Coba lagi nanti.');
    loginFailures.set(key, recent);

    const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } });
    const ok = user ? await verify(user.passwordHash, password).catch(() => false) : false;
    if (!user || !ok) {
      recent.push(Date.now());
      loginFailures.set(key, recent);
      throw new HttpError(401, 'Email atau password salah');
    }
    loginFailures.delete(key);

    const accessToken = await app.jwt.sign({ sub: user.id, typ: 'access' }, { expiresIn: '15m' });
    const refreshToken = await app.jwt.sign({ sub: user.id, typ: 'refresh' }, { key: refreshSecret, expiresIn: '30d' });
    reply.setCookie('refresh_token', refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/auth',
      maxAge: 30 * 24 * 60 * 60,
    });
    return { access_token: accessToken, token_type: 'Bearer', expires_in: 900, user: { id: user.id, email: user.email, timezone: user.timezone } };
  });

  app.post('/auth/refresh', async (request, reply) => {
    const token = request.cookies?.refresh_token;
    if (!token) throw new HttpError(401, 'Refresh token tidak ada');
    let sub: string;
    try {
      const payload = await app.jwt.verify<{ sub?: string; typ?: string }>(token, { key: refreshSecret });
      if (payload.typ !== 'refresh' || !payload.sub) throw new Error('bad');
      sub = payload.sub;
    } catch {
      throw new HttpError(401, 'Refresh token tidak valid');
    }
    const user = await prisma.user.findUnique({ where: { id: sub }, select: { id: true, email: true, timezone: true } });
    if (!user) throw new HttpError(401, 'Refresh token tidak valid');
    const accessToken = await app.jwt.sign({ sub: user.id, typ: 'access' }, { expiresIn: '15m' });
    return { access_token: accessToken, token_type: 'Bearer', expires_in: 900, user };
  });

  app.post('/auth/logout', async (_request, reply) => {
    reply.clearCookie('refresh_token', { path: '/auth' });
    return { ok: true };
  });
}

const loginFailures = new Map<string, number[]>();
