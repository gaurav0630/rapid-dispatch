'use client';

import { type FormEvent, useState } from 'react';
import { getBooking, toApiError, updateStatus } from '@/lib/api';
import { STATUS_COLOR, STATUS_LABEL, formatDateTime, formatEta } from '@/lib/labels';
import { toastError, toastSuccess } from '@/lib/toast';
import { usePolling } from '@/lib/usePolling';
import { PriorityChip, StatusChip, TypeChip } from './Chips';
import { Drawer } from './Drawer';
import styles from './bookings.module.css';

const POLL_MS = 5000;
// Mirrors the backend's CANCELLABLE list only to decide whether to SHOW the form.
// The API still decides: a stale screen gets a 409, shown in a toast.
const CANCELLABLE = new Set(['pending', 'assigned', 'en_route']);

type Props = {
  id: string;
  callSigns: Map<string, string>;
  onClose: () => void;
  onChanged: () => Promise<void>;
};

export function BookingDetail({ id, callSigns, onClose, onChanged }: Props) {
  const { data: booking, error, refresh } = usePolling((signal) => getBooking(id, signal), POLL_MS, id);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  async function cancel(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await updateStatus(id, 'cancelled', reason);
      setReason('');
      toastSuccess('Booking cancelled', reason);
      await Promise.all([refresh(), onChanged()]);
    } catch (err) {
      toastError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer title="Booking" onClose={onClose}>
      {error && <div role="alert" className="alert">{error}</div>}
      {!booking ? (
        !error && <p className="muted">Loading…</p>
      ) : (
        <>
          <div className={styles.chips}>
            <StatusChip status={booking.status} />
            <PriorityChip priority={booking.priority} />
            <TypeChip type={booking.requestedType} />
          </div>

          <dl className={styles.facts}>
            <dt>Patient</dt>
            <dd>{booking.patientName}</dd>
            <dt>Caller</dt>
            <dd className="mono">{booking.callerPhone}</dd>
            <dt>Pickup</dt>
            <dd>
              {booking.pickupAddress}
              <br />
              <span className="mono muted">
                {booking.pickupLat.toFixed(4)}, {booking.pickupLng.toFixed(4)}
              </span>
            </dd>
            <dt>Ambulance</dt>
            <dd className="mono">{booking.ambulanceId ? (callSigns.get(booking.ambulanceId) ?? '–') : 'Not assigned'}</dd>
            {booking.ambulanceId && (
              <>
                <dt>ETA at assignment</dt>
                <dd className="mono">{formatEta(booking) ?? 'No ETA (ambulance location unknown)'}</dd>
              </>
            )}
            {booking.notes && (
              <>
                <dt>Notes</dt>
                <dd>{booking.notes}</dd>
              </>
            )}
            <dt>Booking id</dt>
            <dd className="mono muted">{booking.id}</dd>
          </dl>

          <h3 className={styles.subhead}>Timeline</h3>
          <ol className={styles.timeline}>
            {booking.history.map((h, i) => (
              <li key={i}>
                <span className="dot" style={{ background: STATUS_COLOR[h.toStatus] }} />
                <div>
                  <strong>{STATUS_LABEL[h.toStatus]}</strong>{' '}
                  <span className="mono muted">{formatDateTime(h.changedAt)}</span>
                  {h.note && <p className="muted">{h.note}</p>}
                </div>
              </li>
            ))}
          </ol>

          {CANCELLABLE.has(booking.status) && (
            <form className={styles.cancel} onSubmit={cancel}>
              <h3 className={styles.subhead}>Cancel booking</h3>
              <label className="field">
                Reason (required)
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Caller took a taxi" />
              </label>
              <button type="submit" className="btn" disabled={busy}>
                {busy ? 'Cancelling…' : 'Cancel booking'}
              </button>
            </form>
          )}
        </>
      )}
    </Drawer>
  );
}
