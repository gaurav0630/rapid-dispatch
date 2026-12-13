import express, { type Express } from 'express';
import cors from 'cors';
import type { Pool } from 'pg';
import swaggerUi from 'swagger-ui-express';
import { ambulancesRouter } from './ambulances/routes.js';
import { bookingsRouter } from './bookings/routes.js';
import { openApiSpec } from './docs/openapi.js';
import { summaryRouter } from './summary/routes.js';
import type { Queue } from './queue/queue.js';
import { errorHandler, notFoundHandler } from './errors.js';

export type AppDeps = { pool: Pool; queue: Queue };

// createApp() is separate from index.ts so tests can build the app without opening a port.
// The pool and queue are passed in (not imported) so tests can give their own.
export function createApp({ pool, queue }: AppDeps): Express {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/bookings', bookingsRouter(pool, queue));
  app.use('/ambulances', ambulancesRouter(pool));
  app.use('/summary', summaryRouter(pool));

  // API docs: interactive Swagger UI at /docs, raw OpenAPI spec at /openapi.json.
  app.get('/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Order matters: these run only if no route above handled the request.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
