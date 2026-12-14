import { z } from 'zod';
import { BOOKING_STATUSES } from '../domain/bookingStatus.js';

// Must match the booking_priority enum in migrations/005 and 007 (checked in schema.test.ts).
export const BOOKING_PRIORITIES = ['critical', 'urgent', 'normal'] as const;
export type BookingPriority = (typeof BOOKING_PRIORITIES)[number];

// Rough box around Greater Hyderabad. The service covers one city, so a pickup
// outside it is almost certainly a typo (e.g. lat and lng swapped).
const HYDERABAD = { minLat: 17.2, maxLat: 17.65, minLng: 78.2, maxLng: 78.75 };

const requiredText = (field: string, max: number) =>
  z.string().trim().min(1, `${field} is required`).max(max, `${field} must be at most ${max} characters`);

// strictObject: unknown keys are an error, so a client can't send `status` or
// `ambulanceId` and create a booking that skips the dispatcher.
export const createBookingSchema = z.strictObject({
  patientName: requiredText('patientName', 200),
  callerPhone: z
    .string()
    .trim()
    .regex(/^\+?\d{10,15}$/, 'callerPhone must be 10-15 digits, optionally starting with +'),
  pickupAddress: requiredText('pickupAddress', 500),
  pickupLat: z
    .number()
    .min(HYDERABAD.minLat, 'pickupLat must be inside Hyderabad')
    .max(HYDERABAD.maxLat, 'pickupLat must be inside Hyderabad'),
  pickupLng: z
    .number()
    .min(HYDERABAD.minLng, 'pickupLng must be inside Hyderabad')
    .max(HYDERABAD.maxLng, 'pickupLng must be inside Hyderabad'),
  destinationHospital: requiredText('destinationHospital', 200),
  requestedType: z.enum(['BLS', 'ALS']).default('BLS'),
  priority: z.enum(BOOKING_PRIORITIES).default('normal'),
  notes: z.string().trim().max(1000, 'notes must be at most 1000 characters').optional(),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;

// Accepts `?status=requested,assigned` or `?status=requested&status=assigned`, giving ['requested', 'assigned'].
const listOf = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .union([z.string(), z.array(z.string())])
    .transform((raw) => (Array.isArray(raw) ? raw : [raw]).flatMap((v) => v.split(',')).map((v) => v.trim()))
    .pipe(z.array(z.enum(values)).min(1));

// Query strings are always text, so numbers use z.coerce. strictObject turns a typo
// like ?stauts= into a 400 instead of silently returning everything.
export const listBookingsQuerySchema = z.strictObject({
  status: listOf(BOOKING_STATUSES).optional(),
  priority: listOf(BOOKING_PRIORITIES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;

// Body is optional: no ambulanceId means "pick the best free ambulance for me".
export const assignBookingSchema = z.strictObject({
  ambulanceId: z.uuid('ambulanceId must be a valid UUID').optional(),
});

// 'requested' and 'assigned' can't be set here: assigning needs an ambulance chosen
// under a lock, which is what POST /bookings/:id/assign does.
export const updateStatusSchema = z
  .strictObject({
    status: z.enum(['en_route', 'at_pickup', 'to_hospital', 'completed', 'cancelled'], {
      error:
        'status must be en_route, at_pickup, to_hospital, completed or cancelled (use POST /bookings/:id/assign to assign)',
    }),
    note: z.string().trim().max(500, 'note must be at most 500 characters').optional(),
  })
  .refine((body) => body.status !== 'cancelled' || (body.note ?? '') !== '', {
    path: ['note'],
    message: 'note (the cancellation reason) is required when cancelling',
  });

export type UpdateStatusInput = z.infer<typeof updateStatusSchema>;

export const bookingIdParamsSchema = z.object({
  id: z.uuid('id must be a valid UUID'),
});
