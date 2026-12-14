import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BookingsRoute } from '@/components/BookingsView';

export const metadata: Metadata = { title: 'Bookings' };

// The screen reads ?q= from the URL, so it renders in the browser inside a Suspense boundary.
export default function BookingsPage() {
  return (
    <Suspense fallback={null}>
      <BookingsRoute />
    </Suspense>
  );
}
