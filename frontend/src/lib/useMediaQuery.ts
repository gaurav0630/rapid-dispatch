'use client';

import { useSyncExternalStore } from 'react';

const PHONE = '(max-width: 759px)';

/**
 * True on phone-width screens (the design's mobile layout). Reads matchMedia through
 * useSyncExternalStore, so it updates on resize; the server render assumes a wide screen.
 */
export function useIsPhone(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(PHONE);
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}
