'use client';

import { useState } from 'react';
import { type ApiError, type Booking, assignBooking, toApiError, updateStatus } from '@/lib/api';
import { NEXT_STATUS, minutesSince } from '@/lib/board';
import { STATUS_LABEL, formatEta } from '@/lib/labels';
import { PriorityChip, TypeChip } from './Chips';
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
  // The ETA only matters while the ambulance is on its way.
  const eta = booking.status === 'assigned' || booking.status === 'en_route' ? formatEta(booking) : null;

  return (
    <article className={`${styles.card} ${styles[booking.priority]}`}>
      <header className={styles.cardHeader}>
        <PriorityChip priority={booking.priority} />
        {booking.requestedType === 'ALS' && <TypeChip type="ALS" />}
        {now !== null && (
          <span className={`mono ${styles.wait}`} title="Minutes since the booking was made">
            {minutesSince(booking.createdAt, now)} min
          </span>
        )}
      </header>

      <div>
        <p className={styles.patient}>{booking.patientName}</p>
        <p>{booking.pickupAddress}</p>
        <p className="mono muted">{booking.callerPhone}</p>
      </div>
      {booking.notes && <p className={styles.notes}>{booking.notes}</p>}
      {ambulanceCallSign && (
        <p className={styles.ambulance}>
          <span className="muted">Ambulance</span> <span className="mono">{ambulanceCallSign}</span>
        </p>
      )}
      {eta && (
        <p className={styles.ambulance} title="Estimated when the ambulance was assigned">
          <span className="muted">ETA</span> <span className="mono">{eta}</span>
        </p>
      )}

      {(booking.status === 'pending' || next) && (
        <div className={styles.actions}>
          {booking.status === 'pending' && (
            <button className="btn btn-primary" disabled={busy} onClick={() => run(() => assignBooking(booking.id))}>
              {busy ? 'Assigning…' : 'Assign nearest'}
            </button>
          )}
          {next && (
            <button className="btn btn-dark" disabled={busy} onClick={() => run(() => updateStatus(booking.id, next))}>
              {busy ? 'Saving…' : `Mark ${STATUS_LABEL[next].toLowerCase()}`}
            </button>
          )}
        </div>
      )}

      {error && <ErrorMessage error={error} />}
    </article>
  );
}
