import type { Queue } from '../queue/queue.js';
import { maskPhone, smsFor } from './sms.js';

/**
 * Consumes dispatch events and "sends" the SMS. There's no SMS provider in this
 * take-home, so sending means logging. A real one (e.g. Twilio, SNS) would go here.
 * Returns a function that stops the consumer.
 */
export function startSmsConsumer(queue: Queue, log: (line: string) => void = console.log): () => Promise<void> {
  return queue.subscribe(async (event) => {
    const sms = smsFor(event);
    log(`[sms] to ${maskPhone(sms.to)}: ${sms.text}`);
  });
}
