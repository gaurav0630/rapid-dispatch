import { describe, expect, it, vi } from 'vitest';
import { InMemoryQueue } from '../queue/inMemoryQueue.js';
import type { DispatchEvent } from '../queue/queue.js';
import { maskPhone, smsFor } from './sms.js';
import { startSmsConsumer } from './smsConsumer.js';

const assigned: DispatchEvent = {
  type: 'booking.assigned',
  bookingId: '1a2b3c4d-0000-4000-8000-000000000000',
  callerPhone: '+919876543210',
  patientName: 'Ravi Kumar',
  pickupAddress: 'Road No. 12, Banjara Hills',
  ambulanceCallSign: 'HYD-ALS-01',
  occurredAt: '2026-12-13T10:00:00.000Z',
};
const completed: DispatchEvent = {
  type: 'booking.completed',
  bookingId: assigned.bookingId,
  callerPhone: assigned.callerPhone,
  patientName: assigned.patientName,
  ambulanceCallSign: 'HYD-ALS-01',
  occurredAt: '2026-12-13T10:40:00.000Z',
};

describe('smsFor', () => {
  it('assigned: tells the caller which ambulance is coming, and where', () => {
    expect(smsFor(assigned)).toEqual({
      to: '+919876543210',
      text: 'RapidDispatch: Ambulance HYD-ALS-01 is on its way to Road No. 12, Banjara Hills for Ravi Kumar. Ref 1a2b3c4d.',
    });
  });

  it('assigned with an ETA: tells the caller roughly when to expect it', () => {
    expect(smsFor({ ...assigned, etaMinutes: 7 }).text).toBe(
      'RapidDispatch: Ambulance HYD-ALS-01 is on its way to Road No. 12, Banjara Hills for Ravi Kumar. Expected in about 7 min. Ref 1a2b3c4d.',
    );
  });

  it('assigned with no ETA (null, or an older message without the field): no time promised', () => {
    expect(smsFor({ ...assigned, etaMinutes: null }).text).toBe(smsFor(assigned).text);
    expect(smsFor(assigned).text).not.toContain('Expected');
  });

  it('completed: confirms the trip is closed', () => {
    expect(smsFor(completed).text).toBe(
      'RapidDispatch: Trip for Ravi Kumar is complete (ambulance HYD-ALS-01). Ref 1a2b3c4d. Get well soon.',
    );
  });
});

describe('maskPhone', () => {
  it.each([
    ['+919876543210', '+91******3210'],
    ['9876543210', '987***3210'],
    ['12345', '****'], // too short to show any part safely
  ])('%s -> %s', (input, expected) => {
    expect(maskPhone(input)).toBe(expected);
  });
});

describe('startSmsConsumer', () => {
  it('logs the SMS with a masked number for each event', async () => {
    const queue = new InMemoryQueue();
    const log = vi.fn();
    const stop = startSmsConsumer(queue, log);

    await queue.publish(assigned);
    await vi.waitFor(() => expect(log).toHaveBeenCalledOnce());
    expect(log).toHaveBeenCalledWith(
      '[sms] to +91******3210: RapidDispatch: Ambulance HYD-ALS-01 is on its way to Road No. 12, Banjara Hills for Ravi Kumar. Ref 1a2b3c4d.',
    );
    await stop();
  });
});
