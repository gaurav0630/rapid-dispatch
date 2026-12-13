import type { DispatchEvent, Queue } from '../queue/queue.js';

/**
 * Publishes AFTER the database transaction has committed, so consumers never hear about
 * a change that was rolled back. If publishing fails, the booking change has still happened,
 * so we log and carry on rather than return an error for work that succeeded. The cost:
 * that SMS is lost. The fix is a transactional outbox (see README, "Notifications queue").
 */
export async function publishAfterCommit(queue: Queue, event: DispatchEvent): Promise<void> {
  try {
    await queue.publish(event);
  } catch (err) {
    console.error(`[queue] failed to publish ${event.type} for booking ${event.bookingId}:`, err);
  }
}
