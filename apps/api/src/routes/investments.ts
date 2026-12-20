import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { authHook } from '../auth.js';
import { prisma } from '../db.js';
import { HttpError, parse } from '../http.js';
import { FALLBACK_FAILURE_TEXT, runAnalysis2 } from '../ai/advice.js';
import { addDays, fromDateOnly, toDateOnly, todayInTz } from '../time.js';

const dateRe = /^\d{4}-\d{2}-\d{2}$/;

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  goal: z.string().trim().min(1).max(300),
  horizon_months: z.number().int().positive().max(1200),
  risk_profile: z.enum(['konservatif', 'moderat', 'agresif']),
  product_type: z.enum(['deposito', 'obligasi', 'saham', 'reksadana', 'emas', 'kripto']),
  risk_categories: z.array(z.enum(['likuiditas', 'pasar', 'volatilitas', 'gagal_bayar'])).min(1),
  risk_note: z.string().trim().min(1).max(500),
  monthly_target: z.number().int().positive(),
  evaluation_interval_days: z.number().int().min(30).max(365).default(30),
  next_evaluation_at: z.string().regex(dateRe).optional(),
});

const updateSchema = createSchema.partial().omit({ risk_categories: true }).extend({
  risk_categories: z.array(z.enum(['likuiditas', 'pasar', 'volatilitas', 'gagal_bayar'])).min(1).optional(),
});

const logSchema = z.object({
  period: z.union([z.string().regex(/^\d{4}-\d{2}$/), z.string().regex(dateRe)]).transform((p) => (p.length === 7 ? `${p}-01` : p)),
  status: z.enum(['sanggup', 'tidak_sanggup']),
  amount_actual: z.number().int().min(0).default(0),
  reason_code: z.enum(['emergency_used', 'unexpected_expense', 'income_dropped', 'other']).optional().nullable(),
  reason_note: z.string().trim().max(300).optional().nullable(),
});

const evaluationSchema = z.object({
  scheduled_for: z.string().regex(dateRe).optional(),
  outcome: z.enum(['lanjut', 'ubah', 'hentikan']),
  notes: z.string().trim().max(2000).optional().nullable(),
});

function mapLog(l: { period: Date } & Record<string, unknown>) {
  return { ...l, period: fromDateOnly(l.period) };
}

