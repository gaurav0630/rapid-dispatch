'use client';

import { useState } from 'react';
import {
  type Ambulance,
  type ApiError,
  type BookingStatus,
  type BookingWithHistory,
  assignBooking,
  getBooking,
  toApiError,
  updateStatus,
} from '@/lib/api';
import { NEXT_STATUS } from '@/lib/board';
import { PRIORITY_CHIP, PRIORITY_LABEL, STATUS_LABEL, formatRegistration, formatTime, formatTimeSeconds, shortId } from '@/lib/labels';
import { toastError, toastSuccess } from '@/lib/toast';
import { usePolling } from '@/lib/usePolling';
import { PriorityChip, StatusChip } from './Chips';
import { Drawer } from './Drawer';
import { AmbulanceIcon } from './icons';
import styles from './detail.module.css';

const POLL_MS = 5000;
// The trip, step by step. Cancelled is shown instead of the remaining steps.
const STEPS: BookingStatus[] = ['requested', 'assigned', 'en_route', 'at_pickup', 'to_hospital', 'completed'];
// Mirrors the backend's CANCELLABLE list only to decide whether to OFFER cancelling.
// The API still decides: a stale screen gets a 409, shown in the panel.
const CANCELLABLE = new Set<BookingStatus>(['requested', 'assigned', 'en_route', 'at_pickup']);

type Props = {
  id: string;
  ambulances: readonly Ambulance[];
  onClose: () => void;
  onChanged: () => Promise<void>;
};

export function BookingDetail({ id, ambulances, onClose, onChanged }: Props) {
  const { data: booking, error: loadError, refresh } = usePolling((signal) => getBooking(id, signal), POLL_MS, id);
  const [actionError, setActionError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false); // the reason box is open
  const [reason, setReason] = useState('');

  const ambulance = booking?.ambulanceId ? ambulances.find((a) => a.id === booking.ambulanceId) : undefined;

  // Runs one footer action, then refreshes the panel and the screen behind it.
  async function run(action: () => Promise<string>) {
    setBusy(true);
    setActionError(null);
    try {
      toastSuccess(await action(), booking?.patientName);
      setCancelling(false);
      setReason('');
      await Promise.all([refresh(), onChanged()]);
    } catch (err) {
      const apiError = toApiError(err);
      setActionError(apiError);
      toastError(apiError);
    } finally {
      setBusy(false);
    }
  }

  const next = booking ? NEXT_STATUS[booking.status] : undefined;

  const footer = !booking ? null : cancelling ? (
    <>
      <input
        className={styles.reason}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason for cancelling, e.g. Caller took a taxi"
        aria-label="Reason for cancelling (required)"
        autoFocus
      />
      <button type="button" className="btn btn-strong" onClick={() => setCancelling(false)} disabled={busy}>
        Keep booking
      </button>
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || reason.trim() === ''}
        onClick={() => run(async () => (await updateStatus(id, 'cancelled', reason), 'Booking cancelled'))}
      >
        {busy ? 'Cancelling…' : 'Cancel booking'}
      </button>
    </>
  ) : CANCELLABLE.has(booking.status) || next || booking.status === 'requested' ? (
    <>
      {CANCELLABLE.has(booking.status) && (
        <button type="button" className="btn btn-danger" onClick={() => setCancelling(true)} disabled={busy}>
          Cancel booking
        </button>
      )}
      {booking.status === 'requested' && (
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => run(async () => (await assignBooking(id), 'Ambulance assigned'))}
        >
          {busy ? 'Assigning…' : 'Assign nearest'}
        </button>
      )}
      {next && (
        <button
          type="button"
          className={`btn ${next === 'completed' ? 'btn-success' : 'btn-dark'}`}
          disabled={busy}
          onClick={() => run(async () => (await updateStatus(id, next), `Marked ${STATUS_LABEL[next].toLowerCase()}`))}
        >
          {busy ? 'Saving…' : `Mark ${STATUS_LABEL[next].toLowerCase()}`}
        </button>
      )}
    </>
  ) : null;

  const chips = booking && (
    <div className={styles.chips}>
      <span className="mono muted desktop-only">{shortId(booking.id)}</span>
      <PriorityChip priority={booking.priority} />
      <StatusChip status={booking.status} />
    </div>
  );

  return (
    <Drawer
      label={`Booking ${shortId(id)}`}
      head={
        booking ? (
          <div className={styles.head}>
            {chips}
            <h2 className={styles.name}>{booking.patientName}</h2>
          </div>
        ) : (
          <h2>Booking {shortId(id)}</h2>
        )
      }
      mobileHead={
        <>
          <h2>{shortId(id)}</h2>
          <p>Booking detail</p>
        </>
      }
      mobileClose="back"
      footer={footer}
      footerClassName={styles.footer}
      bodyClassName={styles.body}
      onClose={onClose}
    >
      {booking && (
        <div className={`mobile-only ${styles.head}`}>
          <h2 className={styles.mobileName}>{booking.patientName}</h2>
          {chips}
        </div>
      )}

      {actionError && (
        <div role="alert" className="alert">
          <strong>
            {actionError.status ? `${actionError.status} · ` : ''}
            {actionError.status === 409 ? 'Move not allowed.' : 'That did not work.'}
          </strong>{' '}
          {actionError.message}
        </div>
      )}
      {loadError && (
        <div role="alert" className="alert">
          <strong>Could not load this booking.</strong> {loadError}
        </div>
      )}
      {!booking && !loadError && <p className="muted">Loading…</p>}

      {booking && (
        <>
          <section className={styles.section}>
            <h3>Trip progress</h3>
            <TripProgress booking={booking} />
          </section>

          {booking.ambulanceId && (
            <section className={styles.section}>
              <h3>Assigned ambulance</h3>
              <div className={styles.unit}>
                <span className={styles.unitIcon}>
                  <AmbulanceIcon />
                </span>
                <div className={styles.unitText}>
                  <div className={`mono ${styles.unitReg}`}>
                    {ambulance ? formatRegistration(ambulance.registrationNumber) : 'Ambulance'}
                  </div>
                  <div className={styles.unitSub}>
                    {ambulance ? `${ambulance.type} · ${ambulance.callSign}` : 'Unit details loading'}
                    {booking.pickupDistanceKm !== null && ` · ${booking.pickupDistanceKm.toFixed(1)} km from pickup`}
                  </div>
                </div>
                <div className={styles.unitEta}>
                  <div className={styles.etaValue}>{booking.etaMinutes !== null ? `${booking.etaMinutes} min` : '–'}</div>
                  <div className="k">{booking.etaMinutes !== null ? 'ETA' : 'No ETA'}</div>
                </div>
              </div>
            </section>
          )}

          <section className={styles.section}>
            <h3>Patient and trip</h3>
            <div className={styles.facts}>
              <div>
                <div className="k">Phone</div>
                <div className="v">{booking.callerPhone}</div>
              </div>
              <div>
                <div className="k">Priority</div>
                <div className="v" style={{ color: PRIORITY_CHIP[booking.priority].color }}>
                  {PRIORITY_LABEL[booking.priority]}
                </div>
              </div>
              <div>
                <div className="k">Pickup</div>
                <div className="v">{booking.pickupAddress}</div>
                <div className="mono muted">
                  {booking.pickupLat.toFixed(4)}, {booking.pickupLng.toFixed(4)}
                </div>
              </div>
              <div>
                <div className="k">Destination hospital</div>
                <div className="v">{booking.destinationHospital}</div>
              </div>
              <div>
                <div className="k">Ambulance asked for</div>
                <div className="v">{booking.requestedType}</div>
              </div>
              <div>
                <div className="k">Created</div>
                <div className="v">{formatTime(booking.createdAt)}</div>
              </div>
              <div>
                <div className="k">Cancel allowed</div>
                <div className="v">{CANCELLABLE.has(booking.status) ? 'Until To hospital' : 'No longer'}</div>
              </div>
              {booking.notes && (
                <div className={styles.wide}>
                  <div className="k">Notes</div>
                  <div className="v">{booking.notes}</div>
                </div>
              )}
            </div>
          </section>

          <PatientSms booking={booking} callSign={ambulance?.callSign} />
        </>
      )}
    </Drawer>
  );
}

