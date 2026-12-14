'use client';

import { useState } from 'react';
import { ACTIVE_STATUSES, type Booking, type Priority, getDailySummary, listActiveBookings, listAmbulances } from '@/lib/api';
import { groupByStatus, minutesSince } from '@/lib/board';
import { PRIORITY_CHIP, PRIORITY_LABEL, STATUS_COLOR, STATUS_LABEL, formatDuration } from '@/lib/labels';
import { useIsPhone } from '@/lib/useMediaQuery';
import { usePolling } from '@/lib/usePolling';
import { useBookingCreated, useShell } from './AppShell';
import { BookingCard } from './BookingCard';
import { BookingDetail } from './BookingDetail';
import { BoardSkeleton, KpiSkeleton } from './BoardSkeleton';
import { ChevronDown, ChevronRight, PlusIcon } from './icons';
import { TopBar } from './TopBar';
import styles from './board.module.css';

const POLL_MS = 3000;
const PRIORITIES: Priority[] = ['critical', 'urgent', 'normal'];
// Phones: which columns start open. The others show a one-line summary until tapped.
const OPEN_ON_PHONE = new Set(['requested', 'assigned']);

async function loadBoard(signal: AbortSignal) {
  const [bookings, ambulances, summary] = await Promise.all([
    listActiveBookings(signal),
    listAmbulances(signal),
    getDailySummary(null, signal),
  ]);
  return { bookings: bookings.items, ambulances: ambulances.items, summary };
}

