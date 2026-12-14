'use client';

import { type ReactNode, createContext, use, useCallback, useEffect, useRef, useState } from 'react';
import { CreateBookingForm } from './CreateBookingForm';
import { Sidebar } from './Sidebar';

type Shell = {
  /** Opens the menu (phones, where it slides in from the left). */
  openMenu: () => void;
  /** Opens the New booking panel, from any page. */
  openCreate: () => void;
  /** Runs `listener` after each booking created from the panel. Returns the unsubscribe. */
  subscribeCreated: (listener: () => void) => () => void;
};

const ShellContext = createContext<Shell | null>(null);

export function useShell(): Shell {
  const shell = use(ShellContext);
  if (!shell) throw new Error('useShell must be used inside <AppShell>');
  return shell;
}

/** Refresh a screen as soon as a booking is created, instead of waiting for its next poll. */
export function useBookingCreated(listener: () => void) {
  const { subscribeCreated } = useShell();
  const listenerRef = useRef(listener);
  useEffect(() => {
    listenerRef.current = listener;
  });
  useEffect(() => subscribeCreated(() => listenerRef.current()), [subscribeCreated]);
}

/**
 * The frame around every page: the menu on the left, the page on the right, and the
 * New booking panel. It owns the state that the menu, the top bar and the pages share.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const listeners = useRef(new Set<() => void>());

  const openMenu = useCallback(() => setMenuOpen(true), []);
  const openCreate = useCallback(() => {
    setMenuOpen(false);
    setCreating(true);
  }, []);
  const subscribeCreated = useCallback((listener: () => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  return (
    <ShellContext value={{ openMenu, openCreate, subscribeCreated }}>
      <div className="shell">
        <Sidebar menuOpen={menuOpen} onCloseMenu={() => setMenuOpen(false)} onNewBooking={openCreate} />
        <div className="shell-content">{children}</div>
        {creating && (
          <CreateBookingForm
            onClose={() => setCreating(false)}
            onCreated={() => {
              setCreating(false);
              listeners.current.forEach((listener) => listener());
            }}
          />
        )}
      </div>
    </ShellContext>
  );
}
