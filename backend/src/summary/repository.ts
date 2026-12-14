import type { Db } from '../db/transaction.js';
import { ACTIVE_STATUSES, BOOKING_STATUSES, type BookingStatus } from '../domain/bookingStatus.js';
import { BOOKING_PRIORITIES } from '../bookings/schemas.js';

/** Days start at local midnight in Hyderabad, not UTC midnight. */
export const SUMMARY_TIMEZONE = 'Asia/Kolkata';

type Priority = (typeof BOOKING_PRIORITIES)[number];

export type DailySummary = {
  date: string; // YYYY-MM-DD, local to SUMMARY_TIMEZONE
  timezone: string;
  from: string; // local midnight, as an ISO instant
  to: string; // end of the day, or now if the day is not over yet
  totals: { bookings: number; active: number; completed: number; cancelled: number };
  byStatus: Record<BookingStatus, number>;
  pickup: {
    trips: number; // bookings that reached 'at_pickup'
    avgSeconds: number | null; // requested (created) → at_pickup
    byPriority: { priority: Priority; trips: number; avgSeconds: number | null }[];
  };
  critical: { assigned: number; withAls: number };
  perHour: number[]; // bookings created per local hour, only for hours that have started
};

/** Today's date in Hyderabad, as YYYY-MM-DD ('en-CA' formats dates that way). */
export function todayLocal(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SUMMARY_TIMEZONE }).format(now);
}

// Every query below is filtered to bookings CREATED on the given local day.
// $1 = date, $2 = timezone. "AT TIME ZONE" turns the local midnight into an instant.
const DAY_FILTER = `b.created_at >= ($1::date::timestamp AT TIME ZONE $2)
               AND b.created_at <  (($1::date + 1)::timestamp AT TIME ZONE $2)`;

export async function dailySummary(db: Db, date: string, now = new Date()): Promise<DailySummary> {
  const params = [date, SUMMARY_TIMEZONE];

  const [window, statuses, hours, pickups, critical] = await Promise.all([
    db.query<{ from: Date; end: Date }>(
      `SELECT ($1::date::timestamp AT TIME ZONE $2) AS "from",
              (($1::date + 1)::timestamp AT TIME ZONE $2) AS "end"`,
      params,
    ),
    db.query<{ status: BookingStatus; count: number }>(
      `SELECT b.status, count(*)::int AS count FROM bookings b WHERE ${DAY_FILTER} GROUP BY b.status`,
      params,
    ),
    db.query<{ hour: number; count: number }>(
      `SELECT extract(hour FROM b.created_at AT TIME ZONE $2)::int AS hour, count(*)::int AS count
       FROM bookings b WHERE ${DAY_FILTER} GROUP BY 1`,
      params,
    ),
    // Time to pickup = booking created (requested) → its 'at_pickup' history row. A booking reaches
    // 'at_pickup' at most once (the state machine never goes back), so the join can't duplicate.
    db.query<{ priority: Priority; trips: number; totalSeconds: number }>(
      `SELECT b.priority, count(*)::int AS trips,
              sum(extract(epoch FROM h.changed_at - b.created_at))::float AS "totalSeconds"
       FROM bookings b
       JOIN booking_status_history h ON h.booking_id = b.id AND h.to_status = 'at_pickup'
       WHERE ${DAY_FILTER}
       GROUP BY b.priority`,
      params,
    ),
    // A booking keeps its ambulance_id after completion, so this counts finished trips too.
    db.query<{ assigned: number; withAls: number }>(
      `SELECT count(*)::int AS assigned, count(*) FILTER (WHERE a.type = 'ALS')::int AS "withAls"
       FROM bookings b JOIN ambulances a ON a.id = b.ambulance_id
       WHERE b.priority = 'critical' AND ${DAY_FILTER}`,
      params,
    ),
  ]);

  const { from, end } = window.rows[0]!;
  const to = now < end ? now : end;

  const byStatus = Object.fromEntries(BOOKING_STATUSES.map((s) => [s, 0])) as Record<BookingStatus, number>;
  for (const row of statuses.rows) byStatus[row.status] = row.count;
  const bookings = Object.values(byStatus).reduce((sum, n) => sum + n, 0);

  // Hours that have started: all 24 for a past day, none for a future one.
  const hoursStarted = Math.max(0, Math.min(24, Math.ceil((to.getTime() - from.getTime()) / 3_600_000)));
  const perHour = Array.from({ length: hoursStarted }, () => 0);
  for (const row of hours.rows) if (row.hour < hoursStarted) perHour[row.hour] = row.count;

  const avg = (total: number, trips: number) => (trips === 0 ? null : Math.round(total / trips));
  const byPriority = BOOKING_PRIORITIES.map((priority) => {
    const row = pickups.rows.find((r) => r.priority === priority);
    return { priority, trips: row?.trips ?? 0, avgSeconds: row ? avg(row.totalSeconds, row.trips) : null };
  });
  const trips = pickups.rows.reduce((sum, r) => sum + r.trips, 0);
  const totalSeconds = pickups.rows.reduce((sum, r) => sum + r.totalSeconds, 0);

  return {
    date,
    timezone: SUMMARY_TIMEZONE,
    from: from.toISOString(),
    to: to.toISOString(),
    totals: {
      bookings,
      active: byStatus.requested + ACTIVE_STATUSES.reduce((sum, s) => sum + byStatus[s], 0),
      completed: byStatus.completed,
      cancelled: byStatus.cancelled,
    },
    byStatus,
    pickup: { trips, avgSeconds: avg(totalSeconds, trips), byPriority },
    critical: critical.rows[0]!,
    perHour,
  };
}
