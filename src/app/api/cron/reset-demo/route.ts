import { timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';
import { seedDemo } from '@/server/services/demo';
import { SYSTEM_ACTOR } from '@/server/auth/policy';
import { apiError } from '@/server/api';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
async function reset(request: Request) {
  if (!env.DEMO_MODE)
    return Response.json({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, { status: 404 });
  const actual = Buffer.from(request.headers.get('authorization') ?? ''),
    expected = Buffer.from(`Bearer ${env.CRON_SECRET}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return Response.json(
      { error: { code: 'UNAUTHENTICATED', message: 'Invalid cron credential.' } },
      { status: 401 },
    );
  try {
    return Response.json(await seedDemo(SYSTEM_ACTOR, { reset: true }), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return apiError(error, request.headers.get('x-request-id'));
  }
}
// Vercel Cron uses GET; POST remains available for an explicitly authenticated manual reset.
export const GET = reset;
export const POST = reset;