/** Vertical stepper: filled dots for steps reached (with their time), the next step marked "Next". */
function TripProgress({ booking }: { booking: BookingWithHistory }) {
  const reachedAt = new Map<BookingStatus, string>();
  for (const h of booking.history) if (!reachedAt.has(h.toStatus)) reachedAt.set(h.toStatus, h.changedAt);
  const cancelled = booking.status === 'cancelled';
  const steps = cancelled ? [...STEPS.filter((s) => reachedAt.has(s)), 'cancelled' as const] : STEPS;
  const nextStep = cancelled ? undefined : (NEXT_STATUS[booking.status] ?? (booking.status === 'requested' ? 'assigned' : undefined));

  return (
    <ol className={styles.steps}>
      {steps.map((step, i) => {
        const at = reachedAt.get(step);
        const done = at !== undefined;
        const isNext = step === nextStep;
        const lineDone = done && i + 1 < steps.length && reachedAt.has(steps[i + 1]!);
        return (
          <li key={step} className={styles.step}>
            <span className={styles.rail}>
              <span
                className={`${styles.stepDot} ${done ? styles.stepDone : ''} ${isNext ? styles.stepNext : ''} ${
                  step === 'cancelled' ? styles.stepCancelled : ''
                }`}
              />
              {i < steps.length - 1 && <span className={`${styles.stepLine} ${lineDone ? styles.stepLineDone : ''}`} />}
            </span>
            <span className={`${styles.stepText} ${done || isNext ? '' : styles.stepFuture}`}>
              <span>{STATUS_LABEL[step]}</span>
              {done ? (
                <span className="mono muted">{formatTimeSeconds(at)}</span>
              ) : isNext ? (
                <span className={`mono ${styles.nextTag}`}>Next</span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The SMS the patient got for the latest event. The text follows the backend's template
 * (notifications/sms.ts); the API does not store sent messages yet.
 */
function PatientSms({ booking, callSign }: { booking: BookingWithHistory; callSign: string | undefined }) {
  const event = booking.status === 'completed' ? 'completed' : 'assigned';
  const sentAt = booking.history.find((h) => h.toStatus === event)?.changedAt;
  if (!sentAt || !callSign) return null;
  const ref = booking.id.slice(0, 8);
  const text =
    event === 'assigned'
      ? `RapidDispatch: Ambulance ${callSign} is on its way to ${booking.pickupAddress} for ${booking.patientName}.${
          booking.etaMinutes ? ` Expected in about ${booking.etaMinutes} min.` : ''
        } Ref ${ref}.`
      : `RapidDispatch: Trip for ${booking.patientName} is complete (ambulance ${callSign}). Ref ${ref}. Get well soon.`;

  return (
    <section className={styles.section}>
      <div className={styles.smsHead}>
        <h3>Patient SMS</h3>
        <span className="chip" style={{ background: 'var(--success-bg)', color: 'var(--success-text)' }}>
          booking.{event} · {formatTimeSeconds(sentAt)}
        </span>
      </div>
      <p className={styles.sms}>{text}</p>
    </section>
  );
}
