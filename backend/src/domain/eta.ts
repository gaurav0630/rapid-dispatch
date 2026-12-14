// Estimated time for an ambulance to reach the pickup. Pure: no database, no clock.
//
// There is no routing service here, so the estimate is built from the straight-line
// (haversine) distance the dispatcher already computes, with three stated assumptions:
//
//   road distance = straight line × ROAD_FACTOR   (roads are never straight)
//   drive time    = road distance ÷ AVG_SPEED_KMH  (city average, with siren, in traffic)
//   ETA           = TURNOUT_MINUTES + drive time   (crew getting moving), rounded UP
//
// Rounded up because telling a caller "6 min" and arriving in 7 is worse than the reverse.
// The constants are deliberately simple to tune; a real system would replace this module
// with a routing API (Google, OSRM) that knows the live road network and traffic.

export const ROAD_FACTOR = 1.4;
export const AVG_SPEED_KMH = 25;
export const TURNOUT_MINUTES = 1;

export type Eta = {
  minutes: number; // whole minutes from now, at least TURNOUT_MINUTES
  roadKm: number; // estimated road distance, 1 decimal
};

export function estimateEta(straightLineKm: number): Eta {
  if (!Number.isFinite(straightLineKm) || straightLineKm < 0) {
    throw new RangeError(`distance must be a finite number ≥ 0, got ${straightLineKm}`);
  }
  const roadKm = straightLineKm * ROAD_FACTOR;
  const driveMinutes = (roadKm / AVG_SPEED_KMH) * 60;
  return {
    minutes: Math.ceil(TURNOUT_MINUTES + driveMinutes),
    roadKm: Math.round(roadKm * 10) / 10,
  };
}
