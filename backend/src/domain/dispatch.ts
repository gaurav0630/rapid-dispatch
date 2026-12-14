// Choosing which ambulance to send. Pure functions only: no database, no I/O.
// The route that assigns an ambulance will load candidates, call pickAmbulance,
// and then write the assignment.

export type LatLng = { lat: number; lng: number };

// Only the fields this decision needs, so the API's Ambulance type (and test data) fits.
export type Candidate = {
  id: string;
  type: 'BLS' | 'ALS';
  status: 'available' | 'busy'; // available = on duty and no active booking
  currentLat: number | null;
  currentLng: number | null;
};

export type DispatchRequest = {
  pickup: LatLng;
  priority: 'critical' | 'urgent' | 'normal';
  requestedType: 'BLS' | 'ALS';
};

export type DispatchPick<C extends Candidate> = {
  ambulance: C;
  distanceKm: number;
  // 'als_preferred': an ALS was wanted and one was free. 'nearest': nearest free unit of any type.
  reason: 'als_preferred' | 'nearest';
};

const EARTH_RADIUS_KM = 6371.0088; // mean Earth radius

/**
 * Great-circle ("as the crow flies") distance in km, using the haversine formula.
 * Straight-line distance, not road distance: good enough to rank a dozen ambulances in
 * one city. Real ETAs would need a routing service.
 */
export function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  // min(1, ...) guards against floating-point error pushing h a hair above 1 (NaN from asin).
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Picks the ambulance to send, or null if none can go.
 *
 * Rules:
 * 1. Only available ambulances with a known location are considered.
 * 2. If ALS is wanted (critical priority, or the caller asked for ALS) and an ALS is
 *    free, send the nearest ALS, even if a BLS is closer.
 * 3. Otherwise send the nearest free ambulance of any type. A critical patient gets a
 *    BLS rather than waiting for an ALS to free up.
 * 4. Equal distances are broken by id, so the same input always gives the same answer.
 */
export function pickAmbulance<C extends Candidate>(request: DispatchRequest, candidates: readonly C[]): DispatchPick<C> | null {
  const ranked = candidates
    .filter((c) => c.status === 'available' && c.currentLat !== null && c.currentLng !== null)
    .map((c) => ({
      ambulance: c,
      distanceKm: haversineKm(request.pickup, { lat: c.currentLat!, lng: c.currentLng! }),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm || a.ambulance.id.localeCompare(b.ambulance.id));

  const wantsAls = request.priority === 'critical' || request.requestedType === 'ALS';
  if (wantsAls) {
    const nearestAls = ranked.find((r) => r.ambulance.type === 'ALS');
    if (nearestAls) return { ...nearestAls, reason: 'als_preferred' };
  }

  const nearest = ranked[0];
  return nearest ? { ...nearest, reason: 'nearest' } : null;
}
