'use client';

import { ACTIVE_STATUSES, listActiveBookings, listAmbulances } from '@/lib/api';
import { groupByStatus } from '@/lib/board';
import { STATUS_COLOR, STATUS_LABEL, formatTime } from '@/lib/labels';
import { useState } from 'react';
import { usePolling } from '@/lib/usePolling';
import { BookingCard } from './BookingCard';
import { BoardSkeleton, KpiSkeleton } from './BoardSkeleton';
import { CreateBookingForm } from './CreateBookingForm';
import { Drawer } from './Drawer';
import styles from './board.module.css';

const POLL_MS = 3000;

async function loadBoard(signal: AbortSignal) {
  const [bookings, ambulances] = await Promise.all([listActiveBookings(signal), listAmbulances(signal)]);
  return { bookings: bookings.items, ambulances: ambulances.items };
}

export function DispatcherBoard() {
  const { data, error, lastUpdated, refresh } = usePolling(loadBoard, POLL_MS);
  const [creating, setCreating] = useState(false);
  const loading = data === null && !error;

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
        <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
          <span aria-hidden="true">+</span> Create booking
        </button>
      </div>

      <section className={styles.kpis}>
        <div className="panel" style={{ gap: 2 }}>
          <span className="stat-label">Waiting for an ambulance</span>
          <span className="stat-value">{data ? waiting.length : <KpiSkeleton loading={loading} />}</span>
          <span className="stat-note">{data ? `${criticalWaiting} critical` : '\u00a0'}</span>
        </div>
        <div className="panel" style={{ gap: 2 }}>
          <span className="stat-label">Active trips</span>
          <span className="stat-value">{data ? bookings.length - waiting.length : <KpiSkeleton loading={loading} />}</span>
          <span className="stat-note">Assigned, en route or at pickup</span>
        </div>
        <div className="panel" style={{ gap: 2 }}>
          <span className="stat-label">Ambulances free</span>
          <span className="stat-value" style={{ color: 'var(--success)' }}>
            {data ? freeCount : <KpiSkeleton loading={loading} />}
          </span>
          <span className="stat-note">{data ? `of ${ambulances.length} in the fleet` : '\u00a0'}</span>
        </div>
        <div className={`panel ${styles.dark}`} style={{ gap: 2 }}>
          <span className="stat-label">Critical waiting</span>
          <span className="stat-value">{data ? criticalWaiting : <KpiSkeleton loading={loading} dark />}</span>
          <span className="stat-note">Shown first in every column</span>
        </div>
      </section>

      {error && (
        <div role="alert" className="alert">
          <strong>Live updates paused: {error}</strong> Retrying every {POLL_MS / 1000} s
          {data && ', showing the last data received'}.
        </div>
      )}

      {data === null ? (
        loading && <BoardSkeleton />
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

      {creating && (
        <Drawer title="New booking" onClose={() => setCreating(false)}>
          <CreateBookingForm
            onCreated={async () => {
              setCreating(false);
              await refresh();
            }}
          />
        </Drawer>
      )}
    </main>
  );
}
