'use client';

import { useCallback, useEffect, useState } from 'react';
import { ACTIVE_STATUSES, type Ambulance, type Booking, listActiveBookings, listAmbulances } from '@/lib/api';
import { STATUS_LABEL, groupByStatus } from '@/lib/board';
import { BookingCard } from './BookingCard';
import { CreateBookingForm } from './CreateBookingForm';
import styles from './board.module.css';

const POLL_MS = 3000;

export function DispatcherBoard() {
  const [bookings, setBookings] = useState<Booking[] | null>(null); // null = first load not done
  const [ambulances, setAmbulances] = useState<Ambulance[]>([]);
  const [pollError, setPollError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const [b, a] = await Promise.all([listActiveBookings(signal), listAmbulances(signal)]);
      setBookings(b.items);
      setAmbulances(a.items);
      setPollError(null);
      setLastUpdated(Date.now()); // read the clock here, after data arrives, never during render
    } catch (err) {
      if (signal?.aborted) return; // page closed: not an error
      // Keep showing the last good data, with a banner, rather than blanking the board.
      setPollError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A setTimeout chain, not setInterval: the next poll starts 3 s after the previous one
    // FINISHES, so a slow API never gets overlapping requests piling up.
    const tick = async () => {
      await refresh(controller.signal);
      if (!controller.signal.aborted) timer = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [refresh]);

  const callSigns = new Map(ambulances.map((a) => [a.id, a.callSign]));
  const freeCount = ambulances.filter((a) => a.isAvailable).length;
  const refreshNow = () => refresh();

  return (
    <div className={styles.layout}>
      <CreateBookingForm onCreated={refreshNow} />

      <section className={styles.boardArea}>
        <header className={styles.boardHeader}>
          <h1>Dispatcher board</h1>
          <span className={styles.muted}>
            {freeCount} of {ambulances.length} ambulances free
            {lastUpdated !== null && ` · updated ${new Date(lastUpdated).toLocaleTimeString()}`}
          </span>
        </header>

        {pollError && (
          <div role="alert" className={styles.error}>
            <strong>Live updates paused: {pollError}</strong> Retrying every {POLL_MS / 1000} s
            {bookings && ', showing the last data received'}.
          </div>
        )}

        {bookings === null ? (
          !pollError && <p className={styles.muted}>Loading…</p>
        ) : (
          <div className={styles.columns}>
            {groupByStatus(bookings, ACTIVE_STATUSES).map((column) => (
              <div key={column.status} className={styles.column}>
                <h2>
                  {STATUS_LABEL[column.status]} <span className={styles.muted}>({column.bookings.length})</span>
                </h2>
                {column.bookings.length === 0 && <p className={styles.muted}>None</p>}
                {column.bookings.map((booking) => (
                  <BookingCard
                    key={booking.id}
                    booking={booking}
                    ambulanceCallSign={booking.ambulanceId ? (callSigns.get(booking.ambulanceId) ?? null) : null}
                    now={lastUpdated}
                    onChanged={refreshNow}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
