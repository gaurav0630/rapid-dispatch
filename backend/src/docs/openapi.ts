import { z } from 'zod';
import { BOOKING_STATUSES } from '../domain/bookingStatus.js';
import {
  BOOKING_PRIORITIES,
  assignBookingSchema,
  createBookingSchema,
  updateStatusSchema,
} from '../bookings/schemas.js';

// OpenAPI 3.0 description of the API, shown by Swagger UI at /docs.
// The request body schema is generated from the zod schema the route actually uses,
// so the docs can't drift from the validation. Responses are written by hand.

const bookingStatus = { type: 'string', enum: [...BOOKING_STATUSES] };
const bookingPriority = { type: 'string', enum: [...BOOKING_PRIORITIES] };
const nullableUuid = { type: 'string', format: 'uuid', nullable: true };
const dateTime = { type: 'string', format: 'date-time' };

const errorResponse = (description: string, example: object) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' }, example } },
});

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'RapidDispatch API',
    version: '0.1.0',
    description: 'Ambulance booking and dispatch for Hyderabad.',
  },
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Liveness check',
        responses: {
          200: {
            description: 'API is up',
            content: { 'application/json': { example: { status: 'ok' } } },
          },
        },
      },
    },
    '/bookings': {
      get: {
        tags: ['Bookings'],
        summary: 'List bookings',
        description:
          'Sorted most urgent first (critical, urgent, normal), then oldest first. ' +
          'Filters take a comma-separated list, e.g. `status=requested,assigned`.',
        parameters: [
          {
            name: 'status',
            in: 'query',
            schema: { type: 'string', example: 'requested,assigned' },
            description: `Any of: ${BOOKING_STATUSES.join(', ')}`,
          },
          {
            name: 'priority',
            in: 'query',
            schema: { type: 'string', example: 'critical' },
            description: `Any of: ${BOOKING_PRIORITIES.join(', ')}`,
          },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
          { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, default: 0 } },
        ],
        responses: {
          200: {
            description: 'One page of bookings (without history)',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/BookingPage' } } },
          },
          400: errorResponse('Unknown filter value, bad limit/offset, or unknown query key', {
            error: {
              code: 'validation_error',
              message: 'Request is invalid',
              details: [{ field: 'limit', message: 'Too big: expected number to be <=100' }],
            },
          }),
        },
      },
      post: {
        tags: ['Bookings'],
        summary: 'Create a booking',
        description: 'Creates a booking in status `requested` with its first history entry.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: z.toJSONSchema(createBookingSchema, { io: 'input', target: 'openapi-3.0' }),
              example: {
                patientName: 'Ravi Kumar',
                callerPhone: '+919876543210',
                pickupAddress: 'Road No. 12, Banjara Hills',
                pickupLat: 17.4156,
                pickupLng: 78.4347,
                destinationHospital: 'Osmania General Hospital',
                requestedType: 'ALS',
                priority: 'critical',
                notes: 'Chest pain, conscious',
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Booking created',
            headers: { Location: { schema: { type: 'string' }, description: 'URL of the new booking' } },
            content: { 'application/json': { schema: { $ref: '#/components/schemas/BookingWithHistory' } } },
          },
          400: errorResponse('Invalid body or malformed JSON', {
            error: {
              code: 'validation_error',
              message: 'Request is invalid',
              details: [{ field: 'pickupLat', message: 'pickupLat must be inside Hyderabad' }],
            },
          }),
        },
      },
    },
    '/bookings/{id}': {
      get: {
        tags: ['Bookings'],
        summary: 'Get a booking with its status history',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          200: {
            description: 'The booking',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/BookingWithHistory' } } },
          },
          400: errorResponse('id is not a UUID', {
            error: {
              code: 'validation_error',
              message: 'Request is invalid',
              details: [{ field: 'id', message: 'id must be a valid UUID' }],
            },
          }),
          404: errorResponse('No booking with this id', {
            error: { code: 'booking_not_found', message: 'No booking with id 00000000-0000-4000-8000-000000000000' },
          }),
        },
      },
    },
    '/bookings/{id}/assign': {
      post: {
        tags: ['Bookings'],
        summary: 'Assign an ambulance to a requested booking',
        description:
          'Send `{}` (or no body) to auto-assign: a free ALS for critical or ALS-requested bookings, ' +
          'otherwise the nearest free unit. Send `{ "ambulanceId": "..." }` to choose one yourself. ' +
          'Safe under concurrency: two requests can never get the same ambulance.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: z.toJSONSchema(assignBookingSchema, { io: 'input', target: 'openapi-3.0' }),
              example: {},
            },
          },
        },
        responses: {
          200: {
            description: 'Booking now assigned; history includes the new entry and why',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/BookingWithHistory' } } },
          },
          400: errorResponse('Bad id or body', {
            error: {
              code: 'validation_error',
              message: 'Request is invalid',
              details: [{ field: 'ambulanceId', message: 'ambulanceId must be a valid UUID' }],
            },
          }),
          404: errorResponse('Booking or ambulance not found', {
            error: { code: 'ambulance_not_found', message: 'No ambulance with id 00000000-0000-4000-8000-000000000000' },
          }),
          409: errorResponse(
            'invalid_transition (not requested), ambulance_unavailable (off duty or busy), or no_ambulance_available',
            { error: { code: 'ambulance_unavailable', message: 'HYD-ALS-01 is already on another booking' } },
          ),
        },
      },
    },
    '/bookings/{id}/status': {
      patch: {
        tags: ['Bookings'],
        summary: 'Move a booking along its lifecycle',
        description:
          'Allowed moves: assigned to en_route, en_route to at_pickup, at_pickup to to_hospital, to_hospital to ' +
          'completed; cancelled from requested, assigned, en_route or at_pickup (a `note` with the reason is required). Completing or cancelling ' +
          'frees the ambulance in the same transaction. To assign, use POST /bookings/{id}/assign.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: z.toJSONSchema(updateStatusSchema, { io: 'input', target: 'openapi-3.0' }),
              examples: {
                enRoute: { value: { status: 'en_route' } },
                complete: { value: { status: 'completed', note: 'Handed over at Osmania General' } },
                cancel: { value: { status: 'cancelled', note: 'Patient taken by family' } },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Status changed; history includes the new entry',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/BookingWithHistory' } } },
          },
          400: errorResponse('Bad status value, or cancelling without a note', {
            error: {
              code: 'validation_error',
              message: 'Request is invalid',
              details: [{ field: 'note', message: 'note (the cancellation reason) is required when cancelling' }],
            },
          }),
          404: errorResponse('No booking with this id', {
            error: { code: 'booking_not_found', message: 'No booking with id 00000000-0000-4000-8000-000000000000' },
          }),
          409: errorResponse('Move not allowed from the current status', {
            error: { code: 'invalid_transition', message: 'Cannot move booking from requested to en_route' },
          }),
        },
      },
    },
    '/ambulances': {
      get: {
        tags: ['Ambulances'],
        summary: 'List all ambulances with availability',
        description: '`status` is `available` when on duty with no active booking, otherwise `busy` (`isOnDuty` tells off duty apart). Sorted by call sign.',
        responses: {
          200: {
            description: 'The whole fleet',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { items: { type: 'array', items: { $ref: '#/components/schemas/Ambulance' } } },
                },
              },
            },
          },
        },
      },
    },
    '/summary/daily': {
      get: {
        tags: ['Summary'],
        summary: 'Daily figures for the summary screen',
        description:
          'Counts bookings created on one local day in Hyderabad (Asia/Kolkata). Time to pickup is requested (created) → at_pickup. `perHour` covers only hours that have started.',
        parameters: [
          {
            name: 'date',
            in: 'query',
            required: false,
            description: 'YYYY-MM-DD. Defaults to today in Hyderabad.',
            schema: { type: 'string', format: 'date' },
          },
        ],
        responses: {
          200: {
            description: 'The day in numbers',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    date: { type: 'string', format: 'date' },
                    timezone: { type: 'string', example: 'Asia/Kolkata' },
                    from: dateTime,
                    to: { ...dateTime, description: 'End of the day, or now if the day is not over' },
                    totals: {
                      type: 'object',
                      properties: {
                        bookings: { type: 'integer' },
                        active: { type: 'integer' },
                        completed: { type: 'integer' },
                        cancelled: { type: 'integer' },
                      },
                    },
                    byStatus: {
                      type: 'object',
                      properties: Object.fromEntries(BOOKING_STATUSES.map((s) => [s, { type: 'integer' }])),
                    },
                    pickup: {
                      type: 'object',
                      properties: {
                        trips: { type: 'integer' },
                        avgSeconds: { type: 'integer', nullable: true },
                        byPriority: {
                          type: 'array',
                          items: {
                            type: 'object',
                            properties: {
                              priority: bookingPriority,
                              trips: { type: 'integer' },
                              avgSeconds: { type: 'integer', nullable: true },
                            },
                          },
                        },
                      },
                    },
                    critical: {
                      type: 'object',
                      properties: { assigned: { type: 'integer' }, withAls: { type: 'integer' } },
                    },
                    perHour: { type: 'array', items: { type: 'integer' } },
                  },
                },
              },
            },
          },
          400: errorResponse('Bad date', {
            error: {
              code: 'validation_error',
              message: 'Request is invalid',
              details: [{ field: 'date', message: 'date must be a real date in YYYY-MM-DD format' }],
            },
          }),
        },
      },
    },
  },
  components: {
    schemas: {
      StatusChange: {
        type: 'object',
        properties: {
          fromStatus: { ...bookingStatus, nullable: true, description: 'null for the first entry' },
          toStatus: bookingStatus,
          ambulanceId: nullableUuid,
          note: { type: 'string', nullable: true },
          changedAt: dateTime,
        },
      },
      Booking: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          patientName: { type: 'string' },
          callerPhone: { type: 'string' },
          pickupAddress: { type: 'string' },
          pickupLat: { type: 'number' },
          pickupLng: { type: 'number' },
          destinationHospital: { type: 'string' },
          requestedType: { type: 'string', enum: ['BLS', 'ALS'] },
          priority: bookingPriority,
          notes: { type: 'string', nullable: true },
          status: bookingStatus,
          ambulanceId: nullableUuid,
          pickupDistanceKm: {
            type: 'number',
            nullable: true,
            description: 'Straight-line km from the ambulance to the pickup when it was assigned',
          },
          etaMinutes: {
            type: 'integer',
            nullable: true,
            description:
              'Estimated minutes to reach the pickup, set on assignment: straight line × 1.4 for roads, ' +
              'at 25 km/h, plus 1 min turnout, rounded up. null until assigned, or if the ambulance had no location.',
          },
          etaAt: { ...dateTime, nullable: true, description: 'Assignment time + etaMinutes' },
          createdAt: dateTime,
          updatedAt: dateTime,
        },
      },
      BookingWithHistory: {
        allOf: [
          { $ref: '#/components/schemas/Booking' },
          {
            type: 'object',
            properties: { history: { type: 'array', items: { $ref: '#/components/schemas/StatusChange' } } },
          },
        ],
      },
      BookingPage: {
        type: 'object',
        properties: {
          items: { type: 'array', items: { $ref: '#/components/schemas/Booking' } },
          total: { type: 'integer', description: 'Matching bookings across all pages' },
          limit: { type: 'integer' },
          offset: { type: 'integer' },
        },
      },
      Ambulance: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          callSign: { type: 'string' },
          registrationNumber: { type: 'string' },
          type: { type: 'string', enum: ['BLS', 'ALS'] },
          isOnDuty: { type: 'boolean' },
          currentLat: { type: 'number', nullable: true },
          currentLng: { type: 'number', nullable: true },
          locationUpdatedAt: { ...dateTime, nullable: true },
          activeBookingId: nullableUuid,
          status: { type: 'string', enum: ['available', 'busy'] },
        },
      },
      Error: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
              details: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { field: { type: 'string' }, message: { type: 'string' } },
                },
              },
            },
          },
        },
      },
    },
  },
};
