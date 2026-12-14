import type { AmbulanceType } from '@/lib/api';
import type { SelectOption } from './Select';

// Option lists used by more than one dropdown, so every screen shows them the same way.

export const AMBULANCE_TYPE_OPTIONS: SelectOption<AmbulanceType>[] = [
  { value: 'BLS', label: 'BLS', description: 'Basic life support' },
  { value: 'ALS', label: 'ALS', description: 'Advanced life support' },
];
