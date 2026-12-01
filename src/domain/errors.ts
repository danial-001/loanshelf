export type ErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'RESERVATION_CONFLICT'
  | 'OPEN_LOAN'
  | 'ITEM_UNAVAILABLE'
  | 'RESERVATION_LIMIT'
  | 'INVALID_STATE'
  | 'INVALID_CREDENTIALS'
  | 'THROTTLED'
  | 'UPLOAD_FAILED';
const messages: Record<ErrorCode, string> = {
  INVALID_INPUT: 'Check the values and try again.',
  NOT_FOUND: 'That record could not be found.',
  UNAUTHENTICATED: 'Sign in to continue.',
  FORBIDDEN: 'You do not have permission for this action.',
  RESERVATION_CONFLICT: 'Someone just booked an overlapping slot.',
  OPEN_LOAN: 'This item is still checked out. Contact the borrower before the next pickup.',
  ITEM_UNAVAILABLE: 'This item is in maintenance or retired.',
  RESERVATION_LIMIT: 'You can hold up to three active or upcoming reservations.',
  INVALID_STATE: 'This action is no longer available. Refresh and try again.',
  INVALID_CREDENTIALS: 'Email or password is incorrect.',
  THROTTLED: 'Too many attempts. Try again in 15 minutes.',
  UPLOAD_FAILED: 'The photo could not be uploaded. Please try again.',
};
export class DomainError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message = messages[code],
    public readonly suggestedWindow?: { startsAt: Date; endsAt: Date },
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
