'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './AppHeader.module.css';

const NAV = [
  { href: '/', label: 'Board' },
  { href: '/bookings', label: 'Bookings' },
  { href: '/fleet', label: 'Fleet' },
  { href: '/summary', label: 'Summary' },
] as const;

export function AppHeader() {
  const pathname = usePathname();
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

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

      <nav className={styles.nav} aria-label="Main">
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`${styles.navLink} ${isActive(item.href) ? styles.active : ''}`}
            aria-current={isActive(item.href) ? 'page' : undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {/* No sign-in exists yet, so the avatar is a fixed "dispatcher" badge. */}
      <span className={styles.avatar} title="Dispatcher">
        DS
      </span>
    </header>
  );
}
