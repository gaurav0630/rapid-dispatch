import type { BookingStatus, Priority } from '@/lib/api';
import { PRIORITY_CHIP, PRIORITY_LABEL, STATUS_COLOR, STATUS_LABEL } from '@/lib/labels';

export function PriorityChip({ priority }: { priority: Priority }) {
  return (
    <span className="chip" style={PRIORITY_CHIP[priority]}>
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

export function StatusChip({ status }: { status: BookingStatus }) {
  return (
    <span className="chip">
      <span className="dot" style={{ background: STATUS_COLOR[status] }} />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function TypeChip({ type }: { type: 'ALS' | 'BLS' }) {
  return (
    <span className="chip" style={type === 'ALS' ? { background: '#E0ECFF', color: '#1E40AF' } : undefined}>
      {type}
    </span>
  );
}
