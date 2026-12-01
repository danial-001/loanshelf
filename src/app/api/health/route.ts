import { health } from '@/server/services/health';
import { env } from '@/lib/env';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    return Response.json(await health(null), { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'Database health check failed',
        requestId: request.headers.get('x-request-id'),
      }),
    );
    return Response.json(
      {
        error: { code: 'DATABASE_UNAVAILABLE', message: 'The database is not reachable.' },
        version: env.APP_VERSION,
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
