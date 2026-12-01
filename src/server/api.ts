import { z } from 'zod';
import { DomainError } from '@/domain/errors';
export function apiError(error: unknown, requestId: string | null) {
  if (error instanceof z.ZodError)
    return Response.json(
      { error: { code: 'INVALID_INPUT', message: error.issues[0]?.message ?? 'Invalid input.' } },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  if (error instanceof DomainError)
    return Response.json(
      { error: { code: error.code, message: error.message } },
      {
        status:
          error.code === 'NOT_FOUND'
            ? 404
            : error.code === 'UNAUTHENTICATED'
              ? 401
              : error.code === 'FORBIDDEN'
                ? 403
                : error.code === 'RESERVATION_CONFLICT' || error.code === 'OPEN_LOAN'
                  ? 409
                  : 422,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  console.error(JSON.stringify({ level: 'error', msg: 'API request failed', requestId }));
  return Response.json(
    {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'The shelf could not be reached. Please try again.',
      },
    },
    { status: 500, headers: { 'Cache-Control': 'no-store' } },
  );
}
