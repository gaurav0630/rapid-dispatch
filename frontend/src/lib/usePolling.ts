'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

type State<T> = { data: T | null; error: string | null; lastUpdated: number | null; key: string };

/**
 * Calls `load` now and then every `intervalMs`, as a setTimeout chain: the next call starts
 * after the previous one FINISHES, so a slow API never gets overlapping requests.
 *
 * - A failed call keeps the last good data and sets `error` (screens show a banner, not a blank page).
 * - Changing `key` (e.g. a filter or a date) restarts polling; data loaded for another key is hidden.
 * - `refresh()` loads at once, e.g. right after a button changed something.
 * - `lastUpdated` is read from the clock when data arrives, never during render.
 */
export function usePolling<T>(load: (signal: AbortSignal) => Promise<T>, intervalMs: number, key = '') {
  const loadRef = useRef(load);
  useLayoutEffect(() => {
    loadRef.current = load;
  });

  const [state, setState] = useState<State<T>>({ data: null, error: null, lastUpdated: null, key });

  const fetchOnce = useCallback(async (forKey: string, signal?: AbortSignal) => {
    try {
      const data = await loadRef.current(signal ?? new AbortController().signal);
      if (signal?.aborted) return;
      setState({ data, error: null, lastUpdated: Date.now(), key: forKey });
    } catch (err) {
      if (signal?.aborted) return; // page closed or key changed: not an error
      setState((s) => ({ ...s, error: err instanceof Error ? err.message : String(err) }));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      await fetchOnce(key, controller.signal);
      if (!controller.signal.aborted) timer = setTimeout(tick, intervalMs);
    };
    tick();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [key, intervalMs, fetchOnce]);

  const refresh = useCallback(() => fetchOnce(key), [fetchOnce, key]);

  const current = state.key === key;
  return {
    data: current ? state.data : null,
    error: state.error,
    lastUpdated: current ? state.lastUpdated : null,
    refresh,
  };
}
