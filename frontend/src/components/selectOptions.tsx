import type { AmbulanceType, Priority } from '@/lib/api';
import { PRIORITY_LABEL } from '@/lib/labels';
import type { SelectOption } from './Select';

// Option lists used by more than one dropdown, so every screen shows them the same way.

// Same colours as the left edge of a board card.
const PRIORITY_DOT: Record<Priority, string> = { critical: '#C8102E', high: '#D97706', normal: '#9CA3AF' };

export const PRIORITY_OPTIONS: SelectOption<Priority>[] = (['critical', 'high', 'normal'] as const).map((p) => ({
  value: p,
  label: PRIORITY_LABEL[p],
  leading: <span className="dot" style={{ background: PRIORITY_DOT[p] }} />,
}));

export const AMBULANCE_TYPE_OPTIONS: SelectOption<AmbulanceType>[] = [
  { value: 'BLS', label: 'BLS', description: 'Basic life support' },
  { value: 'ALS', label: 'ALS', description: 'Advanced life support' },
];
