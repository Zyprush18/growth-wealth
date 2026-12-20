import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { authHook } from '../auth.js';
import { prisma } from '../db.js';
import { HttpError, parse } from '../http.js';
import { computeImpact, formatRupiah, type PlanItemInput } from '../money.js';
import { getBalances } from './income.js';
import { runAdvice1 } from '../ai/advice.js';

const itemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  amount: z.number().int().positive(),
  priority: z.number().int().min(1).max(3),
  fund_source: z.enum(['pokok', 'darurat', 'keinginan', 'dingin']),
});

const planSchema = z.object({
  cash_on_hand: z.number().int().positive(),
  items: z.array(itemSchema).min(1).max(100),
});

export function fallbackAdviceText(impact: Record<string, { status: string; kurang: number }>): string {
  const kurang = Object.entries(impact).filter(([, v]) => v.status === 'kurang');
  if (!kurang.length) return 'Semua pos cukup. Jalankan item prioritas 1 lebih dulu.';
  return kurang.map(([pos, v]) => `Pos ${pos} kurang ${formatRupiah(v.kurang)}; tunda item prioritas 3.`).join(' ');
}

export async function registerSpending(app: FastifyInstance) {
  app.post('/spending-plans', { preHandler: authHook }, async (request, reply) => {
    const body = parse(planSchema, request.body);
    const balances = await getBalances(request.userId);
    const impact = computeImpact(balances, body.items as PlanItemInput[], body.cash_on_hand);
    const plan = await prisma.spendingPlan.create({
      data: {
        userId: request.userId,
        cashOnHand: body.cash_on_hand,
        impact: impact as unknown as Prisma.InputJsonValue,
        items: {
          create: body.items.map((i) => ({
            name: i.name,
            amount: i.amount,
            priority: i.priority,
            fundSource: i.fund_source,
          })),
        },
      },
      include: { items: true },
    });
    reply.code(201);
    return { plan, computed: impact };
  });

  app.get('/spending-plans', { preHandler: authHook }, async (request) => {
    const plans = await prisma.spendingPlan.findMany({
      where: { userId: request.userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true, cashOnHand: true, impact: true, status: true, aiRecommendation: true,
        createdAt: true, items: { select: { id: true, name: true, amount: true, priority: true, fundSource: true, executedAt: true } },
      },
    });
    return { items: plans };
  });

  app.get('/spending-plans/:id', { preHandler: authHook }, async (request) => {
    const { id } = request.params as { id: string };
    const plan = await prisma.spendingPlan.findFirst({
      where: { id, userId: request.userId },
      select: {
        id: true, cashOnHand: true, impact: true, status: true, aiRecommendation: true,
        createdAt: true, items: { select: { id: true, name: true, amount: true, priority: true, fundSource: true, executedAt: true } },
      },
    });
    if (!plan) throw new HttpError(404, 'Rencana belanja tidak ditemukan');
    const impact = plan.impact as unknown as Record<string, { status: 'cukup' | 'kurang'; kurang: number }>;
    return { plan, fallback_text: plan.aiRecommendation ? null : fallbackAdviceText(impact) };
  });

  app.post('/spending-plans/:id/advice', { preHandler: authHook }, async (request) => {
    const { id } = request.params as { id: string };
    const plan = await prisma.spendingPlan.findFirst({
      where: { id, userId: request.userId },
      include: { items: { orderBy: { priority: 'asc' } } },
    });
    if (!plan) throw new HttpError(404, 'Rencana belanja tidak ditemukan');

    const impact = plan.impact as unknown as Record<string, { sisa: number; status: string; kurang: number }>;
    const aiInput = {
      cash_on_hand: Number(plan.cashOnHand),
      impact: {
        pokok: impact.pokok?.sisa ?? 0,
        darurat: impact.darurat?.sisa ?? 0,
        keinginan: impact.keinginan?.sisa ?? 0,
        dingin: impact.dingin?.sisa ?? 0,
      },
      items: plan.items.map((i) => ({
        name: i.name,
        amount: Number(i.amount),
        priority: i.priority,
        fund_source: i.fundSource,
      })),
    };
    const result = await runAdvice1(request.userId, request.userTimezone, aiInput);
    if (result.ai_recommendation) {
      await prisma.spendingPlan.update({
        where: { id: plan.id },
        data: {
          aiRecommendation: result.ai_recommendation as Prisma.InputJsonValue,
          aiModel: result.ai_model,
          aiTokens: result.cached ? 1 : (result.ai_tokens ?? 1),
          cacheKey: result.cache_key,
          status: 'advised',
        },
      });
    }
    return {
      ai_recommendation: result.ai_recommendation,
      ai_model: result.ai_model,
      cached: result.cached,
      impact: plan.impact,
      fallback_text: result.ai_recommendation ? null : fallbackAdviceText(impact),
    };
  });

  app.post('/spending-plan-items/:id/execute', { preHandler: authHook }, async (request) => {
    const { id } = request.params as { id: string };
    const item = await prisma.spendingPlanItem.findFirst({
      where: { id, plan: { userId: request.userId } },
      select: { id: true, planId: true, executedAt: true },
    });
    if (!item) throw new HttpError(404, 'Item tidak ditemukan');
    if (item.executedAt) throw new HttpError(409, 'Item sudah dieksekusi');
    const updated = await prisma.spendingPlanItem.update({
      where: { id },
      data: { executedAt: new Date() },
      select: { id: true, name: true, amount: true, fundSource: true, priority: true, executedAt: true },
    });
    await prisma.spendingPlan.update({ where: { id: item.planId }, data: { status: 'applied' } });
    return { item: updated, balances: await getBalances(request.userId) };
  });
}
