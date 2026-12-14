import type { BookingStatus, Priority } from './api';

// What the UI calls each backend value (the API values are the assignment's names, e.g. at_pickup).
export const STATUS_LABEL: Record<BookingStatus, string> = {
  requested: 'Requested',
  assigned: 'Assigned',
  en_route: 'En route',
  at_pickup: 'At pickup',
  to_hospital: 'To hospital',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const STATUS_COLOR: Record<BookingStatus, string> = {
  requested: '#6B7280',
  assigned: '#2563EB',
  en_route: '#7C3AED',
  at_pickup: '#D97706',
  to_hospital: '#0F766E',
  completed: '#15803D',
  cancelled: '#9CA3AF',
};

/** Status chip colours: background and text. Cancelled is also struck through (see StatusChip). */
export const STATUS_CHIP: Record<BookingStatus, { background: string; color: string }> = {
  requested: { background: '#F1F2F4', color: '#374151' },
  assigned: { background: '#EFF4FF', color: '#1D4ED8' },
  en_route: { background: '#F3EEFF', color: '#6D28D9' },
  at_pickup: { background: '#FFF6E5', color: '#92400E' },
  to_hospital: { background: '#E6F6F4', color: '#115E59' },
  completed: { background: '#ECFDF3', color: '#166534' },
  cancelled: { background: '#F1F2F4', color: '#5B6472' },
};

/** Background of the ambulance strip on a board card, one tint per column. */
export const STATUS_TINT: Partial<Record<BookingStatus, string>> = {
  assigned: '#EFF4FF',
  en_route: '#F3EEFF',
  at_pickup: '#FFF6E5',
  to_hospital: '#E6F6F4',
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  critical: 'Critical',
  urgent: 'Urgent',
  normal: 'Normal',
};

/** Chip colours: background and text. */
export const PRIORITY_CHIP: Record<Priority, { background: string; color: string }> = {
  critical: { background: '#FDE8EA', color: '#A50E26' },
  urgent: { background: '#FFF1E0', color: '#9A4A00' },
  normal: { background: '#EEF1F5', color: '#3F4855' },
};

export const TYPE_CHIP: Record<'ALS' | 'BLS', { background: string; color: string }> = {
  ALS: { background: '#EFF4FF', color: '#1D4ED8' },
  BLS: { background: '#F1F2F4', color: '#374151' },
};

/**
 * Short booking number for people, e.g. "RD-3F2A9C", from the first 6 characters of the
 * UUID. The API has no human booking number yet; the SMS uses the same UUID prefix as its "Ref".
 */
export function shortId(id: string): string {
  return `RD-${id.slice(0, 6).toUpperCase()}`;
}

/** 'TS09UA0101' → 'TS09 UA 0101', the way number plates are read out. Other formats are kept as they are. */
export function formatRegistration(reg: string): string {
  const m = /^([A-Z]{2}\d{2})([A-Z]{1,3})(\d{1,4})$/.exec(reg.replace(/\s+/g, ''));
  return m ? `${m[1]} ${m[2]} ${m[3]}` : reg;
}

export const TIMEZONE = 'Asia/Kolkata';

/** 680 → "11m 20s"; 45 → "45s"; null → "–". */
export function formatDuration(seconds: number | null): string {
  if (seconds === null) return '–';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m === 0 ? `${s}s` : `${m}m ${String(s).padStart(2, '0')}s`;
}

/** Clock time in Hyderabad, e.g. "10:52". */
export function formatTime(iso: string | number): string {
  return new Date(iso).toLocaleTimeString('en-GB', { timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit' });
}

/** e.g. "10:52 (6 min) · 3.1 km". The ETA quoted at assignment; null if there is none. */
export function formatEta(booking: {
  etaAt: string | null;
  etaMinutes: number | null;
  pickupDistanceKm: number | null;
}): string | null {
  if (booking.etaAt === null || booking.etaMinutes === null || booking.pickupDistanceKm === null) return null;
  return `${formatTime(booking.etaAt)} (${booking.etaMinutes} min) · ${booking.pickupDistanceKm.toFixed(1)} km`;
}

/** Clock time with seconds in Hyderabad, e.g. "10:41:08". */
export function formatTimeSeconds(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/** "13 Dec 2026" for a YYYY-MM-DD date. Noon UTC keeps it on the same day in IST. */
export function formatDay(date: string, weekday = false): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', {
    timeZone: TIMEZONE,
    ...(weekday && { weekday: 'long' }),
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** e.g. "13 Dec, 10:52". */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    timeZone: TIMEZONE,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
