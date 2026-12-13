// Separate consumer process for `npm run consumer` (use with QUEUE_DRIVER=sqs).
// With the in-memory queue the consumer runs inside the API process instead; see index.ts.
import { config } from './config.js';
import { startSmsConsumer } from './notifications/smsConsumer.js';
import { createQueue } from './queue/createQueue.js';

if (config.queueDriver !== 'sqs') {
  console.error('The separate consumer needs QUEUE_DRIVER=sqs: an in-memory queue only exists inside the API process.');
  process.exit(1);
}

const stop = startSmsConsumer(createQueue());
console.log(`SMS consumer polling SQS queue "${config.sqs.queueName}". Ctrl+C to stop.`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await stop(); // finish the current message, then exit
    process.exit(0);
  });
}
