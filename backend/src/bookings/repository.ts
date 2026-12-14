import type { Pool } from 'pg';
import { type Db, withTransaction } from '../db/transaction.js';
import type { BookingStatus } from '../domain/bookingStatus.js';
import type { BookingPriority, CreateBookingInput, ListBookingsQuery } from './schemas.js';

// SQL lives here so routes stay about HTTP. Rows are mapped to camelCase API objects.

export type StatusChange = {
  fromStatus: BookingStatus | null;
  toStatus: BookingStatus;
  ambulanceId: string | null;
  note: string | null;
  changedAt: Date;
};

export type Booking = {
  id: string;
  patientName: string;
  callerPhone: string;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  destinationHospital: string;
  requestedType: 'BLS' | 'ALS';
  priority: BookingPriority;
  notes: string | null;
  status: BookingStatus;
  ambulanceId: string | null;
  // Set when an ambulance is assigned; null before that, or if its location was unknown.
  pickupDistanceKm: number | null;
  etaMinutes: number | null;
  etaAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type BookingWithHistory = Booking & { history: StatusChange[] };

const BOOKING_COLUMNS = `
  id, patient_name AS "patientName", caller_phone AS "callerPhone",
  pickup_address AS "pickupAddress", pickup_lat AS "pickupLat", pickup_lng AS "pickupLng",
  destination_hospital AS "destinationHospital", requested_type AS "requestedType", priority, notes, status, ambulance_id AS "ambulanceId",
  pickup_distance_km AS "pickupDistanceKm", eta_minutes AS "etaMinutes", eta_at AS "etaAt",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

/**
 * Inserts the booking and its first history row in ONE transaction:
 * there is never a booking without its "created as requested" entry.
 */
export async function createBooking(pool: Pool, input: CreateBookingInput): Promise<BookingWithHistory> {
  return withTransaction(pool, async (client) => {
    const { rows } = await client.query<Booking>(
      `INSERT INTO bookings
         (patient_name, caller_phone, pickup_address, pickup_lat, pickup_lng,
          destination_hospital, requested_type, priority, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING ${BOOKING_COLUMNS}`,
      [
        input.patientName,
        input.callerPhone,
        input.pickupAddress,
        input.pickupLat,
        input.pickupLng,
        input.destinationHospital,
        input.requestedType,
        input.priority,
        input.notes ?? null,
      ],
    );
    const booking = rows[0]!;
    await client.query(
      `INSERT INTO booking_status_history (booking_id, from_status, to_status)
       VALUES ($1, NULL, $2)`,
      [booking.id, booking.status],
    );
    const history = await loadHistory(client, booking.id);
    return { ...booking, history };
  });
}

export type BookingPage = { items: Booking[]; total: number; limit: number; offset: number };

// One fixed SQL text for every filter combination: user input only ever travels as
// parameters ($1, $2...), never inside the SQL string. A filter that wasn't given is
// sent as NULL, and `$1 IS NULL OR ...` makes that condition always true.
const LIST_FILTER = `
  WHERE ($1::booking_status[] IS NULL OR status = ANY($1::booking_status[]))
    AND ($2::booking_priority[] IS NULL OR priority = ANY($2::booking_priority[]))`;

/**
 * Most urgent first, then longest waiting first. id is the final tie-breaker so the
 * order is fully stable and LIMIT/OFFSET pages never repeat or skip a row.
 */
export async function listBookings(pool: Pool, query: ListBookingsQuery): Promise<BookingPage> {
  const filters = [query.status ?? null, query.priority ?? null];

  const [page, count] = await Promise.all([
    pool.query<Booking>(
      `SELECT ${BOOKING_COLUMNS} FROM bookings ${LIST_FILTER}
       ORDER BY priority, created_at, id
       LIMIT $3 OFFSET $4`,
      [...filters, query.limit, query.offset],
    ),
    pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM bookings ${LIST_FILTER}`, filters),
  ]);

  return { items: page.rows, total: count.rows[0]!.total, limit: query.limit, offset: query.offset };
}

/** Returns null when no booking has this id; the route turns that into a 404. */
// Takes a Db so it also works inside a transaction (e.g. to return the result of an assign).
export async function findBookingWithHistory(db: Db, id: string): Promise<BookingWithHistory | null> {
  const { rows } = await db.query<Booking>(`SELECT ${BOOKING_COLUMNS} FROM bookings WHERE id = $1`, [id]);
  const booking = rows[0];
  if (!booking) return null;
  return { ...booking, history: await loadHistory(db, id) };
}

async function loadHistory(db: Db, bookingId: string): Promise<StatusChange[]> {
  const { rows } = await db.query<StatusChange>(
    `SELECT from_status AS "fromStatus", to_status AS "toStatus", ambulance_id AS "ambulanceId",
            note, changed_at AS "changedAt"
     FROM booking_status_history
     WHERE booking_id = $1
     ORDER BY changed_at, id`, // id breaks ties: rows in one transaction share the same now()
    [bookingId],
  );
  return rows;
}
