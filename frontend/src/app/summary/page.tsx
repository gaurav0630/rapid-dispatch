import type { Metadata } from 'next';
import { DailySummaryView } from '@/components/DailySummaryView';

export const metadata: Metadata = { title: 'Daily summary' };

export default function SummaryPage() {
  return <DailySummaryView />;
}
