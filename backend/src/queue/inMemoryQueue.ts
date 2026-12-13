import type { DispatchEvent, EventHandler, Queue } from './queue.js';

/**
 * Queue inside the current process. Zero setup, ideal for development and tests.
 * Limits: the consumer must run in the same process; events are lost if the process
 * stops; a failing handler is not retried.
 */
export class InMemoryQueue implements Queue {
  private handlers: EventHandler[] = [];

  async publish(event: DispatchEvent): Promise<void> {
    for (const handler of this.handlers) {
      // setImmediate: deliver after the current request finishes, like a real queue would.
      // The publisher never waits for, or sees errors from, the consumer.
      setImmediate(() => {
        handler(event).catch((err) => console.error(`[queue] handler failed for ${event.type}:`, err));
      });
    }
  }

  subscribe(handler: EventHandler): () => Promise<void> {
    this.handlers.push(handler);
    return async () => {
      this.handlers = this.handlers.filter((h) => h !== handler);
    };
  }
}
