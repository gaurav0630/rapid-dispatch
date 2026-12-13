import { Router } from 'express';
import type { Pool } from 'pg';
import type { Queue } from '../queue/queue.js';
import { HttpError } from '../errors.js';
import { assignBooking } from './assign.js';
import { updateBookingStatus } from './updateStatus.js';
import { createBooking, findBookingWithHistory, listBookings } from './repository.js';
import {
  assignBookingSchema,
  bookingIdParamsSchema,
  createBookingSchema,
  listBookingsQuerySchema,
  updateStatusSchema,
} from './schemas.js';

// parse() throws a ZodError on bad input; the central error handler turns it into a 400.
export function bookingsRouter(pool: Pool, queue: Queue): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const query = listBookingsQuerySchema.parse(req.query);
    res.json(await listBookings(pool, query));
  });

  router.post('/', async (req, res) => {
    const input = createBookingSchema.parse(req.body);
    const booking = await createBooking(pool, input);
    res.status(201).location(`/bookings/${booking.id}`).json(booking);
  });

  router.get('/:id', async (req, res) => {
    const { id } = bookingIdParamsSchema.parse(req.params);
    const booking = await findBookingWithHistory(pool, id);
    if (!booking) throw new HttpError(404, 'booking_not_found', `No booking with id ${id}`);
    res.json(booking);
  });

  router.post('/:id/assign', async (req, res) => {
    const { id } = bookingIdParamsSchema.parse(req.params);
    // Express leaves req.body undefined when no body is sent; treat that as {}.
    const { ambulanceId } = assignBookingSchema.parse(req.body ?? {});
    res.json(await assignBooking(pool, queue, id, ambulanceId));
  });

  router.patch('/:id/status', async (req, res) => {
    const { id } = bookingIdParamsSchema.parse(req.params);
    const input = updateStatusSchema.parse(req.body);
    res.json(await updateBookingStatus(pool, queue, id, input));
  });

  return router;
}
