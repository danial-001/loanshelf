import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';
import { env } from '@/lib/env';

// In development the client is cached across hot reloads so connections are reused.
// The cache is keyed on the generated PrismaClient class: after `prisma generate` the
// module reloads with a new class, and a stale client built from the old schema is
// replaced instead of reused.
const globalDb = globalThis as unknown as {
  loanshelfDb?: PrismaClient;
  loanshelfDbClass?: typeof PrismaClient;
};
const cached = globalDb.loanshelfDbClass === PrismaClient ? globalDb.loanshelfDb : undefined;
if (!cached && globalDb.loanshelfDb) void globalDb.loanshelfDb.$disconnect().catch(() => {});
export const db =
  cached ??
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: env.DATABASE_URL, max: 15 }),
    transactionOptions: { maxWait: 15_000, timeout: 20_000 },
  });
if (env.NODE_ENV !== 'production') {
  globalDb.loanshelfDb = db;
  globalDb.loanshelfDbClass = PrismaClient;
}
