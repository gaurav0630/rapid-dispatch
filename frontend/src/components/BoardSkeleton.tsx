import { ACTIVE_STATUSES } from '@/lib/api';
import { STATUS_COLOR, STATUS_LABEL } from '@/lib/labels';
import styles from './board.module.css';

// How many placeholder cards each column shows while the first poll is in flight.
const CARDS_PER_COLUMN = [2, 1, 1, 1];

/** A KPI number placeholder while loading; a dash if loading failed. */
export function KpiSkeleton({ loading }: { loading: boolean }) {
  if (!loading) return '–';
  return <span className={`skeleton ${styles.kpiSkeleton}`} aria-hidden="true" />;
}

/**
 * The board's shape before the first data arrives: the real column headers (the statuses
 * are known up front) with grey placeholder cards, so nothing jumps when the data lands.
 */
export function BoardSkeleton() {
  return (
    <div className={styles.scroller} aria-busy="true" aria-label="Loading bookings">
      <div className={styles.columns}>
        {ACTIVE_STATUSES.map((status, i) => (
          <section key={status} className={styles.column} aria-hidden="true">
            <h2 className={styles.columnHead}>
              <span className={styles.columnDot} style={{ background: STATUS_COLOR[status] }} />
              <span className={styles.columnName}>{STATUS_LABEL[status]}</span>
            </h2>
            {Array.from({ length: CARDS_PER_COLUMN[i] ?? 1 }, (_, n) => (
              <div key={n} className="card">
                <div className={styles.cardTop}>
                  <span className="skeleton" style={{ width: 64, height: 22, borderRadius: 999 }} />
                  <span className="skeleton" style={{ width: 60, height: 14 }} />
                  <span className="skeleton" style={{ width: 44, height: 14, marginLeft: 'auto' }} />
                </div>
                <span className="skeleton" style={{ width: '60%', height: 18 }} />
                <span className="skeleton" style={{ width: '90%', height: 14 }} />
                <span className="skeleton" style={{ width: '100%', height: 44, borderRadius: 8, marginTop: 4 }} />
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
