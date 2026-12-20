import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import cron from 'node-cron';
import { Prisma } from '@prisma/client';
import { env } from './env.js';
import { prisma } from './db.js';
import { HttpError } from './http.js';
import { authHook, registerAuth } from './auth.js';
import { registerIncome } from './routes/income.js';
import { registerSpending } from './routes/spending.js';
import { registerInvestments } from './routes/investments.js';
import { registerProjects, registerPublic } from './routes/projects.js';
import { registerDevices } from './routes/devices.js';
import { runCron } from './cron.js';

const app = Fastify({ logger: { redact: ['req.headers.authorization', 'req.headers.cookie', 'req.body.password'] } });

await app.register(cors, { origin: env.APP_URL, credentials: true });
await app.register(cookie);
await app.register(jwt, { secret: env.JWT_SECRET });
await app.register(rateLimit, { max: 120, timeWindow: '1 minute' });

app.decorateRequest('userId', '');
app.decorateRequest('userTimezone', '');

app.setErrorHandler((err, request, reply) => {
  if (err instanceof HttpError) return reply.code(err.status).send({ error: err.message });
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return reply.code(409).send({ error: 'Data duplikat' });
    if (err.code === 'P2025') return reply.code(404).send({ error: 'Data tidak ditemukan' });
  }
  const status = (err as { statusCode?: number }).statusCode;
  if (status === 429) return reply.code(429).send({ error: 'Terlalu banyak request' });
  if (status && status >= 400 && status < 500) return reply.code(status).send({ error: (err as Error).message });
  request.log.error({ err }, 'unhandled error');
  return reply.code(500).send({ error: 'Internal server error' });
});

app.get('/health', async () => ({ ok: true }));
app.get('/health/db', async () => {
  await prisma.$queryRaw`SELECT 1`;
  return { ok: true };
});

app.post('/internal/cron', async (request, reply) => {
  const secret = request.headers['x-cron-secret'];
  if (!env.CRON_SECRET || secret !== env.CRON_SECRET) {
    return reply.code(401).send({ error: 'Unauthorized' });
  }
  return runCron();
});

await registerAuth(app);
await registerIncome(app);
await registerSpending(app);
await registerInvestments(app);
await registerProjects(app);
await registerPublic(app);
await registerDevices(app);

app.get('/me', { preHandler: authHook }, async (request) => {
  const user = await prisma.user.findUnique({
    where: { id: request.userId },
    select: { id: true, email: true, timezone: true },
  });
  return { user };
});

cron.schedule('*/15 * * * *', () => {
  runCron().catch((err) => app.log.error({ err }, 'cron failed'));
});

const port = env.PORT;
app.listen({ port, host: '0.0.0.0' }).then(() => {
  app.log.info(`API listening on :${port}`);
});
