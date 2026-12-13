'use client';

import { ACTIVE_STATUSES, listActiveBookings, listAmbulances } from '@/lib/api';
import { groupByStatus } from '@/lib/board';
import { STATUS_COLOR, STATUS_LABEL, formatTime } from '@/lib/labels';
import { usePolling } from '@/lib/usePolling';
import { BookingCard } from './BookingCard';
import { CreateBookingForm } from './CreateBookingForm';
import styles from './board.module.css';

const POLL_MS = 3000;

async function loadBoard(signal: AbortSignal) {
  const [bookings, ambulances] = await Promise.all([listActiveBookings(signal), listAmbulances(signal)]);
  return { bookings: bookings.items, ambulances: ambulances.items };
}

export function DispatcherBoard() {
  const { data, error, lastUpdated, refresh } = usePolling(loadBoard, POLL_MS);

  const bookings = data?.bookings ?? [];
  const ambulances = data?.ambulances ?? [];
  const callSigns = new Map(ambulances.map((a) => [a.id, a.callSign]));
  const freeCount = ambulances.filter((a) => a.isAvailable).length;
  const waiting = bookings.filter((b) => b.status === 'pending');
  const criticalWaiting = waiting.filter((b) => b.priority === 'critical').length;

  return (
    <main className="page page-wide">
      <div className="page-head">
        <div>
          <h1>Dispatcher board</h1>
          <p>
            <span className={styles.live} aria-hidden="true" /> Live
            {lastUpdated !== null && ` · updated ${formatTime(lastUpdated)}`} · refreshes every {POLL_MS / 1000} s
          </p>
        </div>
      </div>

      <section className={styles.kpis}>
        <div className="panel" style={{ gap: 2 }}>
          <span className="stat-label">Waiting for an ambulance</span>
          <span className="stat-value">{data ? waiting.length : '–'}</span>
          <span className="stat-note">{criticalWaiting} critical</span>
        </div>
        <div className="panel" style={{ gap: 2 }}>
          <span className="stat-label">Active trips</span>
          <span className="stat-value">{data ? bookings.length - waiting.length : '–'}</span>
          <span className="stat-note">Assigned, en route or at pickup</span>
        </div>
        <div className="panel" style={{ gap: 2 }}>
          <span className="stat-label">Ambulances free</span>
          <span className="stat-value" style={{ color: 'var(--success)' }}>
            {data ? freeCount : '–'}
          </span>
          <span className="stat-note">of {ambulances.length} in the fleet</span>
        </div>
        <div className={`panel ${styles.dark}`} style={{ gap: 2 }}>
          <span className="stat-label">Critical waiting</span>
          <span className="stat-value">{data ? criticalWaiting : '–'}</span>
          <span className="stat-note">Shown first in every column</span>
        </div>
      </section>

      {error && (
        <div role="alert" className="alert">
          <strong>Live updates paused: {error}</strong> Retrying every {POLL_MS / 1000} s
          {data && ', showing the last data received'}.
        </div>
      )}

      <div className={styles.layout}>
        <CreateBookingForm onCreated={refresh} />

        {data === null ? (
          !error && <p className="muted">Loading…</p>
        ) : (
          <div className={styles.columns}>
            {groupByStatus(bookings, ACTIVE_STATUSES).map((column) => (
              <section key={column.status} className={styles.column} aria-label={STATUS_LABEL[column.status]}>
                <h2 className={styles.columnHead}>
                  <span className="dot" style={{ background: STATUS_COLOR[column.status] }} />
                  {STATUS_LABEL[column.status]}
                  <span className={`chip ${styles.count}`}>{column.bookings.length}</span>
                </h2>
                {column.bookings.length === 0 && <p className={styles.empty}>No bookings</p>}
                {column.bookings.map((booking) => (
                  <BookingCard
                    key={booking.id}
                    booking={booking}
                    ambulanceCallSign={booking.ambulanceId ? (callSigns.get(booking.ambulanceId) ?? null) : null}
                    now={lastUpdated}
                    onChanged={refresh}
                  />
                ))}
              </section>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
