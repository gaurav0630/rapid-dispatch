// Integration test against LocalStack (`docker compose up -d localstack`).
// Skipped, not failed, when LocalStack isn't running, so `npm test` works with only Postgres up.
import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { config } from '../config.js';
import type { DispatchEvent } from './queue.js';
import { SqsQueue } from './sqsQueue.js';

const localstackUp = await fetch(`${config.sqs.endpoint}/_localstack/health`)
  .then((res) => res.ok)
  .catch(() => false);

const event = (bookingId: string): DispatchEvent => ({
  type: 'booking.assigned',
  bookingId,
  callerPhone: '+919000000000',
  patientName: 'SQS Test',
  pickupAddress: 'Ameerpet',
  ambulanceCallSign: 'HYD-BLS-03',
  occurredAt: new Date().toISOString(),
});

describe.skipIf(!localstackUp)('SqsQueue (LocalStack)', () => {
  // A fresh queue per run, so leftovers from earlier runs can't leak in.
  const newQueue = () => new SqsQueue({ ...config.sqs, queueName: `test-${randomUUID()}` });

  it('a published event reaches a subscriber', async () => {
    const queue = newQueue();
    await queue.publish(event('b-1'));

    const received: DispatchEvent[] = [];
    const stop = queue.subscribe(async (e) => {
      received.push(e);
    });
    await vi.waitFor(() => expect(received).toEqual([{ ...event('b-1'), occurredAt: expect.any(String) }]), {
      timeout: 10_000,
    });
    await stop();
  });

  it('a message is deleted after success, so a second consumer does not get it again', async () => {
    const queue = newQueue();
    await queue.publish(event('b-2'));

    const first = vi.fn(async () => {});
    const stopFirst = queue.subscribe(first);
    await vi.waitFor(() => expect(first).toHaveBeenCalledOnce(), { timeout: 10_000 });
    await stopFirst();

    const second = vi.fn(async () => {});
    const stopSecond = queue.subscribe(second);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await stopSecond();
    expect(second).not.toHaveBeenCalled();
  });

  it('stop() returns promptly even while a long poll is waiting', async () => {
    const queue = newQueue();
    const stop = queue.subscribe(async () => {});
    await new Promise((resolve) => setTimeout(resolve, 300)); // let it start a 20 s long poll
    const started = Date.now();
    await stop();
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
