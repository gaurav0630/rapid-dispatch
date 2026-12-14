'use client';

import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import styles from './Select.module.css';

export type SelectOption<V extends string> = {
  value: V;
  label: string;
  description?: string; // second, muted line in the list (not shown on the closed button)
  leading?: ReactNode; // e.g. a coloured dot, shown on the button and in the list
};

type Props<V extends string> = {
  value: V;
  onChange: (value: V) => void;
  options: readonly SelectOption<V>[];
  disabled?: boolean;
  /** Only needed when no <label> wraps the Select. */
  'aria-label'?: string;
  className?: string;
  /** Where the list opens. 'top' for selects near the bottom of the page, e.g. a table footer. */
  placement?: 'bottom' | 'top';
};

/**
 * A themed dropdown that behaves like a native <select> (WAI-ARIA "select-only combobox"):
 * - mouse: click to open, click an option to pick it, click outside to close
 * - keyboard on the button: ↓ ↑ Enter Space open the list
 * - keyboard in the list: ↓ ↑ Home End move, Enter/Space pick, Esc closes, Tab leaves,
 *   typing a letter jumps to the next option starting with it
 * It is controlled: the parent owns `value`, exactly like a native select's value/onChange.
 */
export function Select<V extends string>({
  value,
  onChange,
  options,
  disabled,
  className,
  placement = 'bottom',
  ...aria
}: Props<V>) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0); // highlighted option while the list is open

  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));
  const selected = options[selectedIndex];

  // Close when the user clicks anywhere outside this component.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  // When the list opens, move focus into it and keep the highlighted option in view.
  useEffect(() => {
    if (!open) return;
    listRef.current?.focus();
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  function openList() {
    if (disabled) return;
    setActive(selectedIndex);
    setOpen(true);
  }

  function close(refocus: boolean) {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  }

  function pick(index: number) {
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
    close(true);
  }

  function onButtonKeyDown(e: KeyboardEvent) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      openList();
    }
  }

  function onListKeyDown(e: KeyboardEvent) {
    const last = options.length - 1;
    const moves: Record<string, () => number> = {
      ArrowDown: () => Math.min(last, active + 1),
      ArrowUp: () => Math.max(0, active - 1),
      Home: () => 0,
      End: () => last,
    };
    if (moves[e.key]) {
      e.preventDefault();
      setActive(moves[e.key]!());
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick(active);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'Tab') {
      close(false); // let focus move on naturally
    } else if (e.key.length === 1 && /\S/.test(e.key)) {
      // Type-ahead: next option (after the highlighted one) starting with this letter.
      const letter = e.key.toLowerCase();
      for (let step = 1; step <= options.length; step++) {
        const i = (active + step) % options.length;
        if (options[i]!.label.toLowerCase().startsWith(letter)) {
          setActive(i);
          break;
        }
      }
    }
  }

  return (
    <div ref={rootRef} className={`${styles.root} ${className ?? ''}`}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.trigger}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={aria['aria-label']}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={onButtonKeyDown}
      >
        {selected?.leading}
        <span className={styles.value}>{selected?.label}</span>
        <svg className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`} width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <ul
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          tabIndex={-1}
          className={`${styles.list} ${placement === 'top' ? styles.listUp : ''}`}
          aria-activedescendant={`${id}-opt-${active}`}
          onKeyDown={onListKeyDown}
        >
          {options.map((option, i) => (
            <li
              key={option.value}
              id={`${id}-opt-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === selectedIndex}
              className={`${styles.option} ${i === active ? styles.active : ''}`}
              onMouseEnter={() => setActive(i)}
              onClick={(e) => {
                // The Select usually sits inside a <label>. Without this, the click would also
                // "activate" the label, which clicks the button and reopens the list.
                e.preventDefault();
                pick(i);
              }}
            >
              {option.leading}
              <span className={styles.optionText}>
                <span>{option.label}</span>
                {option.description && <span className={styles.description}>{option.description}</span>}
              </span>
              {i === selectedIndex && (
                <svg className={styles.check} width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="m3 7.5 2.5 2.5L11 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
