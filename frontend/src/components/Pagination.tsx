import { pageItems } from '@/lib/pagination';
import { Select } from './Select';
import styles from './Pagination.module.css';

type Props = {
  page: number; // 0-based, like the API's offset maths
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
  noun?: string; // what is being counted, e.g. "bookings"
  /** Offer a "10 per page" picker with these sizes. */
  pageSizes?: readonly number[];
  onPageSizeChange?: (size: number) => void;
};

/** Table footer: "Page 2 of 10" on the left; Previous 1 2 3 … 10 Next and the page size on the right. */
export function Pagination({ page, pageSize, total, onChange, noun = 'items', pageSizes, onPageSizeChange }: Props) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pageCount - 1) + 1; // 1-based, for people
  const from = total === 0 ? 0 : (current - 1) * pageSize + 1;
  const to = Math.min(total, current * pageSize);

  return (
    <footer className={styles.pager}>
      <p className={styles.summary}>
        <span className="desktop-only">
          Page <strong>{current}</strong> of <strong>{pageCount}</strong>
        </span>
        {/* <span className="muted">
          {total === 0 ? `No ${noun}` : `Showing ${from}–${to} of ${total} ${noun}`}
        </span> */}
        {/* Phones have room for the range only. */}
        <span className="mobile-only">{total === 0 ? `No ${noun}` : `${from} to ${to} of ${total}`}</span>
      </p>

      <nav aria-label="Pages" className={styles.nav}>
        <button type="button" className="btn" disabled={current === 1} onClick={() => onChange(current - 2)}>
          Previous
        </button>
        {pageItems(current, pageCount).map((item, i) =>
          item === 'gap' ? (
            <span key={`gap-${i}`} className={`${styles.gap} desktop-only`} aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              className={`btn desktop-only ${styles.number} ${item === current ? styles.current : ''}`}
              aria-current={item === current ? 'page' : undefined}
              aria-label={`Page ${item}`}
              onClick={() => item !== current && onChange(item - 1)}
            >
              {item}
            </button>
          ),
        )}
        <button type="button" className="btn" disabled={current === pageCount} onClick={() => onChange(current)}>
          Next
        </button>
        {pageSizes && onPageSizeChange && (
          <div className={`${styles.size} desktop-only`}>
            <Select
              aria-label="Rows per page"
              placement="top" // in the table footer: opening downward would run off the page
              value={String(pageSize)}
              onChange={(v) => onPageSizeChange(Number(v))}
              options={pageSizes.map((n) => ({ value: String(n), label: `${n} per page` }))}
            />
          </div>
        )}
      </nav>
    </footer>
  );
}
