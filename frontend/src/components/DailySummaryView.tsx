'use client';

import { useState } from 'react';
import { type BookingStatus, getDailySummary } from '@/lib/api';
import { STATUS_COLOR, STATUS_LABEL, formatDay, formatDuration, formatTime } from '@/lib/labels';
import { usePolling } from '@/lib/usePolling';
import { PriorityChip } from './Chips';
import { TopBar } from './TopBar';
import styles from './summary.module.css';

const POLL_MS = 30_000; // the day's numbers move slowly; no need for the board's 3 s
const STATUS_ORDER: BookingStatus[] = ['requested', 'assigned', 'en_route', 'at_pickup', 'to_hospital', 'completed', 'cancelled'];
const BAR_MAX_PX = 132;

export function DailySummaryView() {
  const [date, setDate] = useState(''); // '' = today (the API decides what today is in Hyderabad)
  const { data, error, lastUpdated } = usePolling((signal) => getDailySummary(date || null, signal), POLL_MS, date);

  // The API caps `to` at now, so a full 24 h window means the day is over.
  const dayIsOver = data !== null && Date.parse(data.to) - Date.parse(data.from) >= 86_400_000;
  const maxStatus = data ? Math.max(1, ...Object.values(data.byStatus)) : 1;
  const maxHour = data ? Math.max(1, ...data.perHour) : 1;
  const completedPct = data && data.totals.bookings > 0 ? Math.round((data.totals.completed / data.totals.bookings) * 100) : 0;

  return (
    <>
      <TopBar title="Daily summary" subtitle={data ? formatDay(data.date) : 'Loading…'} lastUpdated={lastUpdated} error={error} />
      <main className={`page page-narrow ${styles.page}`}>
      <div className="page-head">
        <div>
          <h1>
            <span className="desktop-only">Daily summary</span>
            <span className="mobile-only">{dayIsOver ? 'That day' : 'Today so far'}</span>
          </h1>
          <p>
            {data
              ? `${formatDay(data.date, true)} · midnight to ${dayIsOver ? 'midnight' : formatTime(data.to)}`
              : 'Loading…'}
          </p>
        </div>
        <label className="filter-field">
          Date
          <input
            type="date"
            className={styles.dateInput}
            value={date || data?.date || ''}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
      </div>

      {error && (
        <div role="alert" className="alert">
          <strong>Could not load the summary: {error}</strong> Retrying every {POLL_MS / 1000} s.
        </div>
      )}

      {data && (
        <>
          <section className={styles.kpis}>
            <div className="panel" style={{ gap: 2 }}>
              <span className="stat-label">Bookings {dayIsOver ? 'that day' : 'today'}</span>
              <span className="stat-value">{data.totals.bookings}</span>
              <span className="stat-note">{data.totals.active} still active</span>
            </div>
            <div className="panel" style={{ gap: 2 }}>
              <span className="stat-label">Completed</span>
              <span className="stat-value" style={{ color: 'var(--success)' }}>
                {data.totals.completed}
              </span>
              <span className="stat-note">{completedPct}% of the day&apos;s bookings</span>
            </div>
            <div className="panel" style={{ gap: 2 }}>
              <span className="stat-label">Cancelled</span>
              <span className="stat-value">{data.totals.cancelled}</span>
              {/* The state machine only allows cancelling before the patient is on the way to hospital. */}
              <span className="stat-note">All before the trip to hospital</span>
            </div>
            <div className="panel panel-dark" style={{ gap: 2 }}>
              <span className="stat-label">Avg requested to at pickup</span>
              <span className="stat-value">{formatDuration(data.pickup.avgSeconds)}</span>
              <span className="stat-note">
                Across {data.pickup.trips} trip{data.pickup.trips === 1 ? '' : 's'} that reached pickup
              </span>
            </div>
          </section>

          <div className={styles.split}>
            <section className="panel" style={{ flex: '1 1 480px' }}>
              <h2>Bookings by status</h2>
              <div className={styles.bars}>
                {STATUS_ORDER.map((status) => (
                  <div key={status} className={styles.bar}>
                    <span>{STATUS_LABEL[status]}</span>
                    <div className={styles.track}>
                      <div
                        style={{
                          width: `${(data.byStatus[status] / maxStatus) * 100}%`,
                          height: '100%',
                          background: STATUS_COLOR[status],
                        }}
                      />
                    </div>
                    <span className="mono num">{data.byStatus[status]}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="panel" style={{ flex: '1 1 400px' }}>
              <h2>Time to pickup by priority</h2>
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '40%' }}>Priority</th>
                    <th scope="col" className="num" style={{ width: '25%' }}>Trips</th>
                    <th scope="col" className="num" style={{ width: '35%' }}>Avg to pickup</th>
                  </tr>
                </thead>
                <tbody>
                  {data.pickup.byPriority.map((row) => (
                    <tr key={row.priority}>
                      <th scope="row" style={{ fontWeight: 500 }}>
                        <PriorityChip priority={row.priority} />
                      </th>
                      <td className="mono num">{row.trips}</td>
                      <td className="num" style={{ fontWeight: 600 }}>{formatDuration(row.avgSeconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="stat-note">
                {data.critical.assigned === 0
                  ? 'No critical trip has been assigned an ambulance yet.'
                  : `${data.critical.withAls} of ${data.critical.assigned} critical trips got an ALS ambulance.` +
                    (data.critical.withAls < data.critical.assigned
                      ? ` ${data.critical.assigned - data.critical.withAls} went BLS because no ALS was free.`
                      : '')}
              </p>
            </section>
          </div>

          <section className="panel">
            <div className={styles.chartHead}>
              <h2>Bookings per hour</h2>
              <span className="mono muted">GET /summary/daily?date={data.date}</span>
            </div>
            {data.perHour.length === 0 ? (
              <p className="muted">This day has not started yet.</p>
            ) : (
              <>
                <div className={styles.hours} style={{ gridTemplateColumns: `repeat(${data.perHour.length}, minmax(0, 1fr))` }}>
                  {data.perHour.map((count, hour) => {
                    const isCurrent = !dayIsOver && hour === data.perHour.length - 1;
                    return (
                      <div key={hour} className={styles.hour}>
                        <span className="mono">{count}</span>
                        <div
                          className={count > 0 ? styles.hourBar : styles.hourBarEmpty}
                          style={{
                            height: count > 0 ? Math.max(6, (count / maxHour) * BAR_MAX_PX) : 2,
                            opacity: isCurrent ? 0.5 : count === maxHour ? 1 : 0.85,
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className={styles.hourLabels} style={{ gridTemplateColumns: `repeat(${data.perHour.length}, minmax(0, 1fr))` }}>
                  {data.perHour.map((_, hour) => (
                    <span key={hour}>
                      {String(hour).padStart(2, '0')}
                      {!dayIsOver && hour === data.perHour.length - 1 && <span className="desktop-only"> (so far)</span>}
                    </span>
                  ))}
                </div>
              </>
            )}
          </section>
        </>
      )}
      </main>
    </>
  );
}
