import type { Pool, PoolClient } from 'pg';
import { listAmbulances } from '../ambulances/repository.js';
import { withTransaction } from '../db/transaction.js';
import { ACTIVE_STATUSES, type BookingStatus, transition } from '../domain/bookingStatus.js';
import { haversineKm, pickAmbulance } from '../domain/dispatch.js';
import { estimateEta } from '../domain/eta.js';
import { HttpError } from '../errors.js';
import type { Queue } from '../queue/queue.js';
import { publishAfterCommit } from './events.js';
import { type BookingWithHistory, findBookingWithHistory } from './repository.js';
import type { BookingPriority } from './schemas.js';

// Assigning an ambulance to a booking, safely under concurrency.
//
// Everything runs in ONE transaction, and locks are always taken in the same order:
//   1. the booking row      (two assigns of the same booking queue up here)
//   2. the ambulance row(s) (two bookings wanting the same ambulance queue up here)
// The same order everywhere means two transactions can't each hold what the other wants,
// so they can't deadlock.
//
// The key detail: availability is checked AFTER the ambulance lock is held. A second
// transaction waits at the lock; when the first commits and releases it, the second's next
// query sees the committed assignment and gets a 409. Checking before locking would let
// both see "free".
//
// The partial unique index bookings_one_active_per_ambulance is the last line of defence:
// if this code were ever wrong, the database would still refuse a second active booking.

type LockedBooking = {
  status: BookingStatus;
  pickupLat: number;
  pickupLng: number;
  priority: BookingPriority;
  requestedType: 'BLS' | 'ALS';
};

// distanceKm is null only when a manually chosen ambulance has no known location.
type Choice = { ambulanceId: string; callSign: string; distanceKm: number | null; reason: string };

export async function assignBooking(
  pool: Pool,
  queue: Queue,
  bookingId: string,
  ambulanceId?: string,
): Promise<BookingWithHistory> {
  const { booking, callSign } = await assignInTransaction(pool, bookingId, ambulanceId);

  await publishAfterCommit(queue, {
    type: 'booking.assigned',
    bookingId: booking.id,
    callerPhone: booking.callerPhone,
    patientName: booking.patientName,
    pickupAddress: booking.pickupAddress,
    ambulanceCallSign: callSign,
    etaMinutes: booking.etaMinutes,
    occurredAt: new Date().toISOString(),
  });
  return booking;
}

async function assignInTransaction(
  pool: Pool,
  bookingId: string,
  ambulanceId?: string,
): Promise<{ booking: BookingWithHistory; callSign: string }> {
  try {
    return await withTransaction(pool, async (client) => {
      // 1. Lock the booking, then check it can move to 'assigned'.
      const { rows } = await client.query<LockedBooking>(
        `SELECT status, pickup_lat AS "pickupLat", pickup_lng AS "pickupLng",
                priority, requested_type AS "requestedType"
         FROM bookings WHERE id = $1
         FOR UPDATE`,
        [bookingId],
      );
      const booking = rows[0];
      if (!booking) throw new HttpError(404, 'booking_not_found', `No booking with id ${bookingId}`);

      const move = transition(booking.status, 'assigned');
      if (!move.ok) throw new HttpError(409, 'invalid_transition', move.error);

      // 2. Lock the ambulance(s), then choose.
      const choice = ambulanceId
        ? await lockRequestedAmbulance(client, ambulanceId, booking)
        : await lockAndPickNearest(client, booking);

      // 3. Estimate the ETA from the distance (none if the ambulance's location is unknown).
      const eta = choice.distanceKm === null ? null : estimateEta(choice.distanceKm);
      const note =
        `${choice.reason}` +
        (eta ? ` (${choice.distanceKm!.toFixed(1)} km, ETA ${eta.minutes} min)` : ' (location unknown, no ETA)');

      // 4. Write the assignment, its ETA and the history row. now() is the transaction's
      // start time, so eta_at and the history row's changed_at agree exactly.
      await client.query(
        `UPDATE bookings
         SET status = 'assigned', ambulance_id = $2,
             pickup_distance_km = $3, eta_minutes = $4,
             eta_at = CASE WHEN $4::int IS NULL THEN NULL ELSE now() + make_interval(mins => $4::int) END
         WHERE id = $1`,
        [bookingId, choice.ambulanceId, choice.distanceKm, eta?.minutes ?? null],
      );
      await client.query(
        `INSERT INTO booking_status_history (booking_id, from_status, to_status, ambulance_id, note)
         VALUES ($1, $2, 'assigned', $3, $4)`,
        [bookingId, booking.status, choice.ambulanceId, note],
      );

      return { booking: (await findBookingWithHistory(client, bookingId))!, callSign: choice.callSign };
    });
  } catch (err) {
    if (isOneActiveBookingViolation(err)) {
      throw new HttpError(409, 'ambulance_conflict', 'That ambulance was just assigned to another booking');
    }
    throw err;
  }
}

