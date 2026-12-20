import { Prisma } from '@prisma/client';
import webpush from 'web-push';
import { prisma } from './db.js';
import { env } from './env.js';
import { addDays, fromDateOnly, hourInTz, toDateOnly, todayInTz, utcAtLocal } from './time.js';

export interface CronSummary {
  created: number;
  sent: number;
  failed: number;
}

let vapidReady = false;
function initVapid() {
  if (vapidReady || !env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) return;
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  vapidReady = true;
}

async function sendExpo(token: string, payload: { type: string; title: string; body: string; url?: string }) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (env.EXPO_ACCESS_TOKEN) headers.authorization = `Bearer ${env.EXPO_ACCESS_TOKEN}`;
  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers,
    body: JSON.stringify({ to: token, title: payload.title, body: payload.body, data: { type: payload.type, url: payload.url } }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return { ok: false, invalid: false };
  const json = (await res.json()) as { data?: { status?: string; details?: { error?: string } } };
  const ticket = json.data;
  if (ticket?.status === 'ok') return { ok: true, invalid: false };
  const invalid = ticket?.details?.error === 'DeviceNotRegistered';
  return { ok: false, invalid };
}

async function sendWebPush(token: string, authKeys: Prisma.JsonValue, payload: { type: string; title: string; body: string; url?: string }) {
  initVapid();
  if (!vapidReady) return { ok: false, invalid: false };
  const keys = authKeys as { p256dh?: string; auth?: string } | null;
  if (!keys?.p256dh || !keys?.auth) return { ok: false, invalid: true };
  try {
    await webpush.sendNotification(
      { endpoint: token, keys: { p256dh: keys.p256dh, auth: keys.auth } },
      JSON.stringify(payload),
      { timeout: 10_000 },
    );
    return { ok: true, invalid: false };
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    return { ok: false, invalid: status === 404 || status === 410 };
  }
}

async function deliver() {
  const due = await prisma.notification.findMany({
    where: { status: 'pending', scheduledAt: { lte: new Date() }, attempts: { lt: 3 } },
    select: { id: true, userId: true, payload: true, attempts: true },
    take: 100,
  });
  let sent = 0;
  let failed = 0;
  for (const n of due) {
    const payload = n.payload as { type: string; title: string; body: string; url?: string };
    const devices = await prisma.deviceToken.findMany({ where: { userId: n.userId } });
    let ok = false;
    for (const d of devices) {
      const r = d.channel === 'expo'
        ? await sendExpo(d.token, payload).catch(() => ({ ok: false, invalid: false }))
        : await sendWebPush(d.token, d.authKeys, payload);
      if (r.ok) ok = true;
      if (r.invalid) await prisma.deviceToken.deleteMany({ where: { id: d.id } });
    }
    if (ok) {
      await prisma.notification.update({ where: { id: n.id }, data: { status: 'sent', sentAt: new Date() } });
      sent++;
    } else {
      const attempts = n.attempts + 1;
      await prisma.notification.update({
        where: { id: n.id },
        data: { attempts, status: attempts >= 3 ? 'failed' : 'pending' },
      });
      failed++;
    }
  }
  return { sent, failed };
}

export async function runCron(now = new Date()): Promise<CronSummary> {
  const users = await prisma.user.findMany({ select: { id: true, timezone: true } });
  let created = 0;

  for (const user of users) {
    const today = todayInTz(user.timezone);
    const tomorrow = addDays(today, 1);
    const [y, m] = today.split('-').map(Number);
    const period = new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`);

    // evaluation_due: H-1 (or overdue, sent once)
    const dueInvestments = await prisma.investment.findMany({
      where: { userId: user.id, status: 'active', nextEvaluationAt: { lte: toDateOnly(tomorrow) } },
      select: { id: true, name: true, nextEvaluationAt: true },
    });
    for (const inv of dueInvestments) {
      const d = fromDateOnly(inv.nextEvaluationAt);
      const sendDate = addDays(d, -1);
      const scheduledAt = utcAtLocal(sendDate, 8, user.timezone);
      if (scheduledAt > now) continue;
      const res = await prisma.notification.createMany({
        data: [{
          userId: user.id,
          investmentId: inv.id,
          type: 'evaluation_due',
          payload: {
            type: 'evaluation_due',
            title: 'Evaluasi investasi jatuh tempo',
            body: `Saatnya evaluasi ${inv.name}.`,
            url: `/investments/${inv.id}/evaluate`,
          },
          scheduledAt,
          dedupeKey: `eval:${inv.id}:${d}`,
        }],
        skipDuplicates: true,
      });
      created += res.count;
    }

    // monthly_contribution_prompt: day 1, 08:00 local
    if (Number(today.slice(8, 10)) === 1 && hourInTz(now, user.timezone) >= 8) {
      const activeInvestments = await prisma.investment.findMany({
        where: { userId: user.id, status: 'active' },
        select: { id: true },
      });
      if (activeInvestments.length > 0) {
        const logged = await prisma.investmentMonthlyLog.findMany({
          where: { investmentId: { in: activeInvestments.map((i) => i.id) }, period },
          select: { investmentId: true },
        });
        const loggedSet = new Set(logged.map((l) => l.investmentId));
        if (activeInvestments.some((i) => !loggedSet.has(i.id))) {
          const res = await prisma.notification.createMany({
            data: [{
              userId: user.id,
              investmentId: null,
              type: 'monthly_contribution_prompt',
              payload: {
                type: 'monthly_contribution_prompt',
                title: 'Setoran bulanan',
                body: 'Sanggup setor bulan ini?',
                url: '/investments/contribute',
              },
              scheduledAt: utcAtLocal(today, 8, user.timezone),
              dedupeKey: `monthly:${y}-${String(m).padStart(2, '0')}`,
            }],
            skipDuplicates: true,
          });
          created += res.count;
        }
      }
    }
  }

  const { sent, failed } = await deliver();
  return { created, sent, failed };
}
