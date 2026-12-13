import express, { type Express } from 'express';
import cors from 'cors';
import type { Pool } from 'pg';
import swaggerUi from 'swagger-ui-express';
import { ambulancesRouter } from './ambulances/routes.js';
import { bookingsRouter } from './bookings/routes.js';
import { openApiSpec } from './docs/openapi.js';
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
  app.use('/ambulances', ambulancesRouter(pool));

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
