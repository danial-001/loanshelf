import { z } from 'zod';

const optionalSecret = z.preprocess((v) => (v === '' ? undefined : v), z.string().optional());
export const serverEnvSchema = z
  .object({
    DATABASE_URL: z.url().refine((v) => /^postgres(ql)?:/.test(v)),
    DIRECT_URL: z.url().refine((v) => /^postgres(ql)?:/.test(v)),
    TEST_DATABASE_URL: z.url().optional(),
    // Signs the sign-in JWT (HS256). At least 32 random characters; rotating it signs everyone out.
    JWT_SECRET: z.string().min(32),
    BLOB_READ_WRITE_TOKEN: optionalSecret,
    // Optional. Enables POST /api/admin/reset (restore equipment-only data) for whoever holds it.
    RESET_SECRET: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(32).optional()),
    LAB_TIMEZONE: z.string().refine((v) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: v });
        return true;
      } catch {
        return false;
      }
    }, 'Use an IANA time zone'),
    APP_URL: z.url(),
    APP_VERSION: z.string().default('development'),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  })
  .superRefine((v, ctx) => {
    const url = new URL(v.APP_URL);
    if (
      v.NODE_ENV === 'production' &&
      !['localhost', '127.0.0.1'].includes(url.hostname) &&
      !v.BLOB_READ_WRITE_TOKEN
    )
      ctx.addIssue({
        code: 'custom',
        path: ['BLOB_READ_WRITE_TOKEN'],
        message: 'Hosted production requires Blob storage',
      });
    if (
      v.NODE_ENV === 'production' &&
      url.protocol !== 'https:' &&
      !['localhost', '127.0.0.1'].includes(url.hostname)
    )
      ctx.addIssue({
        code: 'custom',
        path: ['APP_URL'],
        message: 'Production requires HTTPS outside loopback',
      });
  });

// There are deliberately no public environment secrets. Pass only display values to clients.
export const publicEnvSchema = z.object({});
export const publicEnv = publicEnvSchema.parse({});
export const env = serverEnvSchema.parse(process.env);
