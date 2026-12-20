import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const candidates = ['.env', '../../.env'].map((p) => resolve(process.cwd(), p));
for (const p of candidates) {
  if (existsSync(p)) {
    process.loadEnvFile(p);
    break;
  }
}

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env: ${name}`);
  return v;
}

export const env = {
  get DATABASE_URL() { return required('DATABASE_URL'); },
  get JWT_SECRET() { return required('JWT_SECRET'); },
  get JWT_REFRESH_SECRET() { return required('JWT_REFRESH_SECRET'); },
  APP_URL: process.env.APP_URL ?? 'http://localhost:3000',
  AI_BASE_URL: process.env.AI_BASE_URL,
  AI_API_KEY: process.env.AI_API_KEY,
  AI_MODEL: process.env.AI_MODEL,
  AI_DAILY_CAP: Number(process.env.AI_DAILY_CAP ?? 2),
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
  VAPID_SUBJECT: process.env.VAPID_SUBJECT,
  EXPO_ACCESS_TOKEN: process.env.EXPO_ACCESS_TOKEN,
  CRON_SECRET: process.env.CRON_SECRET,
  PORT: Number(process.env.PORT ?? 3001),
  isProd: process.env.NODE_ENV === 'production',
};
