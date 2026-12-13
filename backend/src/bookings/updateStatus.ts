import type { Pool } from 'pg';
import { withTransaction } from '../db/transaction.js';
import { type BookingStatus, cancel, transition } from '../domain/bookingStatus.js';
import { HttpError } from '../errors.js';
import type { Queue } from '../queue/queue.js';
import { publishAfterCommit } from './events.js';
import { type BookingWithHistory, findBookingWithHistory } from './repository.js';
import type { UpdateStatusInput } from './schemas.js';

/**
 * Moves a booking along its lifecycle (en_route, arrived, completed, cancelled) in ONE transaction:
 * lock the booking, check the move with the state machine, update it, write the history row.
 *
 * Freeing the ambulance: nothing on the ambulance row says "busy". An ambulance is busy
 * exactly while it has a booking in an active status (assigned, en_route, arrived), which is
 * also what the partial unique index counts. So the same UPDATE that sets 'completed' or
 * 'cancelled' frees the ambulance, and it becomes free the moment this transaction commits,
 * never half-way. The booking keeps its ambulance_id as a record of who served it.
 */
export async function updateBookingStatus(
  pool: Pool,
  queue: Queue,
  bookingId: string,
  input: UpdateStatusInput,
): Promise<BookingWithHistory> {
  const { booking, callSign } = await updateInTransaction(pool, bookingId, input);

  // Only 'completed' sends an SMS. Assigned is published by assignBooking.
  if (booking.status === 'completed' && callSign) {
    await publishAfterCommit(queue, {
      type: 'booking.completed',
      bookingId: booking.id,
      callerPhone: booking.callerPhone,
      patientName: booking.patientName,
      ambulanceCallSign: callSign,
      occurredAt: new Date().toISOString(),
    });
  }
  return booking;
}

async function updateInTransaction(
  pool: Pool,
  bookingId: string,
  input: UpdateStatusInput,
): Promise<{ booking: BookingWithHistory; callSign: string | null }> {
  return withTransaction(pool, async (client) => {
    // FOR UPDATE: two status changes to the same booking take turns, and the second one
    // is checked against the status the first one just wrote.
    // FOR UPDATE OF b: lock only the booking row; the join just reads the call sign for the SMS.
    const { rows } = await client.query<{ status: BookingStatus; ambulanceId: string | null; callSign: string | null }>(
      `SELECT b.status, b.ambulance_id AS "ambulanceId", a.call_sign AS "callSign"
       FROM bookings b LEFT JOIN ambulances a ON a.id = b.ambulance_id
       WHERE b.id = $1
       FOR UPDATE OF b`,
      [bookingId],
    );
    const booking = rows[0];
    if (!booking) throw new HttpError(404, 'booking_not_found', `No booking with id ${bookingId}`);

    const move =
      input.status === 'cancelled'
        ? cancel(booking.status, input.note ?? '') // also enforces the reason rule
        : transition(booking.status, input.status);
    if (!move.ok) throw new HttpError(409, 'invalid_transition', move.error);

    await client.query(`UPDATE bookings SET status = $2 WHERE id = $1`, [bookingId, move.status]);
    await client.query(
      `INSERT INTO booking_status_history (booking_id, from_status, to_status, ambulance_id, note)
       VALUES ($1, $2, $3, $4, $5)`,
      [bookingId, booking.status, move.status, booking.ambulanceId, input.note ?? null],
    );

    return { booking: (await findBookingWithHistory(client, bookingId))!, callSign: booking.callSign };
  });
}
