import { createHash } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { dayRangeInTz } from '../time.js';

export const PROMPT_VERSION = 'v1';
const SYSTEM_PROMPT =
  'Kamu penasihat keuangan. Nominal & persentase sudah dihitung backend; jangan hitung ulang atau mengarang angka. Balas JSON sesuai schema.';

export const adviceSchema = z.object({
  summary: z.string().min(1),
  priorities: z.array(z.string()),
  risks: z.array(z.string()),
});

export const failureAnalysisSchema = z.object({
  summary: z.string().min(1),
  suggestion: z.string().min(1),
});

type JsonSchema = Record<string, unknown>;

function chatBody(model: string, name: string, schema: JsonSchema) {
  return {
    model,
    max_tokens: 400,
    temperature: 0.2,
    response_format: {
      type: 'json_schema',
      json_schema: { name, strict: true, schema },
    },
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: '' },
    ],
  };
}

export function cacheKey(input: unknown): string {
  return createHash('sha256').update(JSON.stringify(input) + PROMPT_VERSION).digest('hex');
}

const inFlight = new Set<string>();

/** One AI call; returns parsed JSON or null on any failure (timeout, HTTP, schema). */
async function callAi(
  schemaName: 'advice' | 'failure_analysis',
  jsonSchema: JsonSchema,
  userPayload: unknown,
  validator: z.ZodTypeAny,
): Promise<{ data: unknown; model: string; tokens: number } | null> {
  if (!env.AI_BASE_URL || !env.AI_API_KEY || !env.AI_MODEL) return null;
  const body = chatBody(env.AI_MODEL, schemaName, jsonSchema);
  body.messages[1] = { role: 'user', content: JSON.stringify(userPayload) };
  try {
    const res = await fetch(`${env.AI_BASE_URL.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.AI_API_KEY}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { total_tokens?: number };
    };
    const content = json.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return null;
    const parsed = validator.safeParse(JSON.parse(content));
    if (!parsed.success) return null;
    return {
      data: parsed.data,
      model: env.AI_MODEL,
      tokens: Math.max(1, Math.trunc(json.usage?.total_tokens ?? 1)),
    };
  } catch {
    return null;
  }
}

/** Successful (non-cached) AI call count for user today in their timezone. */
export async function aiCallsToday(userId: string, timezone: string): Promise<number> {
  const { start, end } = dayRangeInTz(timezone);
  const [plans, logs] = await Promise.all([
    prisma.spendingPlan.count({
      where: { userId, aiRecommendation: { not: null as never }, createdAt: { gte: start, lt: end } },
    }),
    prisma.investmentMonthlyLog.count({
      where: {
        aiAnalysis: { not: null as never },
        createdAt: { gte: start, lt: end },
        investment: { userId },
      },
    }),
  ]);
  return plans + logs;
}

export async function isOverQuota(userId: string, timezone: string): Promise<boolean> {
  return (await aiCallsToday(userId, timezone)) >= env.AI_DAILY_CAP;
}

export async function withUserLock<T>(userId: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  if (inFlight.has(userId)) return fallback;
  inFlight.add(userId);
  try {
    return await fn();
  } finally {
    inFlight.delete(userId);
  }
}

const adviceJsonSchema: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'priorities', 'risks'],
  properties: {
    summary: { type: 'string' },
    priorities: { type: 'array', items: { type: 'string' } },
    risks: { type: 'array', items: { type: 'string' } },
  },
};

const failureJsonSchema: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'suggestion'],
  properties: {
    summary: { type: 'string' },
    suggestion: { type: 'string' },
  },
};

export const FALLBACK_FAILURE_TEXT: Record<string, string> = {
  emergency_used: 'Dana darurat terpakai bulan ini. Setoran ditunda, evaluasi ulang target saat arus kas pulih.',
  unexpected_expense: 'Ada pengeluaran mendadak. Catat pengeluaran, lalu pertimbangkan setoran lebih kecil bulan depan.',
  income_dropped: 'Pemasukan turun. Tinjau ulang target setoran agar realistis dengan pemasukan saat ini.',
  other: 'Setoran tidak tercapai. Baca catatan alasan dan sesuaikan target atau jadwal evaluasi.',
};

export async function runAdvice1(userId: string, timezone: string, input: unknown) {
  return withUserLock(userId, async () => {
    const key = cacheKey(input);
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const cached = await prisma.spendingPlan.findFirst({
      where: { userId, cacheKey: key, aiRecommendation: { not: null as never }, createdAt: { gte: cutoff } },
      orderBy: { createdAt: 'desc' },
      select: { aiRecommendation: true, aiModel: true },
    });
    if (cached) {
      return { ai_recommendation: cached.aiRecommendation, ai_model: cached.aiModel, cached: true, cache_key: key };
    }
    if (await isOverQuota(userId, timezone)) {
      return { ai_recommendation: null, ai_model: null, cached: false, cache_key: key };
    }
    const result = await callAi('advice', adviceJsonSchema, input, adviceSchema);
    if (!result) return { ai_recommendation: null, ai_model: null, cached: false, cache_key: key };
    return {
      ai_recommendation: result.data,
      ai_model: result.model,
      ai_tokens: result.tokens,
      cached: false,
      cache_key: key,
    };
  }, { ai_recommendation: null, ai_model: null, cached: false, cache_key: cacheKey(input) });
}

// AI-2 cache: in-process memo (single API process per docs/infrastructure.md).
const failureCache = new Map<string, { at: number; data: unknown; model: string }>();

export async function runAnalysis2(userId: string, timezone: string, input: unknown) {
  return withUserLock(userId, async () => {
    const key = cacheKey(input);
    const hit = failureCache.get(key);
    if (hit && Date.now() - hit.at < 24 * 60 * 60 * 1000) {
      return { ai_analysis: hit.data, ai_model: hit.model, cached: true };
    }
    if (await isOverQuota(userId, timezone)) return { ai_analysis: null, ai_model: null, cached: false };
    const result = await callAi('failure_analysis', failureJsonSchema, input, failureAnalysisSchema);
    if (!result) return { ai_analysis: null, ai_model: null, cached: false };
    failureCache.set(key, { at: Date.now(), data: result.data, model: result.model });
    return { ai_analysis: result.data, ai_model: result.model, cached: false };
  }, { ai_analysis: null, ai_model: null, cached: false });
}
