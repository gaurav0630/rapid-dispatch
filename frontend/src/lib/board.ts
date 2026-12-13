import type { ActiveStatus, Booking, BookingStatus } from './api';

export const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: 'Pending',
  assigned: 'Assigned',
  en_route: 'En route',
  arrived: 'Arrived',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

// The forward step the card's button offers. The server's state machine has the final say:
// if this ever disagrees, the API answers 409 and the card shows that error.
export const NEXT_STATUS: Partial<Record<BookingStatus, BookingStatus>> = {
  assigned: 'en_route',
  en_route: 'arrived',
  arrived: 'completed',
};

const PRIORITY_RANK = { critical: 0, high: 1, normal: 2 } as const;

/**
 * Splits bookings into one list per status. Each list is sorted critical first, then
 * oldest first. The API already returns that order; sorting again keeps the board right
 * even if the API order changes.
 */
export function groupByStatus(bookings: Booking[], statuses: readonly ActiveStatus[]) {
  const sorted = [...bookings].sort(
    (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );
  return statuses.map((status) => ({ status, bookings: sorted.filter((b) => b.status === status) }));
}

/** Minutes since `iso`, measured against `now` (passed in, so render never reads the clock). */
export function minutesSince(iso: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
}