export async function registerInvestments(app: FastifyInstance) {
  app.post('/investments', { preHandler: authHook }, async (request, reply) => {
    const b = parse(createSchema, request.body);
    const start = b.next_evaluation_at ?? addDays(todayInTz(request.userTimezone), b.evaluation_interval_days);
    const inv = await prisma.investment.create({
      data: {
        userId: request.userId,
        name: b.name,
        goal: b.goal,
        horizonMonths: b.horizon_months,
        riskProfile: b.risk_profile,
        productType: b.product_type,
        riskNote: b.risk_note,
        monthlyTarget: b.monthly_target,
        evaluationIntervalDays: b.evaluation_interval_days,
        nextEvaluationAt: toDateOnly(start),
        riskCategories: { create: [...new Set(b.risk_categories)].map((category) => ({ category })) },
      },
      include: { riskCategories: { select: { category: true } } },
    });
    reply.code(201);
    return { investment: inv };
  });

  app.get('/investments', { preHandler: authHook }, async (request) => {
    const rows = await prisma.investment.findMany({
      where: { userId: request.userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, name: true, goal: true, horizonMonths: true, riskProfile: true, productType: true,
        riskNote: true, monthlyTarget: true, evaluationIntervalDays: true, nextEvaluationAt: true,
        status: true, createdAt: true, updatedAt: true,
        riskCategories: { select: { category: true } },
      },
    });
    return {
      items: rows.map((r) => ({ ...r, nextEvaluationAt: fromDateOnly(r.nextEvaluationAt), riskCategories: r.riskCategories.map((c) => c.category) })),
    };
  });

  app.get('/investments/:id', { preHandler: authHook }, async (request) => {
    const { id } = request.params as { id: string };
    const inv = await prisma.investment.findFirst({
      where: { id, userId: request.userId },
      include: {
        riskCategories: { select: { category: true } },
        monthlyLogs: { orderBy: { period: 'desc' }, take: 12 },
        evaluations: { orderBy: { scheduledFor: 'desc' }, take: 12 },
      },
    });
    if (!inv) throw new HttpError(404, 'Investasi tidak ditemukan');
    return {
      investment: {
        ...inv,
        nextEvaluationAt: fromDateOnly(inv.nextEvaluationAt),
        riskCategories: inv.riskCategories.map((c) => c.category),
        monthlyLogs: inv.monthlyLogs.map(mapLog),
        evaluations: inv.evaluations.map((e) => ({ ...e, scheduledFor: fromDateOnly(e.scheduledFor) })),
      },
    };
  });

  app.patch('/investments/:id', { preHandler: authHook }, async (request) => {
    const { id } = request.params as { id: string };
    const b = parse(updateSchema, request.body);
    const existing = await prisma.investment.findFirst({ where: { id, userId: request.userId }, select: { id: true } });
    if (!existing) throw new HttpError(404, 'Investasi tidak ditemukan');
    const { risk_categories, next_evaluation_at, ...rest } = b;
    const inv = await prisma.$transaction(async (tx) => {
      if (risk_categories) {
        await tx.investmentRiskCategory.deleteMany({ where: { investmentId: id } });
        await tx.investmentRiskCategory.createMany({
          data: [...new Set(risk_categories)].map((category) => ({ investmentId: id, category })),
        });
      }
      return tx.investment.update({
        where: { id },
        data: {
          ...rest,
          ...(next_evaluation_at ? { nextEvaluationAt: toDateOnly(next_evaluation_at) } : {}),
        },
        include: { riskCategories: { select: { category: true } } },
      });
    });
    return {
      investment: {
        ...inv,
        nextEvaluationAt: fromDateOnly(inv.nextEvaluationAt),
        riskCategories: inv.riskCategories.map((c) => c.category),
      },
    };
  });

  app.delete('/investments/:id', { preHandler: authHook }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const res = await prisma.investment.deleteMany({ where: { id, userId: request.userId } });
    if (res.count === 0) throw new HttpError(404, 'Investasi tidak ditemukan');
    reply.code(204).send();
  });

  app.post('/investments/:id/logs', { preHandler: authHook }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const b = parse(logSchema, request.body);
    const inv = await prisma.investment.findFirst({
      where: { id, userId: request.userId },
      select: { id: true, status: true, monthlyTarget: true },
    });
    if (!inv) throw new HttpError(404, 'Investasi tidak ditemukan');
    if (inv.status === 'closed') throw new HttpError(409, 'Investasi sudah ditutup');

    let reasonCode: string | null = null;
    let reasonNote: string | null = null;
    if (b.status === 'sanggup') {
      if (!(b.amount_actual > 0)) throw new HttpError(422, 'amount_actual wajib > 0 untuk status sanggup');
      if (b.reason_code || b.reason_note) throw new HttpError(422, 'reason hanya untuk status tidak_sanggup');
    } else {
      if (!b.reason_code) throw new HttpError(422, 'reason_code wajib untuk status tidak_sanggup');
      reasonCode = b.reason_code;
      reasonNote = b.reason_note ?? null;
      if (reasonCode === 'other' && (!reasonNote || reasonNote.length < 5 || reasonNote.length > 300)) {
        throw new HttpError(422, 'reason_note wajib 5–300 karakter untuk reason_code other');
      }
    }

    const exists = await prisma.investmentMonthlyLog.findUnique({
      where: { investmentId_period: { investmentId: id, period: toDateOnly(b.period) } },
      select: { id: true },
    });
    if (exists) throw new HttpError(409, 'Log bulan ini sudah ada; edit log yang ada');

    let log;
    try {
      log = await prisma.investmentMonthlyLog.create({
        data: {
          investmentId: id,
          period: toDateOnly(b.period),
          status: b.status,
          amountActual: b.amount_actual,
          reasonCode: reasonCode as never,
          reasonNote,
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new HttpError(409, 'Log bulan ini sudah ada; edit log yang ada');
      }
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2010') {
        throw new HttpError(422, 'Data log tidak valid');
      }
      throw e;
    }

    let aiAnalysis: unknown = null;
    let fallbackText: string | null = null;
    if (b.status === 'tidak_sanggup') {
      const pattern = await prisma.investmentMonthlyLog.findMany({
        where: { investmentId: id },
        orderBy: { period: 'desc' },
        take: 3,
        select: { period: true, status: true, amountActual: true },
      });
      const aiInput = {
        reason_code: reasonCode,
        reason_note: reasonNote,
        monthly_target: Number(inv.monthlyTarget),
        pattern_3m: pattern.map((p) => ({
          period: fromDateOnly(p.period).slice(0, 7),
          status: p.status,
          amount_actual: Number(p.amountActual),
        })),
      };
      const result = await runAnalysis2(request.userId, request.userTimezone, aiInput);
      if (result.ai_analysis) {
        log = await prisma.investmentMonthlyLog.update({
          where: { id: log.id },
          data: { aiAnalysis: result.ai_analysis as Prisma.InputJsonValue },
        });
        aiAnalysis = result.ai_analysis;
      } else {
        fallbackText = FALLBACK_FAILURE_TEXT[reasonCode ?? 'other'];
      }
    }

    reply.code(201);
    return { log: mapLog(log as typeof log & { period: Date }), ai_analysis: aiAnalysis, fallback_text: fallbackText };
  });

  app.get('/investments/:id/logs', { preHandler: authHook }, async (request) => {
    const { id } = request.params as { id: string };
    const inv = await prisma.investment.findFirst({ where: { id, userId: request.userId }, select: { id: true } });
    if (!inv) throw new HttpError(404, 'Investasi tidak ditemukan');
    const logs = await prisma.investmentMonthlyLog.findMany({
      where: { investmentId: id },
      orderBy: { period: 'desc' },
      take: 50,
    });
    return {
      items: logs.map((l) => ({
        ...l,
        period: fromDateOnly(l.period),
        fallback_text: l.status === 'tidak_sanggup' && !l.aiAnalysis ? FALLBACK_FAILURE_TEXT[l.reasonCode ?? 'other'] : null,
      })),
    };
  });

  app.get('/evaluations/due', { preHandler: authHook }, async (request) => {
    const today = todayInTz(request.userTimezone);
    const rows = await prisma.investment.findMany({
      where: { userId: request.userId, status: 'active', nextEvaluationAt: { lte: toDateOnly(today) } },
      orderBy: { nextEvaluationAt: 'asc' },
      select: { id: true, name: true, goal: true, nextEvaluationAt: true, evaluationIntervalDays: true, monthlyTarget: true },
    });
    return { items: rows.map((r) => ({ ...r, nextEvaluationAt: fromDateOnly(r.nextEvaluationAt) })) };
  });

  app.post('/investments/:id/evaluations', { preHandler: authHook }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const b = parse(evaluationSchema, request.body);
    const inv = await prisma.investment.findFirst({
      where: { id, userId: request.userId },
      select: { id: true, nextEvaluationAt: true, evaluationIntervalDays: true, status: true },
    });
    if (!inv) throw new HttpError(404, 'Investasi tidak ditemukan');
    if (inv.status === 'closed') throw new HttpError(409, 'Investasi sudah ditutup');
    const scheduled = b.scheduled_for ?? fromDateOnly(inv.nextEvaluationAt);
    const done = await prisma.investmentEvaluation.findFirst({
      where: { investmentId: id, scheduledFor: toDateOnly(scheduled), completedAt: { not: null } },
      select: { id: true },
    });
    if (done) throw new HttpError(409, 'Evaluasi jadwal ini sudah selesai');

    const next = addDays(scheduled, inv.evaluationIntervalDays);
    const result = await prisma.$transaction(async (tx) => {
      const pending = await tx.investmentEvaluation.findFirst({
        where: { investmentId: id, scheduledFor: toDateOnly(scheduled), completedAt: null },
        select: { id: true },
      });
      const data = {
        completedAt: new Date(),
        outcome: b.outcome,
        notes: b.notes ?? null,
      };
      const evaluation = pending
        ? await tx.investmentEvaluation.update({ where: { id: pending.id }, data, select: { id: true, scheduledFor: true, completedAt: true, outcome: true, notes: true } })
        : await tx.investmentEvaluation.create({
            data: { investmentId: id, scheduledFor: toDateOnly(scheduled), ...data },
            select: { id: true, scheduledFor: true, completedAt: true, outcome: true, notes: true },
          });
      const investment = await tx.investment.update({
        where: { id },
        data: {
          nextEvaluationAt: toDateOnly(next),
          ...(b.outcome === 'hentikan' ? { status: 'closed' as const } : {}),
        },
        select: { id: true, name: true, status: true, nextEvaluationAt: true },
      });
      return { evaluation, investment };
    });
    reply.code(201);
    return {
      evaluation: { ...result.evaluation, scheduledFor: fromDateOnly(result.evaluation.scheduledFor) },
      investment: { ...result.investment, nextEvaluationAt: fromDateOnly(result.investment.nextEvaluationAt) },
    };
  });
}
