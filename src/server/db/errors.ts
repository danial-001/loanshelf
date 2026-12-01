import { DomainError } from '@/domain/errors';

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : undefined;
}
// Verified against Prisma 7.10.1 + adapter-pg with actual ORM and raw-query violations.
// P2039/P2010 -> meta.driverAdapterError.cause.originalCode; P2002 also retains
// the adapter cause and constraint.index. Do not infer conflicts from all P2002 errors.
export function databaseErrorInfo(error: unknown) {
  const root = record(error),
    meta = record(root?.meta);
  const adapter = record(meta?.driverAdapterError),
    cause = record(adapter?.cause);
  const source = cause ?? root;
  const code =
    typeof source?.originalCode === 'string'
      ? source.originalCode
      : typeof source?.code === 'string' &&
          /^[0-9A-Z]{5}$/.test(source.code) &&
          !source.code.startsWith('P')
        ? source.code
        : undefined;
  const constraint = record(source?.constraint);
  const index =
    typeof constraint?.index === 'string'
      ? constraint.index
      : typeof source?.constraint === 'string'
        ? source.constraint
        : undefined;
  const message =
    typeof source?.originalMessage === 'string'
      ? source.originalMessage
      : typeof source?.message === 'string'
        ? source.message
        : '';
  return { code, index, message };
}
export function mapDatabaseError(error: unknown): Error {
  if (error instanceof DomainError) return error;
  const { code, index, message } = databaseErrorInfo(error);
  if (code === '23P01') return new DomainError('RESERVATION_CONFLICT');
  if (
    code === '23505' &&
    (index === 'loan_one_open_per_item' || message.includes('"loan_one_open_per_item"'))
  )
    return new DomainError('OPEN_LOAN');
  if (code === '23514' || code === '22000') return new DomainError('INVALID_INPUT');
  if (record(error)?.code === 'P2025') return new DomainError('NOT_FOUND');
  return error instanceof Error ? error : new Error('Unexpected database failure');
}
