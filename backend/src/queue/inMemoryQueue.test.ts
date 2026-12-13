import { describe, expect, it, vi } from 'vitest';
import { InMemoryQueue } from './inMemoryQueue.js';
import type { DispatchEvent } from './queue.js';

const event: DispatchEvent = {
  type: 'booking.completed',
  bookingId: 'b-1',
  callerPhone: '+919000000000',
  patientName: 'Test',
  ambulanceCallSign: 'HYD-BLS-01',
  occurredAt: '2026-12-13T10:00:00.000Z',
};

describe('InMemoryQueue', () => {
  it('delivers each event to every subscriber', async () => {
    const queue = new InMemoryQueue();
    const a = vi.fn(async () => {});
    const b = vi.fn(async () => {});
    queue.subscribe(a);
    queue.subscribe(b);

    await queue.publish(event);

    await vi.waitFor(() => {
      expect(a).toHaveBeenCalledWith(event);
      expect(b).toHaveBeenCalledWith(event);
    });
  });

  it('delivers after publish returns: the publisher never waits for the consumer', async () => {
    const queue = new InMemoryQueue();
    const handler = vi.fn(async () => {});
    queue.subscribe(handler);

    await queue.publish(event);
    expect(handler).not.toHaveBeenCalled(); // not yet: delivery is on a later tick
    await vi.waitFor(() => expect(handler).toHaveBeenCalledOnce());
  });

  it('a failing handler does not make publish fail', async () => {
    const queue = new InMemoryQueue();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    queue.subscribe(async () => {
      throw new Error('SMS provider down');
    });

    await expect(queue.publish(event)).resolves.toBeUndefined();
    await vi.waitFor(() => expect(errors).toHaveBeenCalled());
    errors.mockRestore();
  });

  it('stops delivering after unsubscribe', async () => {
    const queue = new InMemoryQueue();
    const handler = vi.fn(async () => {});
    const stop = queue.subscribe(handler);
    await stop();

    await queue.publish(event);
    await new Promise((resolve) => setImmediate(resolve));
    expect(handler).not.toHaveBeenCalled();
  });

  it('publishing with no subscribers is fine (event is dropped)', async () => {
    await expect(new InMemoryQueue().publish(event)).resolves.toBeUndefined();
  });
});
