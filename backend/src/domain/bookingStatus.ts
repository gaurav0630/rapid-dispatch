// Booking status state machine. Pure functions only: no database, no I/O,
// so every rule can be unit tested by itself and reused by any route.

// Must match the booking_status enum in migrations/001_enums.sql (checked in schema.test.ts).
export const BOOKING_STATUSES = [
  'pending',
  'assigned',
  'en_route',
  'arrived',
  'completed',
  'cancelled',
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

// The happy path, one step at a time. `null` = terminal state.
const NEXT_STATUS: Record<BookingStatus, BookingStatus | null> = {
  pending: 'assigned',
  assigned: 'en_route',
  en_route: 'arrived',
  arrived: 'completed',
  completed: null,
  cancelled: null,
};

// Cancel is allowed until the ambulance reaches the patient. After arrival the crew is
// already treating someone, so the trip must be closed as 'completed' instead.
const CANCELLABLE: ReadonlySet<BookingStatus> = new Set(['pending', 'assigned', 'en_route']);

export type TransitionResult =
  | { ok: true; status: BookingStatus }
  | { ok: false; error: string };

/** The single forward step from `current`, or null if the booking is closed. */
export function nextStatus(current: BookingStatus): BookingStatus | null {
  return NEXT_STATUS[current];
}

export function canCancel(current: BookingStatus): boolean {
  return CANCELLABLE.has(current);
}

export function isTerminal(status: BookingStatus): boolean {
  return status === 'completed' || status === 'cancelled';
}

/**
 * Checks a requested move from `from` to `to`. The only legal moves are the next
 * forward step, or 'cancelled' while canCancel(from). No skipping, no going back,
 * nothing out of a terminal state.
 */
export function transition(from: BookingStatus, to: BookingStatus): TransitionResult {
  if (isTerminal(from)) {
    return { ok: false, error: `Booking is already ${from}` };
  }
  if (to === 'cancelled') {
    return canCancel(from)
      ? { ok: true, status: 'cancelled' }
      : { ok: false, error: `Cannot cancel a booking that is ${from}` };
  }
  if (nextStatus(from) === to) {
    return { ok: true, status: to };
  }
  return { ok: false, error: `Cannot move booking from ${from} to ${to}` };
}

/** Cancelling also needs a reason, which goes into booking_status_history.note. */
export function cancel(from: BookingStatus, reason: string): TransitionResult {
  if (reason.trim() === '') {
    return { ok: false, error: 'A cancellation reason is required' };
  }
  return transition(from, 'cancelled');
}
