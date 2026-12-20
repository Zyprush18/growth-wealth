import { resolve } from 'node:path';
import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';

// Load root .env (npm workspace runs commands from apps/api).
config({ path: resolve(process.cwd(), '../../.env'), quiet: true });
config({ quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Prisma 7 removed directUrl; use the direct connection for CLI migrations when available.
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? '',
  },
});
