'use client';

import { useState } from 'react';
import { type ApiError, type Booking, assignBooking, toApiError, updateStatus } from '@/lib/api';
import { NEXT_STATUS, STATUS_LABEL, minutesSince } from '@/lib/board';
import { ErrorMessage } from './ErrorMessage';
import styles from './board.module.css';

type Props = {
  booking: Booking;
  ambulanceCallSign: string | null;
  now: number | null; // time of the last successful poll; null before the first one
  onChanged: () => Promise<void>;
};

export function BookingCard({ booking, ambulanceCallSign, now, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  // Runs one button action. On success, refresh at once instead of waiting for the next poll.
  // On failure, the error stays on this card until the next click.
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onChanged();
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  const next = NEXT_STATUS[booking.status];

  return (
    <article className={`${styles.card} ${styles[booking.priority]}`}>
      <header className={styles.cardHeader}>
        <span className={`${styles.badge} ${styles[`badge_${booking.priority}`]}`}>{booking.priority}</span>
        {booking.requestedType === 'ALS' && <span className={styles.badge}>ALS</span>}
        {now !== null && <span className={styles.muted}>{minutesSince(booking.createdAt, now)} min</span>}
      </header>

      <p className={styles.patient}>{booking.patientName}</p>
      <p>{booking.pickupAddress}</p>
      <p className={styles.muted}>{booking.callerPhone}</p>
      {booking.notes && <p className={styles.notes}>{booking.notes}</p>}
      {ambulanceCallSign && <p className={styles.ambulance}>🚑 {ambulanceCallSign}</p>}

      <div className={styles.actions}>
        {booking.status === 'pending' && (
          <button disabled={busy} onClick={() => run(() => assignBooking(booking.id))}>
            {busy ? 'Assigning…' : 'Assign nearest'}
          </button>
        )}
        {next && (
          <button disabled={busy} onClick={() => run(() => updateStatus(booking.id, next))}>
            {busy ? 'Saving…' : `Mark ${STATUS_LABEL[next].toLowerCase()}`}
          </button>
        )}
      </div>

      {error && <ErrorMessage error={error} />}
    </article>
  );
}
