import { z } from 'zod';

const optionalSecret = z.preprocess((v) => (v === '' ? undefined : v), z.string().optional());
export const serverEnvSchema = z
  .object({
    DATABASE_URL: z.url().refine((v) => /^postgres(ql)?:/.test(v)),
    DIRECT_URL: z.url().refine((v) => /^postgres(ql)?:/.test(v)),
    TEST_DATABASE_URL: z.url().optional(),
    SESSION_SECRET: optionalSecret,
    BLOB_READ_WRITE_TOKEN: optionalSecret,
    CRON_SECRET: z.string().min(32),
    DEMO_MODE: z.enum(['true', 'false']).transform((v) => v === 'true'),
    LAB_TIMEZONE: z.string().refine((v) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: v });
        return true;
      } catch {
        return false;
      }
    }, 'Use an IANA time zone'),
    APP_URL: z.url(),
    DEMO_PASSWORD: z.string().min(10),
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
