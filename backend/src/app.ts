import express, { type Express } from 'express';
import cors from 'cors';
import type { Pool } from 'pg';
import { bookingsRouter } from './bookings/routes.js';
import { errorHandler, notFoundHandler } from './errors.js';

export type AppDeps = { pool: Pool };

// createApp() is separate from index.ts so tests can build the app without opening a port.
// The pool is passed in (not imported) so tests can give it their own.
export function createApp({ pool }: AppDeps): Express {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/bookings', bookingsRouter(pool));

  // Order matters: these run only if no route above handled the request.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
