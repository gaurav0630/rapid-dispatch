import type { Db } from '../db/transaction.js';

export type Ambulance = {
  id: string;
  callSign: string;
  registrationNumber: string;
  type: 'BLS' | 'ALS';
  isOnDuty: boolean;
  currentLat: number | null;
  currentLng: number | null;
  locationUpdatedAt: Date | null;
  activeBookingId: string | null;
  isAvailable: boolean;
};

/**
 * All ambulances with their current job, if any. "Busy" is not stored on the ambulance:
 * it is derived from bookings, so it can never disagree with them. The LEFT JOIN can't
 * duplicate rows because the partial unique index allows at most one active booking
 * per ambulance.
 */
export async function listAmbulances(db: Db): Promise<Ambulance[]> {
  const { rows } = await db.query<Ambulance>(
    `SELECT a.id, a.call_sign AS "callSign", a.registration_number AS "registrationNumber",
            a.type, a.is_on_duty AS "isOnDuty",
            a.current_lat AS "currentLat", a.current_lng AS "currentLng",
            a.location_updated_at AS "locationUpdatedAt",
            b.id AS "activeBookingId",
            (a.is_on_duty AND b.id IS NULL) AS "isAvailable"
     FROM ambulances a
     LEFT JOIN bookings b
       ON b.ambulance_id = a.id AND b.status IN ('assigned', 'en_route', 'arrived')
     ORDER BY a.call_sign`,
  );
  return rows;
}
