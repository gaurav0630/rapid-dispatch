import type { Ambulance, AmbulanceType, Priority } from './api';

export type LatLng = { lat: number; lng: number };

/** Great-circle distance in km (haversine), the same formula the API uses to rank ambulances. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Known localities, used to name where an ambulance is ("Near" on the fleet table).
export const AREAS: readonly ({ name: string } & LatLng)[] = [
  { name: 'Ameerpet', lat: 17.4375, lng: 78.4482 },
  { name: 'Banjara Hills', lat: 17.4156, lng: 78.4347 },
  { name: 'Charminar', lat: 17.3616, lng: 78.4747 },
  { name: 'Dilsukhnagar', lat: 17.3688, lng: 78.5247 },
  { name: 'Gachibowli', lat: 17.4401, lng: 78.3489 },
  { name: 'HITEC City', lat: 17.4435, lng: 78.3772 },
  { name: 'Jubilee Hills', lat: 17.4325, lng: 78.4071 },
  { name: 'Kondapur', lat: 17.46, lng: 78.364 },
  { name: 'Kukatpally', lat: 17.4948, lng: 78.3996 },
  { name: 'LB Nagar', lat: 17.3457, lng: 78.5522 },
  { name: 'Mehdipatnam', lat: 17.3959, lng: 78.4331 },
  { name: 'Secunderabad', lat: 17.4399, lng: 78.4983 },
  { name: 'Tarnaka', lat: 17.428, lng: 78.539 },
  { name: 'Uppal', lat: 17.4018, lng: 78.5602 },
];

export function nearestArea(point: LatLng): string {
  let best = AREAS[0]!;
  for (const area of AREAS) if (haversineKm(point, area) < haversineKm(point, best)) best = area;
  return best.name;
}

// The part of Hyderabad the drawn maps show. Points outside are pinned to the edge.
const VIEW = { minLat: 17.3, maxLat: 17.53, minLng: 78.3, maxLng: 78.6 };
const clamp = (n: number) => Math.min(97, Math.max(3, n));

/** Position on a drawn map, in % from the left and top edges. */
export function toMapPercent(point: LatLng): { left: number; top: number } {
  return {
    left: clamp(((point.lng - VIEW.minLng) / (VIEW.maxLng - VIEW.minLng)) * 100),
    top: clamp(((VIEW.maxLat - point.lat) / (VIEW.maxLat - VIEW.minLat)) * 100),
  };
}

/** The reverse: a click at (x%, y%) on a drawn map, as coordinates rounded to 4 decimals. */
export function fromMapPercent(left: number, top: number): LatLng {
  const round = (n: number) => Math.round(n * 10_000) / 10_000;
  return {
    lat: round(VIEW.maxLat - (top / 100) * (VIEW.maxLat - VIEW.minLat)),
    lng: round(VIEW.minLng + (left / 100) * (VIEW.maxLng - VIEW.minLng)),
  };
}

export type NearbyUnit = { ambulance: Ambulance; km: number };

/**
 * Free ambulances nearest to a pickup, and the one the server would most likely send.
 * A preview only, mirroring the API's rule (backend domain/dispatch.ts): critical or ALS
 * requested → the nearest free ALS, otherwise the nearest free unit. The API still decides
 * at assignment, under a lock, and may pick another unit if this one was taken meanwhile.
 */
export function previewDispatch(
  pickup: LatLng,
  priority: Priority,
  requestedType: AmbulanceType,
  ambulances: readonly Ambulance[],
): { nearby: NearbyUnit[]; pick: NearbyUnit | null } {
  const ranked = ambulances
    .filter((a) => a.status === 'available' && a.currentLat !== null && a.currentLng !== null)
    .map((a) => ({ ambulance: a, km: haversineKm(pickup, { lat: a.currentLat!, lng: a.currentLng! }) }))
    .sort((a, b) => a.km - b.km);
  const wantsAls = priority === 'critical' || requestedType === 'ALS';
  const pick = (wantsAls && ranked.find((r) => r.ambulance.type === 'ALS')) || ranked[0] || null;
  // Show the pick plus the next nearest units, up to two rows.
  const nearby = pick ? [pick, ...ranked.filter((r) => r !== pick)].slice(0, 2) : [];
  return { nearby, pick };
}

/**
 * Minutes for an ambulance `km` away (straight line), the same rule as the API's ETA
 * (backend domain/eta.ts): ×1.4 for roads, 25 km/h, +1 min to set off, rounded up.
 * Used only to preview; the ETA the patient is told is the one the API stores.
 */
export function previewEtaMinutes(km: number): number {
  return Math.ceil(((km * 1.4) / 25) * 60 + 1);
}
