import { describe, expect, it } from 'vitest';
import { AVG_SPEED_KMH, ROAD_FACTOR, TURNOUT_MINUTES, estimateEta } from './eta.js';
import { haversineKm } from './dispatch.js';

describe('estimateEta', () => {
  it('is just the turnout time when the ambulance is already at the pickup', () => {
    expect(estimateEta(0)).toEqual({ minutes: TURNOUT_MINUTES, roadKm: 0 });
  });

  it('adds road distance at the average speed on top of turnout', () => {
    // 5 km straight → 7 km road → 7 / 25 h = 16.8 min, + 1 = 17.8 → 18
    expect(estimateEta(5)).toEqual({ minutes: 18, roadKm: 7 });
  });

  it('rounds up, never down', () => {
    // Exactly 1 minute of driving: straight-line km that gives a 25/60 km road trip.
    const oneMinuteKm = AVG_SPEED_KMH / 60 / ROAD_FACTOR;
    expect(estimateEta(oneMinuteKm).minutes).toBe(TURNOUT_MINUTES + 1);
    expect(estimateEta(oneMinuteKm + 0.001).minutes).toBe(TURNOUT_MINUTES + 2);
  });

  it('grows with distance', () => {
    const near = estimateEta(1).minutes;
    const far = estimateEta(10).minutes;
    expect(far).toBeGreaterThan(near);
  });

  it('gives a sensible figure across Hyderabad (Gachibowli to Charminar)', () => {
    const km = haversineKm({ lat: 17.4401, lng: 78.3489 }, { lat: 17.3616, lng: 78.4747 }); // ≈ 15.7 km
    const eta = estimateEta(km);
    expect(eta.roadKm).toBeCloseTo(km * ROAD_FACTOR, 1);
    expect(eta.minutes).toBeGreaterThanOrEqual(50);
    expect(eta.minutes).toBeLessThanOrEqual(56);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('rejects a bad distance (%s)', (km) => {
    expect(() => estimateEta(km)).toThrow(RangeError);
  });
});
