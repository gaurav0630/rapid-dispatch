'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { listActiveBookings, listAmbulances } from '@/lib/api';
import { usePolling } from '@/lib/usePolling';
import { AmbulanceIcon, BoardIcon, ChartIcon, CloseIcon, ListIcon, LogoMark, PanelIcon, PlusIcon } from './icons';
import styles from './Sidebar.module.css';

const COUNTS_POLL_MS = 10_000;

async function loadCounts(signal: AbortSignal) {
  const [active, fleet] = await Promise.all([listActiveBookings(signal), listAmbulances(signal)]);
  return { active: active.total, free: fleet.items.filter((a) => a.status === 'available').length };
}

type Props = {
  menuOpen: boolean; // phones only: the menu slides in over the page
  onCloseMenu: () => void;
  onNewBooking: () => void;
};

/**
 * The dark main menu. Wide screens: always shown, and "Collapse menu" shrinks it to icons
 * (labels become tooltips). Phones: hidden until the top bar's menu button opens it.
 */
export function Sidebar({ menuOpen, onCloseMenu, onNewBooking }: Props) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const { data: counts } = usePolling(loadCounts, COUNTS_POLL_MS);
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

  const nav = [
    { href: '/', label: 'Board', icon: <BoardIcon />, count: counts ? String(counts.active) : null },
    { href: '/bookings', label: 'Bookings', icon: <ListIcon />, count: null },
    { href: '/fleet', label: 'Fleet', icon: <AmbulanceIcon />, count: counts ? `${counts.free} free` : null },
    { href: '/summary', label: 'Summary', icon: <ChartIcon />, count: null },
  ];

  // Phones: Escape closes the open menu.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCloseMenu();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen, onCloseMenu]);

  return (
    <>
      {menuOpen && <div className={styles.backdrop} onClick={onCloseMenu} aria-hidden="true" />}
      <aside
        aria-label="Main menu"
        className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''} ${menuOpen ? styles.open : ''}`}
      >
        <div className={styles.brand}>
          <span className={styles.logo}>
            <LogoMark />
          </span>
          <div className={styles.label}>
            <div className={styles.brandName}>RapidDispatch</div>
            <div className={styles.brandSub}>Hyderabad control room</div>
          </div>
          <button type="button" className={`iconbtn ${styles.close}`} onClick={onCloseMenu} aria-label="Close menu">
            <CloseIcon />
          </button>
        </div>

        <button type="button" className={`${styles.navi} ${styles.newBooking}`} onClick={onNewBooking} title={collapsed ? 'New booking' : undefined}>
          <PlusIcon />
          <span className={styles.label}>New booking</span>
        </button>

        <nav className={styles.nav} aria-label="Main">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={onCloseMenu}
              className={`${styles.navi} ${isActive(item.href) ? styles.active : ''}`}
              aria-current={isActive(item.href) ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
            >
              {item.icon}
              <span className={styles.label}>{item.label}</span>
              {item.count && <span className={`mono ${styles.count} ${styles.label}`}>{item.count}</span>}
            </Link>
          ))}
        </nav>

        <div className={styles.foot}>
          {/* No sign-in exists yet, so this is a fixed "dispatcher" badge, not a real user. */}
          <div className={styles.user}>
            <span className={styles.avatar}>DS</span>
            <div className={styles.label}>
              <div className={styles.userName}>Dispatcher</div>
              <div className={styles.brandSub}>Not signed in</div>
            </div>
          </div>
          <button
            type="button"
            className={`${styles.navi} ${styles.collapseBtn}`}
            onClick={() => setCollapsed((c) => !c)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand menu' : 'Collapse menu'}
            title={collapsed ? 'Expand menu' : undefined}
          >
            <PanelIcon />
            <span className={styles.label}>Collapse menu</span>
          </button>
        </div>
      </aside>
    </>
  );
}
