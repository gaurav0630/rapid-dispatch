import { Router } from 'express';
import type { Pool } from 'pg';
import { listAmbulances } from './repository.js';

export function ambulancesRouter(pool: Pool): Router {
  const router = Router();

  // A fleet is a dozen or so vehicles, so no pagination: the board shows them all.
  router.get('/', async (_req, res) => {
    res.json({ items: await listAmbulances(pool) });
  });

  return router;
}
