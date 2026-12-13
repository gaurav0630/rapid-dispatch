import { createApp } from './app.js';
import { config } from './config.js';
import { createPool } from './db/pool.js';
import { startSmsConsumer } from './notifications/smsConsumer.js';
import { createQueue } from './queue/createQueue.js';

const queue = createQueue();
const app = createApp({ pool: createPool(), queue });

// An in-memory queue can only be read from inside this process, so the consumer runs here.
// With SQS it runs separately: `npm run consumer`.
if (config.queueDriver === 'memory') startSmsConsumer(queue);

// Express 5 passes startup errors (e.g. port already in use) to this callback.
app.listen(config.port, (err?: Error) => {
  if (err) {
    console.error(`Could not start the API on port ${config.port}: ${err.message}`);
    process.exit(1);
  }
  console.log(`RapidDispatch API listening on http://localhost:${config.port} (queue: ${config.queueDriver})`);
});
