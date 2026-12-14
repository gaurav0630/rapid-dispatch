import { ACTIVE_STATUSES } from '@/lib/api';
import { STATUS_COLOR, STATUS_LABEL } from '@/lib/labels';
import styles from './board.module.css';

// How many placeholder cards each column shows while the first poll is in flight.
const CARDS_PER_COLUMN = [2, 1, 1, 1];

/** A KPI number placeholder while loading; a dash if loading failed. */
export function KpiSkeleton({ loading, dark = false }: { loading: boolean; dark?: boolean }) {
  if (!loading) return '–';
  return <span className={`skeleton ${dark ? 'skeleton-dark' : ''} ${styles.kpiSkeleton}`} aria-hidden="true" />;
}

/**
 * The board's shape before the first data arrives: the real column headers (the statuses
 * are known up front) with grey placeholder cards, so nothing jumps when the data lands.
 */
export function BoardSkeleton() {
  return (
    <div className={styles.columns} aria-busy="true" aria-label="Loading bookings">
      {ACTIVE_STATUSES.map((status, i) => (
        <section key={status} className={styles.column} aria-hidden="true">
          <h2 className={styles.columnHead}>
            <span className="dot" style={{ background: STATUS_COLOR[status] }} />
            {STATUS_LABEL[status]}
          </h2>
          {Array.from({ length: CARDS_PER_COLUMN[i] ?? 1 }, (_, n) => (
            <div key={n} className={`${styles.card} ${styles.cardSkeleton}`}>
              <div className={styles.cardHeader}>
                <span className="skeleton" style={{ width: 64, height: 20, borderRadius: 999 }} />
                <span className="skeleton" style={{ width: 40, height: 14, marginLeft: 'auto' }} />
              </div>
              <span className="skeleton" style={{ width: '70%', height: 16 }} />
              <span className="skeleton" style={{ width: '90%', height: 12 }} />
              <span className="skeleton" style={{ width: '50%', height: 12 }} />
              <span className="skeleton" style={{ width: '100%', height: 34, borderRadius: 8 }} />
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
