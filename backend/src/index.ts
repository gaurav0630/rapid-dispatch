import { createApp } from './app.js';
import { config } from './config.js';
import { createPool } from './db/pool.js';

const app = createApp({ pool: createPool() });

app.listen(config.port, () => {
  console.log(`RapidDispatch API listening on http://localhost:${config.port}`);
});
