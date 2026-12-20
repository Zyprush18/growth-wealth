import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { authHook } from '../auth.js';
import { prisma } from '../db.js';
import { HttpError, parse } from '../http.js';

const deviceSchema = z.object({
  channel: z.enum(['expo', 'webpush']),
  token: z.string().trim().min(1).max(2000),
  auth_keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }).optional().nullable(),
});

export async function registerDevices(app: FastifyInstance) {
  app.post('/devices', { preHandler: authHook }, async (request) => {
    const b = parse(deviceSchema, request.body);
    if (b.channel === 'webpush' && !b.auth_keys) throw new HttpError(422, 'auth_keys wajib untuk webpush');
    const authKeys = b.channel === 'webpush' ? (b.auth_keys as Prisma.InputJsonValue) : undefined;
    const token = await prisma.deviceToken.upsert({
      where: { token: b.token },
      create: { userId: request.userId, channel: b.channel, token: b.token, authKeys },
      update: { userId: request.userId, channel: b.channel, authKeys, lastSeenAt: new Date() },
      select: { id: true, channel: true, token: true, lastSeenAt: true },
    });
    return { device: token };
  });

  app.delete('/devices/:id', { preHandler: authHook }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const res = await prisma.deviceToken.deleteMany({ where: { id, userId: request.userId } });
    if (res.count === 0) throw new HttpError(404, 'Perangkat tidak ditemukan');
    reply.code(204).send();
  });

  app.get('/notifications', { preHandler: authHook }, async (request) => {
    const items = await prisma.notification.findMany({
      where: { userId: request.userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, type: true, payload: true, scheduledAt: true, sentAt: true, readAt: true, status: true, investmentId: true },
    });
    return { items };
  });

  app.patch('/notifications/:id/read', { preHandler: authHook }, async (request) => {
    const { id } = request.params as { id: string };
    const existing = await prisma.notification.findFirst({ where: { id, userId: request.userId }, select: { id: true } });
    if (!existing) throw new HttpError(404, 'Notifikasi tidak ditemukan');
    return prisma.notification.update({ where: { id }, data: { readAt: new Date() }, select: { id: true, readAt: true } });
  });
}
