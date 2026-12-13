import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { dailySummary, todayLocal } from './repository.js';

// date is optional and defaults to today in Hyderabad. z.iso.date() also rejects 2026-02-30.
export const dailySummaryQuerySchema = z.object({
  date: z.iso.date({ error: 'date must be a real date in YYYY-MM-DD format' }).optional(),
});

export function summaryRouter(pool: Pool): Router {
  const router = Router();

  router.get('/daily', async (req, res) => {
    const { date } = dailySummaryQuerySchema.parse(req.query);
    res.json(await dailySummary(pool, date ?? todayLocal()));
  });

  return router;
}
