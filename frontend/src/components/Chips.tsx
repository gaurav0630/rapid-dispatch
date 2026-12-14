import type { BookingStatus, Priority } from '@/lib/api';
import { PRIORITY_CHIP, PRIORITY_LABEL, STATUS_CHIP, STATUS_COLOR, STATUS_LABEL, TYPE_CHIP } from '@/lib/labels';

export function PriorityChip({ priority }: { priority: Priority }) {
  return (
    <span className="chip" style={PRIORITY_CHIP[priority]}>
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

/** Coloured per status. Cancelled has no dot and is struck through, like the design. */
export function StatusChip({ status }: { status: BookingStatus }) {
  const cancelled = status === 'cancelled';
  return (
    <span className="chip" style={{ ...STATUS_CHIP[status], textDecoration: cancelled ? 'line-through' : undefined }}>
      {!cancelled && <span className="dot" style={{ background: STATUS_COLOR[status] }} />}
      {STATUS_LABEL[status]}
    </span>
  );
}

export function TypeChip({ type }: { type: 'ALS' | 'BLS' }) {
  return (
    <span className="chip" style={TYPE_CHIP[type]}>
      {type}
    </span>
  );
}
