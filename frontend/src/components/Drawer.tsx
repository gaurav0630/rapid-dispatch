'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import { BackIcon, CloseIcon } from './icons';
import styles from './Drawer.module.css';

type Props = {
  label: string; // what screen readers announce, e.g. "New booking"
  head: ReactNode; // header content on wide screens, left of the X
  mobileHead?: ReactNode; // header content on phones, right of the close button (default: head)
  mobileClose?: 'close' | 'back'; // phones: an X, or a back arrow for a detail screen
  footer?: ReactNode; // action buttons, pinned to the bottom
  footerClassName?: string;
  bodyClassName?: string;
  onClose: () => void;
  children: ReactNode;
};

/**
 * The right-hand panel. Wide screens (1200px+): it sits beside the page, which narrows to
 * make room. Medium screens: it covers the page over a dimmed backdrop. Phones: full screen.
 * Closes on the X, a click outside it, or Escape. Render it only while it is open.
 */
export function Drawer({ label, head, mobileHead, mobileClose = 'close', footer, footerClassName, bodyClassName, onClose, children }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  // Keep the latest onClose without re-running the effect below on every parent render.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    // Remember what had focus (e.g. the card that opened it) and give it back on close.
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      // A child that already used Escape (an open dropdown closing itself) calls preventDefault:
      // then only that child closes, not the whole panel.
      if (e.key === 'Escape' && !e.defaultPrevented) onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus();
    };
  }, []);

  return (
    <>
      {/* A click anywhere outside the panel closes it. Keyboard users have Escape and the X. */}
      <div className={styles.backdrop} onClick={onClose} aria-hidden="true" />
      <aside className={`drawer-open ${styles.drawer}`} role="dialog" aria-modal="true" aria-label={label}>
        <header className={styles.head}>
          <div className={`${styles.headContent} ${mobileHead ? 'desktop-only' : ''}`}>{head}</div>
          {mobileHead && <div className={`${styles.headContent} mobile-only`}>{mobileHead}</div>}
          <button ref={closeRef} type="button" className={`iconbtn ${styles.close}`} onClick={onClose} aria-label="Close panel">
            {mobileClose === 'back' ? (
              <>
                <span className="desktop-only" style={{ display: 'flex' }}>
                  <CloseIcon />
                </span>
                <span className="mobile-only" style={{ display: 'flex' }}>
                  <BackIcon />
                </span>
              </>
            ) : (
              <CloseIcon />
            )}
          </button>
        </header>
        <div className={`${styles.body} ${bodyClassName ?? ''}`}>{children}</div>
        {footer && <footer className={`${styles.footer} ${footerClassName ?? ''}`}>{footer}</footer>}
      </aside>
    </>
  );
}
