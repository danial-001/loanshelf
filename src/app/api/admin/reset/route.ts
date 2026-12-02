import { timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';
import { seedInventory } from '@/server/services/inventory';
import { SYSTEM_ACTOR } from '@/server/auth/policy';
import { apiError } from '@/server/api';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Restore the equipment-only starting state: removes every account, booking and history row
 * and reloads the catalogue. Disabled unless RESET_SECRET is set; requires it as a bearer token.
 * Used by the end-to-end tests and to wipe a deployment clean.
 */
export async function POST(request: Request) {
  if (!env.RESET_SECRET)
    return Response.json({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, { status: 404 });
  const actual = Buffer.from(request.headers.get('authorization') ?? ''),
    expected = Buffer.from(`Bearer ${env.RESET_SECRET}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return Response.json(
      { error: { code: 'UNAUTHENTICATED', message: 'Invalid reset credential.' } },
      { status: 401 },
    );
  try {
    return Response.json(await seedInventory(SYSTEM_ACTOR, { reset: true }), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return apiError(error, request.headers.get('x-request-id'));
  }
}
