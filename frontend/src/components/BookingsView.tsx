'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { type Booking, type BookingStatus, type Priority, listAmbulances, listBookings } from '@/lib/api';
import { PRIORITY_LABEL, STATUS_LABEL, formatRegistration, formatTime, shortId } from '@/lib/labels';
import { usePolling } from '@/lib/usePolling';
import { useBookingCreated } from './AppShell';
import { BookingDetail } from './BookingDetail';
import { PriorityChip, StatusChip } from './Chips';
import { ChevronRight } from './icons';
import { Pagination } from './Pagination';
import { Select } from './Select';
import { TopBar } from './TopBar';
import styles from './bookings.module.css';

const POLL_MS = 5000;
const PAGE_SIZES = [10, 25, 50] as const;
// With a search term, this many bookings are loaded and searched in the browser:
// the API has no text search yet.
const SEARCH_LIMIT = 100;
const STATUSES: BookingStatus[] = ['requested', 'assigned', 'en_route', 'at_pickup', 'to_hospital', 'completed', 'cancelled'];
const STATUS_FILTER = [{ value: '' as const, label: 'All statuses' }, ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))];
const PRIORITY_FILTER = [
  { value: '' as const, label: 'All priorities' },
  ...(['critical', 'urgent', 'normal'] as const).map((p) => ({ value: p, label: PRIORITY_LABEL[p] })),
];

/** Patient name, phone digits or booking number ("RD-3F2A9C" or the start of the id). */
function matches(b: Booking, term: string): boolean {
  const t = term.trim().toLowerCase();
  const digits = t.replace(/\D/g, '');
  const id = t.replace(/^rd-?/, '');
  return (
    b.patientName.toLowerCase().includes(t) ||
    (digits.length >= 3 && b.callerPhone.replace(/\D/g, '').includes(digits)) ||
    (id.length >= 2 && b.id.toLowerCase().startsWith(id))
  );
}

/** Reads ?q= (set by the top bar's search) and starts the screen with it. */
export function BookingsRoute() {
  const q = useSearchParams().get('q') ?? '';
  return <BookingsView key={q} initialSearch={q} />;
}

