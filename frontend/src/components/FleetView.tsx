'use client';

import { type Ambulance, listActiveBookings, listAmbulances } from '@/lib/api';
import { formatDateTime, formatTime } from '@/lib/labels';
import { usePolling } from '@/lib/usePolling';
import { PriorityChip, StatusChip, TypeChip } from './Chips';
import styles from './fleet.module.css';

const POLL_MS = 5000;

type Filter = 'all' | 'available' | 'busy' | 'off';

/** Availability is derived by the API (on duty + no active booking); this only names it. */
function stateOf(a: Ambulance): Exclude<Filter, 'all'> {
  if (!a.isOnDuty) return 'off';
  return a.isAvailable ? 'available' : 'busy';
}

const STATE_CHIP = {
  available: { label: 'Available', background: '#DCFCE7', color: '#166534' },
  busy: { label: 'On a job', background: '#DBEAFE', color: '#1E40AF' },
  off: { label: 'Off duty', background: '#EEF1F5', color: '#3F4855' },
} as const;

async function loadFleet(signal: AbortSignal) {
  const [fleet, active] = await Promise.all([listAmbulances(signal), listActiveBookings(signal)]);
  return { ambulances: fleet.items, bookings: new Map(active.items.map((b) => [b.id, b])) };
}

export function FleetView() {
  const { data, error, lastUpdated } = usePolling(loadFleet, POLL_MS);
  const ambulances = data?.ambulances ?? [];
  const count = (state: Exclude<Filter, 'all'>) => ambulances.filter((a) => stateOf(a) === state).length;

  return (
    <main className="page page-wide">
      <div className="page-head">
        <div>
          <h1>Fleet</h1>
          <p>
            {ambulances.length} ambulances across Hyderabad
            {lastUpdated !== null && ` · updated ${formatTime(lastUpdated)}`}
          </p>
        </div>
      </div>

      <section className={styles.kpis}>
        <div className="panel" style={{ gap: 2 }}>
          <span className="stat-label">Available now</span>
          <span className="stat-value" style={{ color: 'var(--success)' }}>
            {data ? count('available') : '–'}
          </span>
          <span className="stat-note">On duty with no active booking</span>
        </div>
        <div className="panel" style={{ gap: 2 }}>
          <span className="stat-label">On a job</span>
          <span className="stat-value">{data ? count('busy') : '–'}</span>
          <span className="stat-note">Assigned, en route or at pickup</span>
        </div>
        <div className="panel" style={{ gap: 2 }}>
          <span className="stat-label">Off duty</span>
          <span className="stat-value">{data ? count('off') : '–'}</span>
          <span className="stat-note">Not offered for dispatch</span>
        </div>
        <div className={`panel ${styles.dark}`} style={{ gap: 2 }}>
          <span className="stat-label">ALS units free</span>
          <span className="stat-value">
            {data ? ambulances.filter((a) => a.type === 'ALS' && a.isAvailable).length : '–'}
          </span>
          <span className="stat-note">of {ambulances.filter((a) => a.type === 'ALS').length} ALS in the fleet</span>
        </div>
      </section>

      {error && (
        <div role="alert" className="alert">
          <strong>Could not load the fleet: {error}</strong> Retrying every {POLL_MS / 1000} s.
        </div>
      )}

      {data === null ? (
        !error && <p className="muted">Loading…</p>
      ) : (
        <section className={styles.grid}>
          {ambulances.map((a) => {
            const state = STATE_CHIP[stateOf(a)];
            const job = a.activeBookingId ? data.bookings.get(a.activeBookingId) : undefined;
            return (
              <article key={a.id} className={`panel ${styles.card} ${a.isOnDuty ? '' : styles.off}`}>
                <header className={styles.cardHead}>
                  <div>
                    <p className={styles.callSign}>{a.callSign}</p>
                    <p className="mono muted">{a.registrationNumber}</p>
                  </div>
                  <TypeChip type={a.type} />
                </header>

                <span className="chip" style={{ background: state.background, color: state.color, alignSelf: 'flex-start' }}>
                  {state.label}
                </span>

                {job ? (
                  <div className={styles.job}>
                    <div className={styles.jobChips}>
                      <StatusChip status={job.status} />
                      <PriorityChip priority={job.priority} />
                    </div>
                    <p>
                      <strong>{job.patientName}</strong>
                    </p>
                    <p className="muted">{job.pickupAddress}</p>
                  </div>
                ) : (
                  <p className={styles.noJob}>{a.isOnDuty ? 'Ready for the next booking' : 'Not on shift'}</p>
                )}

                <footer className={styles.location}>
                  {a.currentLat !== null && a.currentLng !== null ? (
                    <>
                      <span className="mono">
                        {a.currentLat.toFixed(4)}, {a.currentLng.toFixed(4)}
                      </span>
                      {a.locationUpdatedAt && <span>seen {formatDateTime(a.locationUpdatedAt)}</span>}
                    </>
                  ) : (
                    <span>No location reported</span>
                  )}
                </footer>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
