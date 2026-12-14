'use client';

import type { MouseEvent, ReactNode } from 'react';
import { type LatLng, fromMapPercent, toMapPercent } from '@/lib/geo';
import styles from './CityMap.module.css';

const HUSSAIN_SAGAR = toMapPercent({ lat: 17.4239, lng: 78.4738 });

type Props = {
  label: string; // describes the map for screen readers
  height: number;
  detailed?: boolean; // the lake and the ring road, for the big fleet map
  onPick?: (point: LatLng) => void; // makes the map clickable, e.g. to set the pickup
  children: ReactNode; // MapPin / MapSquare markers
  legend?: ReactNode;
};

/**
 * A drawn sketch of Hyderabad (no map library or tiles): a grid, two main roads and,
 * when detailed, Hussain Sagar and the ring road. Markers are placed from real
 * coordinates with toMapPercent, so their positions relative to each other are right.
 */
export function CityMap({ label, height, detailed = false, onPick, children, legend }: Props) {
  function pick(e: MouseEvent<HTMLDivElement>) {
    if (!onPick) return;
    const rect = e.currentTarget.getBoundingClientRect();
    onPick(fromMapPercent(((e.clientX - rect.left) / rect.width) * 100, ((e.clientY - rect.top) / rect.height) * 100));
  }

  return (
    <div
      role="img"
      aria-label={label}
      className={`${styles.map} ${onPick ? styles.clickable : ''}`}
      style={{ height }}
      onClick={pick}
    >
      <div className={`${styles.grid} ${detailed ? styles.gridLarge : ''}`} />
      <div className={styles.roadA} />
      <div className={styles.roadB} />
      {detailed && (
        <>
          <div className={styles.lake} style={{ left: `${HUSSAIN_SAGAR.left}%`, top: `${HUSSAIN_SAGAR.top}%` }} />
          <span className={styles.lakeName} style={{ left: `${HUSSAIN_SAGAR.left}%`, top: `${HUSSAIN_SAGAR.top}%` }}>
            Hussain Sagar
          </span>
          <div className={styles.ring} />
        </>
      )}
      {children}
      {legend && <div className={styles.legend}>{legend}</div>}
    </div>
  );
}

/** A labelled marker, e.g. an ambulance on the fleet map. */
export function MapPin({ at, color, children }: { at: LatLng; color: string; children: ReactNode }) {
  const { left, top } = toMapPercent(at);
  return (
    <span className={styles.pin} style={{ left: `${left}%`, top: `${top}%` }}>
      <span className="square" style={{ background: color }} />
      {children}
    </span>
  );
}

/** A small square, e.g. a free ambulance on the New booking map. */
export function MapSquare({ at, color }: { at: LatLng; color: string }) {
  const { left, top } = toMapPercent(at);
  return <span className={styles.square} style={{ left: `${left}%`, top: `${top}%`, background: color }} />;
}

/** The red pickup pin with its address above it. */
export function PickupPin({ at, label }: { at: LatLng; label: string }) {
  const { left, top } = toMapPercent(at);
  return (
    <span className={styles.pickup} style={{ left: `${left}%`, top: `${top}%` }}>
      <span className={styles.pickupLabel}>{label}</span>
      <span className={styles.pickupDot} />
    </span>
  );
}
