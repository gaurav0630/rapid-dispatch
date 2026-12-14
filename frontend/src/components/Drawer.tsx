'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import styles from './Drawer.module.css';

type Props = {
  title: string;
  onClose: () => void;
  children: ReactNode;
};

/**
 * A panel that slides in from the right over a dimmed page. Closes on the X button,
 * a click on the dimmed area outside it, or Escape. Render it only while it is open.
 */
export function Drawer({ title, onClose, children }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  // Keep the latest onClose without re-running the effect below on every parent render.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    // Remember what had focus (e.g. the row that opened it) and give it back on close.
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      // A child that already used Escape (an open dropdown closing itself) calls preventDefault:
      // then only that child closes, not the whole drawer.
      if (e.key === 'Escape' && !e.defaultPrevented) onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    // The page behind should not scroll while the drawer is open.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, []);

  return (
    <>
      {/* Clicking anywhere outside the panel closes it. Keyboard users have Escape and the X button. */}
      <div className={styles.backdrop} onClick={onClose} aria-hidden="true" />
      <aside className={styles.drawer} role="dialog" aria-modal="true" aria-label={title}>
        <header className={styles.head}>
          <h2>{title}</h2>
          <button ref={closeRef} type="button" className={styles.close} onClick={onClose} aria-label="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>
        <div className={styles.body}>{children}</div>
      </aside>
    </>
  );
}
