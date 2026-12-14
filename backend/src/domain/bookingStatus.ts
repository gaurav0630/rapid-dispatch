// Booking status state machine. Pure functions only: no database, no I/O,
// so every rule can be unit tested by itself and reused by any route.

// Must match the booking_status enum in migrations/001_enums.sql (checked in schema.test.ts).
export const BOOKING_STATUSES = [
  'requested',
  'assigned',
  'en_route',
  'at_pickup',
  'to_hospital',
  'completed',
  'cancelled',
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

// Statuses in which an ambulance is committed to the booking. An ambulance with a booking
// in one of these is busy. Must match the partial unique index bookings_one_active_per_ambulance
// (migrations/008, checked in schema.test.ts). SQL takes this list as a parameter.
export const ACTIVE_STATUSES = ['assigned', 'en_route', 'at_pickup', 'to_hospital'] as const satisfies readonly BookingStatus[];

// The happy path, one step at a time. `null` = terminal state.
const NEXT_STATUS: Record<BookingStatus, BookingStatus | null> = {
  requested: 'assigned',
  assigned: 'en_route',
  en_route: 'at_pickup',
  at_pickup: 'to_hospital',
  to_hospital: 'completed',
  completed: null,
  cancelled: null,
};

// Cancel is allowed at any status before to_hospital (e.g. the patient refuses transport at
// pickup). Once the patient is on the way to hospital the trip must be closed as 'completed'.
const CANCELLABLE: ReadonlySet<BookingStatus> = new Set(['requested', 'assigned', 'en_route', 'at_pickup']);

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
