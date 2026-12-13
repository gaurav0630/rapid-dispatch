'use client';

import { useState } from 'react';
import { type BookingStatus, type Priority, listAmbulances, listBookings } from '@/lib/api';
import { STATUS_COLOR, STATUS_LABEL, formatDateTime } from '@/lib/labels';
import { usePolling } from '@/lib/usePolling';
import { BookingDetail } from './BookingDetail';
import { PriorityChip, StatusChip, TypeChip } from './Chips';
import { Select } from './Select';
import { PRIORITY_OPTIONS } from './selectOptions';
import styles from './bookings.module.css';

const POLL_MS = 5000;
const PAGE_SIZE = 20;
const STATUSES: BookingStatus[] = ['pending', 'assigned', 'en_route', 'arrived', 'completed', 'cancelled'];
const PRIORITY_FILTER = [{ value: '' as const, label: 'All priorities' }, ...PRIORITY_OPTIONS];

export function BookingsView() {
  const [statuses, setStatuses] = useState<BookingStatus[]>([]); // empty = all
  const [priority, setPriority] = useState<Priority | ''>('');
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const query = { status: statuses, priority: priority ? [priority] : [], limit: PAGE_SIZE, offset: page * PAGE_SIZE };
  const { data, error, refresh } = usePolling(
    async (signal) => {
      const [list, fleet] = await Promise.all([listBookings(query, signal), listAmbulances(signal)]);
      return { ...list, callSigns: new Map(fleet.items.map((a) => [a.id, a.callSign])) };
    },
    POLL_MS,
    JSON.stringify(query),
  );

  function toggleStatus(status: BookingStatus) {
    setStatuses((s) => (s.includes(status) ? s.filter((x) => x !== status) : [...s, status]));
    setPage(0);
  }

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <main className="page page-wide">
      <div className="page-head">
        <div>
          <h1>Bookings</h1>
          <p>Every booking, critical first, then oldest first. Select a row to see its timeline.</p>
        </div>
        <label className="field">
          Priority
          <Select
            className={styles.prioritySelect}
            value={priority}
            onChange={(p) => {
              setPriority(p);
              setPage(0);
            }}
            options={PRIORITY_FILTER}
          />
        </label>
      </div>

      <div className={styles.filters} role="group" aria-label="Filter by status">
        <button
          className={`${styles.filter} ${statuses.length === 0 ? styles.filterOn : ''}`}
          onClick={() => {
            setStatuses([]);
            setPage(0);
          }}
        >
          All statuses
        </button>
        {STATUSES.map((status) => (
          <button
            key={status}
            className={`${styles.filter} ${statuses.includes(status) ? styles.filterOn : ''}`}
            aria-pressed={statuses.includes(status)}
            onClick={() => toggleStatus(status)}
          >
            <span className="dot" style={{ background: STATUS_COLOR[status] }} />
            {STATUS_LABEL[status]}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="alert">
          <strong>Could not load bookings: {error}</strong> Retrying every {POLL_MS / 1000} s.
        </div>
      )}

      <div className={styles.layout}>
        <section className="panel" style={{ padding: '8px 12px' }}>
          {data === null ? (
            !error && <p className={styles.state}>Loading…</p>
          ) : data.items.length === 0 ? (
            <p className={styles.state}>No bookings match these filters.</p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={`table ${styles.table}`}>
                <thead>
                  <tr>
                    <th scope="col">Created</th>
                    <th scope="col">Patient</th>
                    <th scope="col">Pickup</th>
                    <th scope="col">Priority</th>
                    <th scope="col">Status</th>
                    <th scope="col">Type</th>
                    <th scope="col">Ambulance</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((b) => (
                    <tr
                      key={b.id}
                      className={b.id === selectedId ? styles.selected : undefined}
                      onClick={() => setSelectedId(b.id)}
                    >
                      <td className="mono">{formatDateTime(b.createdAt)}</td>
                      <td>
                        {/* A real button, so keyboard users can open the detail too. */}
                        <button className={styles.rowLink} onClick={() => setSelectedId(b.id)}>
                          {b.patientName}
                        </button>
                      </td>
                      <td className={styles.address}>{b.pickupAddress}</td>
                      <td>
                        <PriorityChip priority={b.priority} />
                      </td>
                      <td>
                        <StatusChip status={b.status} />
                      </td>
                      <td>
                        <TypeChip type={b.requestedType} />
                      </td>
                      <td className="mono">{b.ambulanceId ? (data.callSigns.get(b.ambulanceId) ?? '–') : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <footer className={styles.pager}>
            <span className="muted">
              {total === 0 ? '0 bookings' : `${page * PAGE_SIZE + 1}–${Math.min(total, (page + 1) * PAGE_SIZE)} of ${total}`}
            </span>
            <button className="btn" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              Previous
            </button>
            <button className="btn" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
              Next
            </button>
          </footer>
        </section>

        {selectedId && (
          <BookingDetail
            key={selectedId}
            id={selectedId}
            callSigns={data?.callSigns ?? new Map()}
            onClose={() => setSelectedId(null)}
            onChanged={refresh}
          />
        )}
      </div>
    </main>
  );
}
