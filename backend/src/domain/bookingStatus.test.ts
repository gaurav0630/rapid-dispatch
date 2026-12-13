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
  'pending->assigned',
  'pending->cancelled',
  'assigned->en_route',
  'assigned->cancelled',
  'en_route->arrived',
  'en_route->cancelled',
  'arrived->completed',
]);

// Every (from, to) pair: 6 x 6 = 36 cases, so no move is left untested.
const ALL_PAIRS = BOOKING_STATUSES.flatMap((from) =>
  BOOKING_STATUSES.map((to) => [from, to] as [BookingStatus, BookingStatus]),
);
const validPairs = ALL_PAIRS.filter(([f, t]) => VALID_MOVES.has(`${f}->${t}`));
const invalidPairs = ALL_PAIRS.filter(([f, t]) => !VALID_MOVES.has(`${f}->${t}`));

describe('transition', () => {
  it('covers all 36 pairs: 7 valid, 29 invalid', () => {
    expect(validPairs).toHaveLength(7);
    expect(invalidPairs).toHaveLength(29);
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
    expect(transition('completed', 'pending')).toEqual({ ok: false, error: 'Booking is already completed' });
  });

  it('explains why a late cancel fails', () => {
    expect(transition('arrived', 'cancelled')).toEqual({
      ok: false,
      error: 'Cannot cancel a booking that is arrived',
    });
  });

  it('explains why skipping a step fails', () => {
    expect(transition('pending', 'en_route')).toEqual({
      ok: false,
      error: 'Cannot move booking from pending to en_route',
    });
  });
});

describe('nextStatus', () => {
  it.each([
    ['pending', 'assigned'],
    ['assigned', 'en_route'],
    ['en_route', 'arrived'],
    ['arrived', 'completed'],
    ['completed', null],
    ['cancelled', null],
  ] as const)('%s -> %s', (from, expected) => {
    expect(nextStatus(from)).toBe(expected);
  });
});

describe('canCancel and isTerminal', () => {
  it.each([
    ['pending', true, false],
    ['assigned', true, false],
    ['en_route', true, false],
    ['arrived', false, false],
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
    expect(cancel('pending', reason)).toEqual({ ok: false, error: 'A cancellation reason is required' });
  });

  it('still applies the state rules when a reason is given', () => {
    expect(cancel('arrived', 'Too late')).toEqual({ ok: false, error: 'Cannot cancel a booking that is arrived' });
    expect(cancel('cancelled', 'Again')).toEqual({ ok: false, error: 'Booking is already cancelled' });
  });
});
