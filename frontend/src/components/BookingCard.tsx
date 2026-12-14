'use client';

import { useState } from 'react';
import { type Ambulance, type ApiError, type Booking, assignBooking, toApiError, updateStatus } from '@/lib/api';
import { NEXT_STATUS, minutesSince } from '@/lib/board';
import { STATUS_LABEL, STATUS_TINT, formatRegistration, shortId } from '@/lib/labels';
import { toastError, toastSuccess } from '@/lib/toast';
import { PriorityChip } from './Chips';
import styles from './board.module.css';

type Props = {
  booking: Booking;
  ambulance: Ambulance | null;
  now: number | null; // time of the last successful poll; null before the first one
  onChanged: () => Promise<void>;
  onOpen: (id: string) => void;
};

export function BookingCard({ booking, ambulance, now, onChanged, onOpen }: Props) {
  const [busy, setBusy] = useState(false);
  // The last failed action, shown in the card until the next try (e.g. "409 · … already taken").
  const [error, setError] = useState<ApiError | null>(null);

  // Runs one button action and reports it in a toast. On success, refresh at once
  // instead of waiting for the next poll.
  async function run(action: () => Promise<{ title: string; text?: string }>) {
    setBusy(true);
    setError(null);
    try {
      const { title, text } = await action();
      toastSuccess(title, text);
      await onChanged();
    } catch (err) {
      const apiError = toApiError(err);
      setError(apiError);
      toastError(apiError);
    } finally {
      setBusy(false);
    }
  }

  async function assign() {
    const assigned = await assignBooking(booking.id);
    // The server's history note names the unit and the ETA, e.g. "Auto-assigned HYD-ALS-04, … (2.1 km, ETA 9 min)".
    return { title: `Ambulance assigned to ${booking.patientName}`, text: assigned.history.at(-1)?.note ?? undefined };
  }

  async function advance(status: NonNullable<typeof next>) {
    await updateStatus(booking.id, status);
    return { title: `Marked ${STATUS_LABEL[status].toLowerCase()}`, text: booking.patientName };
  }

  const next = NEXT_STATUS[booking.status];
  const critical = booking.priority === 'critical';
  const wantsAls = critical || booking.requestedType === 'ALS'; // the server sends the nearest ALS first
  const tint = STATUS_TINT[booking.status];

  return (
    <article className={`card ${critical ? styles.critical : ''}`}>
      <div className={styles.cardTop}>
        <PriorityChip priority={booking.priority} />
        <button type="button" className="linkbtn mono" onClick={() => onOpen(booking.id)} aria-label={`Open booking ${shortId(booking.id)}`}>
          {shortId(booking.id)}
        </button>
        {now !== null && (
          <span className={`${styles.ago} ${critical && booking.status === 'requested' ? styles.agoUrgent : ''}`}>
            {minutesSince(booking.createdAt, now)}m ago
          </span>
        )}
      </div>
      <div className={styles.patient}>{booking.patientName}</div>
      <div className={styles.line}>
        <span className={styles.lbl}>From</span>
        {booking.pickupAddress}
      </div>
      <div className={styles.line}>
        <span className={styles.lbl}>To</span>
        {booking.destinationHospital}
      </div>
      {booking.notes && (
        <div className={styles.line}>
          <span className={styles.lbl}>Note</span>
          {booking.notes}
        </div>
      )}

      {tint && (
        <div className={styles.unit} style={{ background: tint }}>
          <span className="mono">
            {ambulance ? `${formatRegistration(ambulance.registrationNumber)} · ${ambulance.type}` : 'Ambulance'}
          </span>
          {/* The ETA quoted at assignment matters until the crew sets off. */}
          {booking.status === 'assigned' && booking.etaMinutes !== null && (
            <span className={styles.eta}>ETA {booking.etaMinutes} min</span>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="alert-inline">
          <strong>{error.status ? `${error.status} · ` : ''}</strong>
          {error.message}
        </div>
      )}

      {booking.status === 'requested' && (
        <button type="button" className={`btn btn-primary ${error ? '' : styles.firstAction}`} disabled={busy} onClick={() => run(assign)}>
          {busy ? 'Assigning…' : error ? 'Retry with next nearest' : wantsAls ? 'Assign nearest ALS' : 'Assign nearest'}
        </button>
      )}
      {next && (
        <button
          type="button"
          className={`btn ${next === 'completed' ? 'btn-success' : 'btn-dark'}`}
          disabled={busy}
          onClick={() => run(() => advance(next))}
        >
          {busy ? 'Saving…' : `Mark ${STATUS_LABEL[next].toLowerCase()}`}
        </button>
      )}
    </article>
  );
}
