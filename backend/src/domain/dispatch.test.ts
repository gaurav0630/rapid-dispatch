import { describe, expect, it } from 'vitest';
import { type Candidate, type DispatchRequest, haversineKm, pickAmbulance } from './dispatch.js';

// Real Hyderabad points, so distances in the tests are easy to picture.
const CHARMINAR = { lat: 17.3616, lng: 78.4747 };
const HITEC_CITY = { lat: 17.4435, lng: 78.3772 };
const PICKUP = { lat: 17.4375, lng: 78.4482 }; // Ameerpet

describe('haversineKm', () => {
  it('is 0 for the same point', () => {
    expect(haversineKm(CHARMINAR, CHARMINAR)).toBe(0);
  });

  it('matches a known distance: Charminar to HITEC City is about 13.78 km', () => {
    expect(haversineKm(CHARMINAR, HITEC_CITY)).toBeCloseTo(13.78, 2);
  });

  it('is symmetric', () => {
    expect(haversineKm(CHARMINAR, HITEC_CITY)).toBe(haversineKm(HITEC_CITY, CHARMINAR));
  });

  it('handles the antimeridian (179.9 to -179.9 is short, not round the world)', () => {
    expect(haversineKm({ lat: 0, lng: 179.9 }, { lat: 0, lng: -179.9 })).toBeCloseTo(22.24, 1);
  });

  it('handles opposite sides of the Earth without NaN', () => {
    const d = haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 180 });
    expect(d).toBeCloseTo(20015.11, 1); // half the Earth's circumference
  });
});

// Builds a candidate `km` kilometres due north of PICKUP (1 degree latitude is about 111.2 km).
let nextId = 0;
function unit(type: 'BLS' | 'ALS', km: number, overrides: Partial<Candidate> = {}): Candidate {
  return {
    id: `amb-${String(nextId++).padStart(2, '0')}`,
    type,
    isAvailable: true,
    currentLat: PICKUP.lat + km / 111.2,
    currentLng: PICKUP.lng,
    ...overrides,
  };
}

const normal: DispatchRequest = { pickup: PICKUP, priority: 'normal', requestedType: 'BLS' };
const critical: DispatchRequest = { ...normal, priority: 'critical' };

describe('pickAmbulance', () => {
  it('returns null when there are no ambulances', () => {
    expect(pickAmbulance(normal, [])).toBeNull();
  });

  it('returns null when none is available', () => {
    expect(pickAmbulance(normal, [unit('ALS', 1, { isAvailable: false }), unit('BLS', 2, { isAvailable: false })])).toBeNull();
  });

  it('skips ambulances with no known location', () => {
    const noFix = unit('BLS', 0, { currentLat: null, currentLng: null });
    const far = unit('BLS', 9);
    expect(pickAmbulance(normal, [noFix, far])?.ambulance).toBe(far);
  });

  it('returns null when the only free ambulance has no location', () => {
    expect(pickAmbulance(normal, [unit('BLS', 0, { currentLat: null, currentLng: null })])).toBeNull();
  });

  it('picks the nearest free ambulance and reports its distance', () => {
    const near = unit('BLS', 2);
    const result = pickAmbulance(normal, [unit('BLS', 5), near, unit('ALS', 8)]);
    expect(result).toMatchObject({ ambulance: near, reason: 'nearest' });
    expect(result!.distanceKm).toBeCloseTo(2, 1);
  });

  it('ignores a nearer ambulance that is busy', () => {
    const busy = unit('BLS', 1, { isAvailable: false });
    const free = unit('BLS', 6);
    expect(pickAmbulance(normal, [busy, free])?.ambulance).toBe(free);
  });

  it('does not prefer ALS for a normal BLS booking: nearest wins', () => {
    const nearBls = unit('BLS', 1);
    expect(pickAmbulance(normal, [unit('ALS', 3), nearBls])).toMatchObject({ ambulance: nearBls, reason: 'nearest' });
  });

  it('does not prefer ALS for a high (non-critical) booking', () => {
    const nearBls = unit('BLS', 1);
    expect(pickAmbulance({ ...normal, priority: 'high' }, [unit('ALS', 3), nearBls])?.ambulance).toBe(nearBls);
  });

  it('critical: sends a free ALS even when a BLS is closer', () => {
    const als = unit('ALS', 7);
    expect(pickAmbulance(critical, [unit('BLS', 1), als])).toMatchObject({ ambulance: als, reason: 'als_preferred' });
  });

  it('critical: picks the nearest of several free ALS units', () => {
    const nearAls = unit('ALS', 4);
    expect(pickAmbulance(critical, [unit('ALS', 9), unit('BLS', 1), nearAls])?.ambulance).toBe(nearAls);
  });

  it('critical: falls back to the nearest BLS when every ALS is busy', () => {
    const nearBls = unit('BLS', 3);
    const result = pickAmbulance(critical, [unit('ALS', 1, { isAvailable: false }), unit('BLS', 5), nearBls]);
    expect(result).toMatchObject({ ambulance: nearBls, reason: 'nearest' });
  });

  it('critical: falls back to BLS when the only ALS has no location', () => {
    const bls = unit('BLS', 3);
    expect(pickAmbulance(critical, [unit('ALS', 1, { currentLat: null, currentLng: null }), bls])?.ambulance).toBe(bls);
  });

  it('caller asked for ALS (non-critical): prefers ALS too', () => {
    const als = unit('ALS', 6);
    expect(pickAmbulance({ ...normal, requestedType: 'ALS' }, [unit('BLS', 1), als])).toMatchObject({
      ambulance: als,
      reason: 'als_preferred',
    });
  });

  it('breaks distance ties by id, whatever the input order', () => {
    const a = unit('BLS', 2, { id: 'amb-a' });
    const b = unit('BLS', 2, { id: 'amb-b' });
    expect(pickAmbulance(normal, [b, a])?.ambulance).toBe(a);
    expect(pickAmbulance(normal, [a, b])?.ambulance).toBe(a);
  });

  it('picks an ambulance parked exactly at the pickup (distance 0)', () => {
    const here = unit('BLS', 0);
    expect(pickAmbulance(normal, [unit('BLS', 1), here])).toMatchObject({ ambulance: here, distanceKm: 0 });
  });

  it('does not reorder or change the input list', () => {
    const list = [unit('BLS', 5), unit('ALS', 1), unit('BLS', 2)];
    const before = structuredClone(list);
    pickAmbulance(critical, list);
    expect(list).toEqual(before);
  });
});
