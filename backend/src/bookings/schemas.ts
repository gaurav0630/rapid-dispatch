import { z } from 'zod';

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
  requestedType: z.enum(['BLS', 'ALS']).default('BLS'),
  notes: z.string().trim().max(1000, 'notes must be at most 1000 characters').optional(),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const bookingIdParamsSchema = z.object({
  id: z.uuid('id must be a valid UUID'),
});
