import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';
import { env } from '@/lib/env';
const globalDb = globalThis as unknown as { loanshelfDb?: PrismaClient };
export const db =
  globalDb.loanshelfDb ??
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: env.DATABASE_URL, max: 15 }),
    transactionOptions: { maxWait: 15_000, timeout: 20_000 },
  });
if (env.NODE_ENV !== 'production') globalDb.loanshelfDb = db;
