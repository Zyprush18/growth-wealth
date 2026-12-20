import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authHook } from '../auth.js';
import { prisma } from '../db.js';
import { HttpError, parse } from '../http.js';
import { allocateBalances, splitIncome, type Balances } from '../money.js';

const incomeSchema = z.object({
  source_name: z.string().trim().min(1).max(80),
  gross_amount: z.number().int().positive().max(9_999_999_999_999),
  received_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().trim().max(500).optional().nullable(),
});

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export async function getBalances(userId: string): Promise<Balances> {
  const [inc, exp] = await Promise.all([
    prisma.incomeAllocation.aggregate({
      where: { userId },
      _sum: { uangPokok: true, danaDarurat: true, danaKeinginan: true, uangDingin: true },
    }),
    prisma.spendingPlanItem.groupBy({
      by: ['fundSource'],
      where: { executedAt: { not: null }, plan: { userId } },
      _sum: { amount: true },
    }),
  ]);
  const balances = allocateBalances({
    uang_pokok: inc._sum.uangPokok ?? 0,
    dana_darurat: inc._sum.danaDarurat ?? 0,
    dana_keinginan: inc._sum.danaKeinginan ?? 0,
    uang_dingin: inc._sum.uangDingin ?? 0,
  });
  for (const row of exp) {
    balances[row.fundSource] -= Number(row._sum.amount ?? 0);
  }
  return balances;
}

export async function registerIncome(app: FastifyInstance) {
  app.post('/income', { preHandler: authHook }, async (request, reply) => {
    const body = parse(incomeSchema, request.body);
    const split = splitIncome(body.gross_amount);
    const row = await prisma.incomeAllocation.create({
      data: {
        userId: request.userId,
        sourceName: body.source_name,
        grossAmount: body.gross_amount,
        uangPokok: split.uang_pokok,
        danaDarurat: split.dana_darurat,
        danaKeinginan: split.dana_keinginan,
        uangDingin: split.uang_dingin,
        receivedAt: new Date(`${body.received_at}T00:00:00.000Z`),
        note: body.note ?? null,
      },
    });
    reply.code(201);
    return { allocation: row, balances: await getBalances(request.userId) };
  });

  app.get('/income', { preHandler: authHook }, async (request) => {
    const pageRaw = (request.query as { page?: string }).page;
    const page = Math.max(1, Number.parseInt(pageRaw ?? '1', 10) || 1);
    const take = 50;
    const rows = await prisma.incomeAllocation.findMany({
      where: { userId: request.userId },
      orderBy: [{ receivedAt: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * take,
      take: take + 1,
      select: {
        id: true, sourceName: true, grossAmount: true, uangPokok: true, danaDarurat: true,
        danaKeinginan: true, uangDingin: true, receivedAt: true, note: true, createdAt: true,
      },
    });
    return { items: rows.slice(0, take), page, has_more: rows.length > take };
  });

  app.patch('/income/:id/note', { preHandler: authHook }, async (request) => {
    const { id } = request.params as { id: string };
    const note = parse(z.object({ note: z.string().trim().max(500).nullable() }), request.body).note;
    const existing = await prisma.incomeAllocation.findFirst({ where: { id, userId: request.userId }, select: { id: true } });
    if (!existing) throw new HttpError(404, 'Pemasukan tidak ditemukan');
    return prisma.incomeAllocation.update({ where: { id }, data: { note }, select: { id: true, note: true } });
  });

  app.get('/balances', { preHandler: authHook }, async (request) => {
    return { balances: await getBalances(request.userId) };
  });

  void dateSchema;
}
