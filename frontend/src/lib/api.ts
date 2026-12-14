// Small typed client for the RapidDispatch API. Every failure becomes an ApiError with a
// readable message, so components show errors without knowing about HTTP or JSON.

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export type BookingStatus =
  | 'requested'
  | 'assigned'
  | 'en_route'
  | 'at_pickup'
  | 'to_hospital'
  | 'completed'
  | 'cancelled';
export type Priority = 'critical' | 'urgent' | 'normal';
export type AmbulanceType = 'BLS' | 'ALS';

export type Booking = {
  id: string;
  patientName: string;
  callerPhone: string;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  destinationHospital: string;
  requestedType: AmbulanceType;
  priority: Priority;
  notes: string | null;
  status: BookingStatus;
  ambulanceId: string | null;
  // Set when an ambulance is assigned; null before that, or if its location was unknown.
  pickupDistanceKm: number | null;
  etaMinutes: number | null;
  etaAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type StatusChange = {
  fromStatus: BookingStatus | null; // null for the first entry (booking created)
  toStatus: BookingStatus;
  ambulanceId: string | null;
  note: string | null;
  changedAt: string;
};

export type BookingWithHistory = Booking & { history: StatusChange[] };

export type Ambulance = {
  id: string;
  callSign: string;
  registrationNumber: string;
  type: AmbulanceType;
  isOnDuty: boolean;
  status: 'available' | 'busy'; // available = on duty and no active booking
  activeBookingId: string | null;
  currentLat: number | null;
  currentLng: number | null;
  locationUpdatedAt: string | null;
};

export type DailySummary = {
  date: string; // YYYY-MM-DD in Hyderabad
  timezone: string;
  from: string;
  to: string; // end of the day, or now if the day is not over
  totals: { bookings: number; active: number; completed: number; cancelled: number };
  byStatus: Record<BookingStatus, number>;
  pickup: {
    trips: number;
    avgSeconds: number | null;
    byPriority: { priority: Priority; trips: number; avgSeconds: number | null }[];
  };
  critical: { assigned: number; withAls: number };
  perHour: number[]; // one entry per local hour that has started
};

export type NewBooking = {
  patientName: string;
  callerPhone: string;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  destinationHospital: string;
  priority: Priority;
  requestedType: AmbulanceType;
  notes?: string;
};

export type FieldError = { field: string; message: string };

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number, // 0 = the API could not be reached at all
    readonly code: string,
    readonly details: FieldError[] = [],
  ) {
    super(message);
  }
}

export function toApiError(err: unknown): ApiError {
  return err instanceof ApiError ? err : new ApiError(String(err), 0, 'unknown_error');
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      // Only send Content-Type with a body: a plain GET then needs no CORS preflight.
      headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
    });
  } catch (err) {
    if (init.signal?.aborted) throw err;
    throw new ApiError(`Cannot reach the API at ${API_URL}. Is the backend running?`, 0, 'network_error');
  }

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    // The backend always answers errors as { error: { code, message, details? } }.
    const error = body?.error;
    throw new ApiError(
      error?.message ?? `Request failed with status ${res.status}`,
      res.status,
      error?.code ?? 'unknown_error',
      Array.isArray(error?.details) ? error.details : [],
    );
  }
  return body as T;
}

export const ACTIVE_STATUSES = ['requested', 'assigned', 'en_route', 'at_pickup', 'to_hospital'] as const;
export type ActiveStatus = (typeof ACTIVE_STATUSES)[number];

/** Active bookings, already sorted by the API: critical first, then oldest first. */
export function listActiveBookings(signal?: AbortSignal) {
  return request<{ items: Booking[]; total: number }>(
    `/bookings?status=${ACTIVE_STATUSES.join(',')}&limit=100`,
    { signal },
  );
}

export type BookingQuery = { status?: BookingStatus[]; priority?: Priority[]; limit: number; offset: number };

export function listBookings(q: BookingQuery, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: String(q.limit), offset: String(q.offset) });
  if (q.status?.length) params.set('status', q.status.join(','));
  if (q.priority?.length) params.set('priority', q.priority.join(','));
  return request<{ items: Booking[]; total: number; limit: number; offset: number }>(`/bookings?${params}`, { signal });
}

export function getBooking(id: string, signal?: AbortSignal) {
  return request<BookingWithHistory>(`/bookings/${id}`, { signal });
}

/** No date = today in Hyderabad. */
export function getDailySummary(date: string | null, signal?: AbortSignal) {
  return request<DailySummary>(`/summary/daily${date ? `?date=${date}` : ''}`, { signal });
}

export function listAmbulances(signal?: AbortSignal) {
  return request<{ items: Ambulance[] }>('/ambulances', { signal });
}

export function createBooking(input: NewBooking) {
  return request<Booking>('/bookings', { method: 'POST', body: JSON.stringify(input) });
}

/** Empty body = the server picks the best free ambulance. */
export function assignBooking(id: string) {
  return request<BookingWithHistory>(`/bookings/${id}/assign`, { method: 'POST', body: '{}' });
}

export function updateStatus(id: string, status: BookingStatus, note?: string) {
  return request<Booking>(`/bookings/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, note }) });
}
