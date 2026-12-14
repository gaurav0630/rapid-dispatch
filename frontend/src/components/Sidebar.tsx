'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import styles from './Sidebar.module.css';

// Inline 20px line icons (no icon library), drawn in currentColor so they follow the link colour.
const icon = (path: ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {path}
  </svg>
);

const NAV = [
  {
    href: '/',
    label: 'Board',
    icon: icon(
      <>
        <rect x="3" y="4" width="5" height="16" rx="1.5" />
        <rect x="10" y="4" width="5" height="11" rx="1.5" />
        <rect x="17" y="4" width="4" height="7" rx="1.5" />
      </>,
    ),
  },
  {
    href: '/bookings',
    label: 'Bookings',
    icon: icon(<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />),
  },
  {
    href: '/fleet',
    label: 'Fleet',
    icon: icon(
      <>
        <path d="M3 16V7a1 1 0 0 1 1-1h10v10M14 9h4l3 4v3h-7" />
        <circle cx="7.5" cy="17.5" r="1.8" />
        <circle cx="17.5" cy="17.5" r="1.8" />
        <path d="M8.5 9v4M6.5 11h4" />
      </>,
    ),
  },
  {
    href: '/summary',
    label: 'Summary',
    icon: icon(<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />),
  },
];

/** Main navigation. Expanded shows icons and labels; collapsed shows icons only, with the label as a tooltip. */
export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

  return (
    <aside className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''}`}>
      <button
        type="button"
        className={styles.toggle}
        onClick={() => setCollapsed((c) => !c)}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {icon(collapsed ? <path d="M9 6l6 6-6 6" /> : <path d="M15 6l-6 6 6 6" />)}
        <span className={styles.label}>Collapse</span>
      </button>

      <nav aria-label="Main">
        <ul className={styles.list}>
          {NAV.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className={`${styles.link} ${isActive(item.href) ? styles.active : ''}`}
                aria-current={isActive(item.href) ? 'page' : undefined}
                title={collapsed ? item.label : undefined}
              >
                {item.icon}
                <span className={styles.label}>{item.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  );
}
