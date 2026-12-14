import { describe, expect, it } from 'vitest';
import {
  BOOKING_STATUSES,
  type BookingStatus,
  canCancel,
  cancel,
  isTerminal,
  nextStatus,
  transition,
} from './bookingStatus.js';

// The expected rules, written out independently of the implementation's tables,
// so a mistake in bookingStatus.ts can't silently make the test agree with it.
const VALID_MOVES = new Set([
  'requested->assigned',
  'requested->cancelled',
  'assigned->en_route',
  'assigned->cancelled',
  'en_route->at_pickup',
  'en_route->cancelled',
  'at_pickup->to_hospital',
  'at_pickup->cancelled',
  'to_hospital->completed',
]);

// Every (from, to) pair: 7 x 7 = 49 cases, so no move is left untested.
const ALL_PAIRS = BOOKING_STATUSES.flatMap((from) =>
  BOOKING_STATUSES.map((to) => [from, to] as [BookingStatus, BookingStatus]),
);
const validPairs = ALL_PAIRS.filter(([f, t]) => VALID_MOVES.has(`${f}->${t}`));
const invalidPairs = ALL_PAIRS.filter(([f, t]) => !VALID_MOVES.has(`${f}->${t}`));

describe('transition', () => {
  it('covers all 49 pairs: 9 valid, 40 invalid', () => {
    expect(validPairs).toHaveLength(9);
    expect(invalidPairs).toHaveLength(40);
  });

  it.each(validPairs)('allows %s -> %s', (from, to) => {
    expect(transition(from, to)).toEqual({ ok: true, status: to });
  });

  it.each(invalidPairs)('rejects %s -> %s', (from, to) => {
    const result = transition(from, to);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).not.toBe('');
  });

  it('explains why a move out of a terminal state fails', () => {
    expect(transition('completed', 'requested')).toEqual({ ok: false, error: 'Booking is already completed' });
  });

  it('explains why a late cancel fails', () => {
    expect(transition('to_hospital', 'cancelled')).toEqual({
      ok: false,
      error: 'Cannot cancel a booking that is to_hospital',
    });
  });

  it('allows cancelling at pickup (e.g. patient refuses transport)', () => {
    expect(transition('at_pickup', 'cancelled')).toEqual({ ok: true, status: 'cancelled' });
  });

  it('explains why skipping a step fails', () => {
    expect(transition('requested', 'en_route')).toEqual({
      ok: false,
      error: 'Cannot move booking from requested to en_route',
    });
  });
});

describe('nextStatus', () => {
  it.each([
    ['requested', 'assigned'],
    ['assigned', 'en_route'],
    ['en_route', 'at_pickup'],
    ['at_pickup', 'to_hospital'],
    ['to_hospital', 'completed'],
    ['completed', null],
    ['cancelled', null],
  ] as const)('%s -> %s', (from, expected) => {
    expect(nextStatus(from)).toBe(expected);
  });
});

describe('canCancel and isTerminal', () => {
  it.each([
    ['requested', true, false],
    ['assigned', true, false],
    ['en_route', true, false],
    ['at_pickup', true, false],
    ['to_hospital', false, false],
    ['completed', false, true],
    ['cancelled', false, true],
  ] as const)('%s: canCancel=%s, isTerminal=%s', (status, cancellable, terminal) => {
    expect(canCancel(status)).toBe(cancellable);
    expect(isTerminal(status)).toBe(terminal);
  });
});

describe('cancel', () => {
  it('cancels an active booking when a reason is given', () => {
    expect(cancel('en_route', 'Patient taken by family')).toEqual({ ok: true, status: 'cancelled' });
  });

  it.each(['', '   '])('requires a non-blank reason (%j)', (reason) => {
    expect(cancel('requested', reason)).toEqual({ ok: false, error: 'A cancellation reason is required' });
  });

  it('still applies the state rules when a reason is given', () => {
    expect(cancel('to_hospital', 'Too late')).toEqual({ ok: false, error: 'Cannot cancel a booking that is to_hospital' });
    expect(cancel('cancelled', 'Again')).toEqual({ ok: false, error: 'Booking is already cancelled' });
  });
});
