import { config } from '../config.js';
import { InMemoryQueue } from './inMemoryQueue.js';
import type { Queue } from './queue.js';
import { SqsQueue } from './sqsQueue.js';

export function createQueue(): Queue {
  return config.queueDriver === 'sqs' ? new SqsQueue(config.sqs) : new InMemoryQueue();
}
