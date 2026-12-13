import type { Client } from 'pg';

type SeedAmbulance = {
  callSign: string;
  registrationNumber: string;
  type: 'BLS' | 'ALS';
  area: string; // only for readability and log output; not stored
  lat: number;
  lng: number;
  isOnDuty: boolean;
};

// 12 ambulances spread across Hyderabad: 5 ALS, 7 BLS. Coordinates are approximate area
// centres. One is off duty so the dispatcher UI has a non-dispatchable unit to show.
export const SEED_AMBULANCES: SeedAmbulance[] = [
  { callSign: 'HYD-ALS-01', registrationNumber: 'TS09UA0101', type: 'ALS', area: 'Banjara Hills', lat: 17.4156, lng: 78.4347, isOnDuty: true },
  { callSign: 'HYD-ALS-02', registrationNumber: 'TS09UA0102', type: 'ALS', area: 'HITEC City',    lat: 17.4435, lng: 78.3772, isOnDuty: true },
  { callSign: 'HYD-ALS-03', registrationNumber: 'TS10UA0103', type: 'ALS', area: 'Secunderabad',  lat: 17.4399, lng: 78.4983, isOnDuty: true },
  { callSign: 'HYD-ALS-04', registrationNumber: 'TS11UA0104', type: 'ALS', area: 'Charminar',     lat: 17.3616, lng: 78.4747, isOnDuty: true },
  { callSign: 'HYD-ALS-05', registrationNumber: 'TS08UA0105', type: 'ALS', area: 'Kukatpally',    lat: 17.4948, lng: 78.3996, isOnDuty: true },
  { callSign: 'HYD-BLS-01', registrationNumber: 'TS09UB0201', type: 'BLS', area: 'Jubilee Hills', lat: 17.4325, lng: 78.4071, isOnDuty: true },
  { callSign: 'HYD-BLS-02', registrationNumber: 'TS09UB0202', type: 'BLS', area: 'Gachibowli',    lat: 17.4401, lng: 78.3489, isOnDuty: true },
  { callSign: 'HYD-BLS-03', registrationNumber: 'TS09UB0203', type: 'BLS', area: 'Ameerpet',      lat: 17.4375, lng: 78.4482, isOnDuty: true },
  { callSign: 'HYD-BLS-04', registrationNumber: 'TS13UB0204', type: 'BLS', area: 'Mehdipatnam',   lat: 17.3959, lng: 78.4331, isOnDuty: true },
  { callSign: 'HYD-BLS-05', registrationNumber: 'TS11UB0205', type: 'BLS', area: 'Dilsukhnagar',  lat: 17.3688, lng: 78.5247, isOnDuty: true },
  { callSign: 'HYD-BLS-06', registrationNumber: 'TS08UB0206', type: 'BLS', area: 'LB Nagar',      lat: 17.3457, lng: 78.5522, isOnDuty: true },
  { callSign: 'HYD-BLS-07', registrationNumber: 'TS08UB0207', type: 'BLS', area: 'Uppal',         lat: 17.4058, lng: 78.5591, isOnDuty: false },
];

/**
 * Inserts the seed ambulances. Safe to run any number of times: rows are matched on
 * call_sign (UNIQUE), and existing ones are left untouched, so a re-run never duplicates
 * rows or overwrites live data such as current location. Returns how many rows were inserted.
 * Doesn't manage transactions itself, so the caller (CLI or test) decides.
 */
export async function seedAmbulances(client: Client): Promise<number> {
  let inserted = 0;
  for (const a of SEED_AMBULANCES) {
    const result = await client.query(
      `INSERT INTO ambulances
         (call_sign, registration_number, type, is_on_duty, current_lat, current_lng, location_updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (call_sign) DO NOTHING`,
      [a.callSign, a.registrationNumber, a.type, a.isOnDuty, a.lat, a.lng],
    );
    inserted += result.rowCount ?? 0;
  }
  return inserted;
}