function BookingsView({ initialSearch }: { initialSearch: string }) {
  const [search, setSearch] = useState(initialSearch);
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const [priority, setPriority] = useState<Priority | ''>('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[0]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const searching = search.trim() !== '';
  const query = {
    status: status ? [status] : [],
    priority: priority ? [priority] : [],
    // Searching: load the first SEARCH_LIMIT and page through the matches here.
    limit: searching ? SEARCH_LIMIT : pageSize,
    offset: searching ? 0 : page * pageSize,
  };
  const { data, error, lastUpdated, refresh } = usePolling(
    async (signal) => {
      const [list, fleet] = await Promise.all([listBookings(query, signal), listAmbulances(signal)]);
      return { ...list, ambulances: fleet.items };
    },
    POLL_MS,
    JSON.stringify(query),
  );
  useBookingCreated(refresh);

  const matched = data && searching ? data.items.filter((b) => matches(b, search)) : null;
  const rows = matched ? matched.slice(page * pageSize, (page + 1) * pageSize) : (data?.items ?? []);
  const total = matched ? matched.length : (data?.total ?? 0);
  const ambulances = data?.ambulances ?? [];
  const byId = new Map(ambulances.map((a) => [a.id, a]));

  // Any filter change goes back to page 1.
  const update = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPage(0);
  };
  const clearAll = () => {
    setSearch('');
    setStatus('');
    setPriority('');
    setPage(0);
  };

  const apiQuery = new URLSearchParams();
  if (status) apiQuery.set('status', status);
  if (priority) apiQuery.set('priority', priority);
  apiQuery.set('limit', String(query.limit));
  apiQuery.set('offset', String(query.offset));
  const active = [
    searching && { key: 'q', label: `Search: “${search.trim()}”`, clear: () => update(setSearch)('') },
    status && { key: 'status', label: `Status: ${STATUS_LABEL[status]}`, clear: () => update(setStatus)('') },
    priority && { key: 'priority', label: `Priority: ${PRIORITY_LABEL[priority]}`, clear: () => update(setPriority)('') },
  ].filter((f) => f !== false && f !== '');

  return (
    <>
      <TopBar
        title="Bookings"
        subtitle={data ? `${total} booking${total === 1 ? '' : 's'}${priority ? ` · ${PRIORITY_LABEL[priority].toLowerCase()}` : ''}` : 'Loading…'}
        lastUpdated={lastUpdated}
        error={error}
      />
      <main className={`page ${styles.page}`}>
        <div className="page-head desktop-only">
          <div>
            <h1>All bookings</h1>
            <p>Every booking, including completed and cancelled trips. Critical first, then oldest first.</p>
          </div>
        </div>

        <div className={styles.filters}>
          <label className={`filter-field ${styles.search}`}>
            <span className="desktop-only">Search</span>
            <input
              value={search}
              onChange={(e) => update(setSearch)(e.target.value)}
              placeholder="Patient name, phone or booking ID"
              aria-label="Search bookings"
            />
          </label>
          <label className={`filter-field ${styles.status}`}>
            Status
            <Select value={status} onChange={update(setStatus)} options={STATUS_FILTER} />
          </label>
          <label className={`filter-field ${styles.priority}`}>
            Priority
            <Select value={priority} onChange={update(setPriority)} options={PRIORITY_FILTER} />
          </label>
          <button type="button" className="btn desktop-only" onClick={clearAll}>
            Clear filters
          </button>
        </div>

        {active.length > 0 && (
          <div className={styles.active}>
            <span className="desktop-only">Active filters:</span>
            {active.map((f) => (
              <button key={f.key} type="button" className={`chip ${styles.activeChip}`} onClick={f.clear} aria-label={`Remove ${f.label}`}>
                {f.label} <span aria-hidden="true">×</span>
              </button>
            ))}
            <span className="mono desktop-only">GET /bookings?{apiQuery.toString()}</span>
            <button type="button" className="linkbtn mobile-only" onClick={clearAll}>
              Clear all
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="alert">
            <strong>Could not load bookings: {error}</strong> Retrying every {POLL_MS / 1000} s.
          </div>
        )}
        {searching && data && data.total > SEARCH_LIMIT && (
          <p className="stat-note">
            Searching the first {SEARCH_LIMIT} of {data.total} bookings. Add a status or priority filter to narrow it down.
          </p>
        )}

        <div className="swipe-hint">
          <span>Swipe sideways to see every column</span>
          <ChevronRight size={14} />
          <span>ID column stays pinned</span>
        </div>

        <div className="table-card">
          <div className="table-card-scroll">
          {data === null ? (
            !error && <p className={styles.state}>Loading…</p>
          ) : rows.length === 0 ? (
            <p className={styles.state}>No bookings match these filters.</p>
          ) : (
            <table className="table table-sticky" style={{ minWidth: 980 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: '11%' }}>Booking</th>
                  <th scope="col" style={{ width: '16%' }}>Patient</th>
                  <th scope="col" style={{ width: '9%' }}>Priority</th>
                  <th scope="col" style={{ width: '12%' }}>Status</th>
                  <th scope="col" style={{ width: '22%' }}>Pickup → hospital</th>
                  <th scope="col" style={{ width: '14%' }}>Ambulance</th>
                  <th scope="col" style={{ width: '8%' }}>Created</th>
                  <th scope="col" className="num" style={{ width: '8%' }}>Updated</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => {
                  const ambulance = b.ambulanceId ? byId.get(b.ambulanceId) : undefined;
                  return (
                    <tr key={b.id} className={b.id === selectedId ? styles.selected : undefined}>
                      <th scope="row" style={{ fontWeight: 500 }}>
                        {/* A real button, so keyboard users can open the detail too. */}
                        <button type="button" className="linkbtn mono" onClick={() => setSelectedId(b.id)}>
                          {shortId(b.id)}
                        </button>
                      </th>
                      <td>{b.patientName}</td>
                      <td>
                        <PriorityChip priority={b.priority} />
                      </td>
                      <td>
                        <StatusChip status={b.status} />
                      </td>
                      <td className={styles.address} title={`${b.pickupAddress} → ${b.destinationHospital}`}>
                        {b.pickupAddress}
                        <div className="faint">→ {b.destinationHospital}</div>
                      </td>
                      {ambulance ? (
                        <td className="mono">{formatRegistration(ambulance.registrationNumber)}</td>
                      ) : (
                        <td className="faint">{b.status === 'cancelled' ? 'None sent' : 'Not assigned'}</td>
                      )}
                      <td className="mono">{formatTime(b.createdAt)}</td>
                      <td className="mono num">{formatTime(b.updatedAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          </div>

          {/* Pagination is the table's footer: inside the card, outside the sideways scroll. */}
          {rows.length > 0 && (
            <div className="table-card-footer">
              <Pagination
                page={page}
                pageSize={pageSize}
                total={total}
                onChange={setPage}
                noun="bookings"
                pageSizes={PAGE_SIZES}
                onPageSizeChange={update(setPageSize)}
              />
            </div>
          )}
        </div>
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
