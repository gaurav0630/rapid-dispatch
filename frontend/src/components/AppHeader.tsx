import Link from 'next/link';
import styles from './AppHeader.module.css';

export function AppHeader() {
  return (
    <header className={styles.header}>
      <Link href="/" className={styles.brand}>
        <span className={styles.logo} aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 16 16">
            <path d="M6 1h4v5h5v4h-5v5H6v-5H1V6h5z" fill="#fff" />
          </svg>
        </span>
        <span className={styles.brandName}>RapidDispatch</span>
      </Link>
      <span className="chip">Hyderabad</span>

      {/* No sign-in exists yet, so the avatar is a fixed "dispatcher" badge. */}
      <span className={styles.avatar} title="Dispatcher">
        DS
      </span>
    </header>
  );
}
