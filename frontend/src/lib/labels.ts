import type { BookingStatus, Priority } from './api';

// What the UI calls each backend value. The API values never change here, only the words
// on screen, so the design's names can be used without a migration.
export const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: 'Requested',
  assigned: 'Assigned',
  en_route: 'En route',
  arrived: 'At pickup',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const STATUS_COLOR: Record<BookingStatus, string> = {
  pending: '#6B7280',
  assigned: '#2563EB',
  en_route: '#7C3AED',
  arrived: '#D97706',
  completed: '#15803D',
  cancelled: '#9CA3AF',
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  critical: 'Critical',
  high: 'Urgent',
  normal: 'Normal',
};

/** Chip colours: background and text. */
export const PRIORITY_CHIP: Record<Priority, { background: string; color: string }> = {
  critical: { background: '#FDE8EA', color: '#A50E26' },
  high: { background: '#FFF1E0', color: '#9A4A00' },
  normal: { background: '#EEF1F5', color: '#3F4855' },
};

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