export function DispatcherBoard() {
  const { data, error, lastUpdated, refresh } = usePolling(loadBoard, POLL_MS);
  const { openCreate } = useShell();
  const isPhone = useIsPhone();
  const [filter, setFilter] = useState<Priority | 'all'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openOnPhone, setOpenOnPhone] = useState(OPEN_ON_PHONE);
  useBookingCreated(refresh);
  const loading = data === null && !error;

  const bookings = data?.bookings ?? [];
  const ambulances = data?.ambulances ?? [];
  const byId = new Map(ambulances.map((a) => [a.id, a]));
  const free = ambulances.filter((a) => a.status === 'available');
  const waiting = bookings.filter((b) => b.status === 'requested');
  const criticalWaiting = waiting.filter((b) => b.priority === 'critical');
  // Bookings come oldest first within a priority, so the first critical one has waited longest.
  const longestCriticalWait = criticalWaiting[0] && lastUpdated !== null ? minutesSince(criticalWaiting[0].createdAt, lastUpdated) : 0;
  const shown = filter === 'all' ? bookings : bookings.filter((b) => b.priority === filter);

  function toggleColumn(status: string) {
    setOpenOnPhone((open) => {
      const next = new Set(open);
      if (!next.delete(status)) next.add(status);
      return next;
    });
  }

  const priorityFilter = (
    <div className="scroll-row" role="group" aria-label="Filter by priority">
      <button type="button" className="btn" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
        All{isPhone && data ? ` · ${bookings.length}` : ''}
      </button>
      {PRIORITIES.map((p) => (
        <button
          key={p}
          type="button"
          className="btn"
          aria-pressed={filter === p}
          style={filter === p ? undefined : { color: PRIORITY_CHIP[p].color }}
          onClick={() => setFilter(p)}
        >
          {PRIORITY_LABEL[p]}
          {data && ` · ${bookings.filter((b) => b.priority === p).length}`}
        </button>
      ))}
    </div>
  );

  return (
    <>
      <TopBar title="Dispatch board" lastUpdated={lastUpdated} error={error} />
      <main className={`page ${styles.page}`}>
        <div className="page-head desktop-only">
          <div>
            <h1>Dispatch board</h1>
            <p>
              {data ? `${bookings.length} active booking${bookings.length === 1 ? '' : 's'}` : 'Active bookings'} · critical
              bookings are pinned to the top of every column
            </p>
          </div>
          {priorityFilter}
        </div>

        <section className={`scroll-row ${styles.kpis}`} aria-label="Today at a glance">
          <div className={`card ${styles.kpi}`}>
            <span className={styles.kpiLabel}>{isPhone ? 'Waiting' : 'Waiting for an ambulance'}</span>
            <span className={styles.kpiValue}>{data ? waiting.length : <KpiSkeleton loading={loading} />}</span>
            {data && criticalWaiting.length > 0 ? (
              <span className={`${styles.kpiNote} ${styles.kpiUrgent}`}>
                {criticalWaiting.length} critical{isPhone ? ', ' : ' waiting '}
                {longestCriticalWait}m
              </span>
            ) : (
              <span className={styles.kpiNote}>{data ? 'No critical waiting' : ' '}</span>
            )}
          </div>
          <div className={`card ${styles.kpi}`}>
            <span className={styles.kpiLabel}>On a trip</span>
            <span className={styles.kpiValue}>{data ? bookings.length - waiting.length : <KpiSkeleton loading={loading} />}</span>
            <span className={styles.kpiNote}>Assigned, en route or at pickup</span>
          </div>
          <div className={`card ${styles.kpi}`}>
            <span className={styles.kpiLabel}>Ambulances free</span>
            <span className={styles.kpiValue}>
              {data ? (
                <>
                  {free.length} <span className={styles.kpiOf}>/ {ambulances.length}</span>
                </>
              ) : (
                <KpiSkeleton loading={loading} />
              )}
            </span>
            <span className={styles.kpiNote}>
              {data
                ? `${free.filter((a) => a.type === 'ALS').length} ALS · ${free.filter((a) => a.type === 'BLS').length} BLS`
                : ' '}
            </span>
          </div>
          <div className={`card ${styles.kpi}`}>
            <span className={styles.kpiLabel}>{isPhone ? 'Avg to pickup' : 'Avg requested to pickup'}</span>
            <span className={styles.kpiValue}>
              {data ? formatDuration(data.summary.pickup.avgSeconds) : <KpiSkeleton loading={loading} />}
            </span>
            <span className={styles.kpiNote}>
              {data ? `Today, ${data.summary.pickup.trips} trip${data.summary.pickup.trips === 1 ? '' : 's'}` : ' '}
            </span>
          </div>
        </section>

        <div className="mobile-only">{priorityFilter}</div>

        {error && (
          <div role="alert" className="alert">
            <strong>Live updates paused: {error}</strong> Retrying every {POLL_MS / 1000} s
            {data && ', showing the last data received'}.
          </div>
        )}

        {data === null ? (
          loading && <BoardSkeleton />
        ) : (
          <div className={styles.scroller}>
            <div className={styles.columns}>
              {groupByStatus(shown, ACTIVE_STATUSES).map((column) => {
                const open = !isPhone || openOnPhone.has(column.status);
                return (
                  <section key={column.status} className={styles.column} aria-label={STATUS_LABEL[column.status]}>
                    {isPhone ? (
                      <button
                        type="button"
                        className={open ? styles.columnToggle : styles.columnClosed}
                        aria-expanded={open}
                        onClick={() => toggleColumn(column.status)}
                      >
                        <ColumnTitle status={column.status} count={column.bookings.length} />
                        {!open && <span className={styles.columnHint}>{priorityHint(column.bookings)}</span>}
                        <span className={styles.chevron}>{open ? <ChevronDown /> : <ChevronRight />}</span>
                      </button>
                    ) : (
                      <h2 className={styles.columnHead}>
                        <ColumnTitle status={column.status} count={column.bookings.length} />
                      </h2>
                    )}
                    {open && column.bookings.length === 0 && <p className={styles.empty}>No bookings</p>}
                    {open &&
                      column.bookings.map((booking) => (
                        <BookingCard
                          key={booking.id}
                          booking={booking}
                          ambulance={booking.ambulanceId ? (byId.get(booking.ambulanceId) ?? null) : null}
                          now={lastUpdated}
                          onChanged={refresh}
                          onOpen={setSelectedId}
                        />
                      ))}
                  </section>
                );
              })}
            </div>
          </div>
        )}

        <button type="button" className={`btn btn-primary mobile-only ${styles.fab}`} onClick={openCreate}>
          <PlusIcon size={18} />
          New booking
        </button>
      </main>

      {selectedId && (
        <BookingDetail
          key={selectedId}
          id={selectedId}
          ambulances={ambulances}
          onClose={() => setSelectedId(null)}
          onChanged={refresh}
        />
      )}
    </>
  );
}

function ColumnTitle({ status, count }: { status: (typeof ACTIVE_STATUSES)[number]; count: number }) {
  return (
    <>
      <span className={styles.columnDot} style={{ background: STATUS_COLOR[status] }} />
      <span className={styles.columnName}>{STATUS_LABEL[status]}</span>
      <span className="mono muted">{count}</span>
    </>
  );
}

/** One-line summary for a closed column on a phone, e.g. "1 critical" or "2 urgent". */
function priorityHint(bookings: Booking[]): string {
  for (const p of ['critical', 'urgent'] as const) {
    const n = bookings.filter((b) => b.priority === p).length;
    if (n > 0) return `${n} ${PRIORITY_LABEL[p].toLowerCase()}`;
  }
  return '';
}