/** Dispatcher chose a specific ambulance: lock it, then check it is on duty and free. */
async function lockRequestedAmbulance(client: PoolClient, ambulanceId: string, booking: LockedBooking): Promise<Choice> {
  const { rows } = await client.query<{
    callSign: string;
    isOnDuty: boolean;
    currentLat: number | null;
    currentLng: number | null;
  }>(
    `SELECT call_sign AS "callSign", is_on_duty AS "isOnDuty",
            current_lat AS "currentLat", current_lng AS "currentLng"
     FROM ambulances WHERE id = $1 FOR UPDATE`,
    [ambulanceId],
  );
  const ambulance = rows[0];
  if (!ambulance) throw new HttpError(404, 'ambulance_not_found', `No ambulance with id ${ambulanceId}`);
  if (!ambulance.isOnDuty) {
    throw new HttpError(409, 'ambulance_unavailable', `${ambulance.callSign} is off duty`);
  }

  // Runs after the lock, so it sees any assignment another transaction just committed.
  const active = await client.query(
    `SELECT 1 FROM bookings WHERE ambulance_id = $1 AND status = ANY($2::booking_status[])`,
    [ambulanceId, ACTIVE_STATUSES],
  );
  if (active.rowCount) {
    throw new HttpError(409, 'ambulance_unavailable', `${ambulance.callSign} is already on another booking`);
  }
  const distanceKm =
    ambulance.currentLat === null || ambulance.currentLng === null
      ? null
      : haversineKm({ lat: ambulance.currentLat, lng: ambulance.currentLng }, { lat: booking.pickupLat, lng: booking.pickupLng });
  return { ambulanceId, callSign: ambulance.callSign, distanceKm, reason: `Manually assigned ${ambulance.callSign}` };
}

/**
 * No ambulance given: lock every on-duty ambulance (in id order, so lockers queue rather
 * than deadlock), then pick with the pure pickAmbulance rules. With a fleet of about a dozen,
 * making concurrent auto-assigns take turns costs milliseconds and keeps the logic simple.
 */
async function lockAndPickNearest(client: PoolClient, booking: LockedBooking): Promise<Choice> {
  await client.query(`SELECT id FROM ambulances WHERE is_on_duty ORDER BY id FOR UPDATE`);
  const candidates = await listAmbulances(client); // after the locks: sees committed assignments

  const pick = pickAmbulance(
    {
      pickup: { lat: booking.pickupLat, lng: booking.pickupLng },
      priority: booking.priority,
      requestedType: booking.requestedType,
    },
    candidates,
  );
  if (!pick) throw new HttpError(409, 'no_ambulance_available', 'No free ambulance with a known location');

  const why = pick.reason === 'als_preferred' ? 'nearest free ALS' : 'nearest free unit';
  return {
    ambulanceId: pick.ambulance.id,
    callSign: pick.ambulance.callSign,
    distanceKm: pick.distanceKm,
    reason: `Auto-assigned ${pick.ambulance.callSign}, ${why}`,
  };
}

function isOneActiveBookingViolation(err: unknown): boolean {
  const pgErr = err as { code?: string; constraint?: string };
  return pgErr.code === '23505' && pgErr.constraint === 'bookings_one_active_per_ambulance';
}
