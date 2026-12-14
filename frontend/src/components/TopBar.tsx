'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { useShell } from './AppShell';
import { MenuIcon, PlusIcon, SearchIcon } from './icons';
import styles from './TopBar.module.css';

type Props = {
  /** Phones show the page title in the bar (wide screens show it as the page's h1). */
  title: string;
  /** Second line under the title on phones. Defaults to the live status. */
  subtitle?: ReactNode;
  /** Time of the page's last successful poll, and its last error, for the live status. */
  lastUpdated: number | null;
  error: string | null;
};

/**
 * The bar above every page. Wide screens: booking search, live status and New booking.
 * Phones: the menu button, the page title and the dispatcher badge.
 */
export function TopBar({ title, subtitle, lastUpdated, error }: Props) {
  const router = useRouter();
  const { openMenu, openCreate } = useShell();
  const [term, setTerm] = useState('');

  function search(e: FormEvent) {
    e.preventDefault();
    const q = term.trim();
    router.push(q ? `/bookings?q=${encodeURIComponent(q)}` : '/bookings');
  }

  return (
    <header className={styles.bar}>
      <button type="button" className={`iconbtn ${styles.menu}`} onClick={openMenu} aria-label="Open menu">
        <MenuIcon />
      </button>
      <div className={styles.title}>
        <span className={styles.titleText}>{title}</span>
        <span className={styles.subtitle}>{subtitle ?? <LiveStatus lastUpdated={lastUpdated} error={error} small />}</span>
      </div>

      <form className={styles.search} role="search" onSubmit={search}>
        <span className={styles.searchIcon}>
          <SearchIcon />
        </span>
        <input
          aria-label="Search bookings"
          placeholder="Search bookings, patients, phones"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </form>

      <div className={styles.right}>
        <LiveStatus lastUpdated={lastUpdated} error={error} />
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <PlusIcon size={18} />
          New booking
        </button>
      </div>

      <span className={styles.avatar} title="Dispatcher (not signed in)">
        DS
      </span>
    </header>
  );
}

/**
 * "Live · refreshed 3s ago". The seconds count up between polls; the clock is read in a
 * timer, never during render.
 */
export function LiveStatus({ lastUpdated, error, small = false }: { lastUpdated: number | null; error: string | null; small?: boolean }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
  }, []);

  const ago = lastUpdated !== null && now !== null ? Math.max(0, Math.round((now - lastUpdated) / 1000)) : null;
  return (
    <span className={`${styles.live} ${small ? styles.liveSmall : ''}`} role="status">
      <span className={styles.liveDot} style={{ background: error ? 'var(--brand)' : 'var(--success)' }} />
      {error ? 'Live updates paused' : ago === null ? 'Live' : `Live · refreshed ${ago}s ago`}
    </span>
  );
}
