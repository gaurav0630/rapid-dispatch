'use client';

import { useState } from 'react';
import { type Ambulance, listActiveBookings, listAmbulances } from '@/lib/api';
import { nearestArea } from '@/lib/geo';
import { STATUS_LABEL, formatRegistration, shortId } from '@/lib/labels';
import { useIsPhone } from '@/lib/useMediaQuery';
import { usePolling } from '@/lib/usePolling';
import { BookingDetail } from './BookingDetail';
import { TypeChip } from './Chips';
import { CityMap, MapPin } from './CityMap';
import { ChevronRight } from './icons';
import { TopBar } from './TopBar';
import styles from './fleet.module.css';

const POLL_MS = 5000;

type State = 'available' | 'busy' | 'off';
type Filter = 'all' | 'available' | 'busy' | 'als';

/** Availability is derived by the API (on duty + no active booking); this only names it. */
function stateOf(a: Ambulance): State {
  if (!a.isOnDuty) return 'off';
  return a.status === 'available' ? 'available' : 'busy';
}

const STATE_STYLE: Record<State, { label: string; background: string; color: string; marker: string }> = {
  available: { label: 'Available', background: '#ECFDF3', color: '#166534', marker: '#15803D' },
  busy: { label: 'Busy', background: '#F1F2F4', color: '#374151', marker: '#6B7280' },
  off: { label: 'Off duty', background: '#F7F8FA', color: '#8A929E', marker: '#B4BBC5' },
};

async function loadFleet(signal: AbortSignal) {
  const [fleet, active] = await Promise.all([listAmbulances(signal), listActiveBookings(signal)]);
  return { ambulances: fleet.items, bookings: new Map(active.items.map((b) => [b.id, b])) };
}

export function FleetView() {
  const { data, error, lastUpdated, refresh } = usePolling(loadFleet, POLL_MS);
  const isPhone = useIsPhone();
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const ambulances = data?.ambulances ?? [];
  const count = (state: State) => ambulances.filter((a) => stateOf(a) === state).length;
  const als = ambulances.filter((a) => a.type === 'ALS').length;
  const shown = ambulances.filter((a) =>
    filter === 'all' ? true : filter === 'als' ? a.type === 'ALS' : stateOf(a) === filter,
  );

  const summary = (
    <div className={styles.summary}>
      <span className="chip chip-lg" style={{ background: STATE_STYLE.available.background, color: STATE_STYLE.available.color }}>
        <span className={styles.mark} style={{ background: STATE_STYLE.available.marker }} />
        {count('available')} available
      </span>
      <span className="chip chip-lg">
        <span className={styles.mark} style={{ background: STATE_STYLE.busy.marker }} />
        {count('busy')} busy
      </span>
      {count('off') > 0 && <span className="chip chip-lg">{count('off')} off duty</span>}
      <span className="chip chip-lg" style={{ background: '#EFF4FF', color: '#1D4ED8' }}>
        {als} ALS · {ambulances.length - als} BLS
      </span>
    </div>
  );

  const filters: { value: Filter; label: string }[] = [
    { value: 'all', label: `All · ${ambulances.length}` },
    { value: 'available', label: `Available · ${count('available')}` },
    { value: 'busy', label: `Busy · ${count('busy')}` },
    { value: 'als', label: 'ALS only' },
  ];

  return (
    <>
      <TopBar title="Fleet" subtitle={`${ambulances.length} ambulances · updates every ${POLL_MS / 1000}s`} lastUpdated={lastUpdated} error={error} />
      <main className={`page ${styles.page}`}>
        <div className="page-head desktop-only">
          <div>
            <h1>Ambulance fleet</h1>
            <p>
              {ambulances.length} ambulances across Hyderabad · positions update every {POLL_MS / 1000} seconds
            </p>
          </div>
          {data && summary}
        </div>
        {data && <div className="mobile-only">{summary}</div>}

        {error && (
          <div role="alert" className="alert">
            <strong>Could not load the fleet: {error}</strong> Retrying every {POLL_MS / 1000} s.
          </div>
        )}

        <CityMap
          label="Map of ambulance positions"
          height={isPhone ? 220 : 320}
          detailed
          legend={
            <>
              <span>
                <span className="square" style={{ background: STATE_STYLE.available.marker }} /> Available
              </span>
              <span>
                <span className="square" style={{ background: STATE_STYLE.busy.marker }} /> Busy
              </span>
            </>
          }
        >
          {ambulances
            .filter((a) => a.currentLat !== null && a.currentLng !== null)
            .map((a) => (
              <MapPin key={a.id} at={{ lat: a.currentLat!, lng: a.currentLng! }} color={STATE_STYLE[stateOf(a)].marker}>
                {a.registrationNumber.slice(-4)}
              </MapPin>
            ))}
        </CityMap>

        <div className="scroll-row" role="group" aria-label="Filter fleet">
          {filters.map((f) => (
            <button key={f.value} type="button" className="btn" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
              {f.label}
            </button>
          ))}
        </div>

        <div className="swipe-hint">
          <span>Swipe sideways to see every column</span>
          <ChevronRight size={14} />
          <span>ID column stays pinned</span>
        </div>

        <div className="table-wrap">
          {data === null ? (
            !error && <p className={styles.state}>Loading…</p>
          ) : shown.length === 0 ? (
            <p className={styles.state}>No ambulances match this filter.</p>
          ) : (
            <table className="table table-sticky" style={{ minWidth: 980 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: '16%' }}>Vehicle</th>
                  <th scope="col" style={{ width: '10%' }}>Type</th>
                  <th scope="col" style={{ width: '12%' }}>Status</th>
                  <th scope="col" style={{ width: '20%' }}>Near</th>
                  <th scope="col" style={{ width: '20%' }}>Lat, Lng</th>
                  <th scope="col" style={{ width: '22%' }}>Current booking</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((a) => {
                  const state = STATE_STYLE[stateOf(a)];
                  const job = a.activeBookingId ? data.bookings.get(a.activeBookingId) : undefined;
                  const located = a.currentLat !== null && a.currentLng !== null;
                  return (
                    <tr key={a.id}>
                      <th scope="row" className="mono" style={{ fontWeight: 500 }} title={a.callSign}>
                        {formatRegistration(a.registrationNumber)}
                      </th>
                      <td>
                        <TypeChip type={a.type} />
                      </td>
                      <td>
                        <span className="chip" style={{ background: state.background, color: state.color }}>
                          {state.label}
                        </span>
                      </td>
                      <td className={located ? undefined : 'faint'}>
                        {located ? nearestArea({ lat: a.currentLat!, lng: a.currentLng! }) : 'No location reported'}
                      </td>
                      <td className="mono">{located ? `${a.currentLat!.toFixed(4)}, ${a.currentLng!.toFixed(4)}` : '–'}</td>
                      {job ? (
                        <td>
                          <button type="button" className="linkbtn mono" onClick={() => setSelectedId(job.id)}>
                            {shortId(job.id)}
                          </button>{' '}
                          · {STATUS_LABEL[job.status]}
                        </td>
                      ) : (
                        <td className="faint">None</td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </main>

      {selectedId && (
        <BookingDetail key={selectedId} id={selectedId} ambulances={ambulances} onClose={() => setSelectedId(null)} onChanged={refresh} />
      )}
    </>
  );
}
