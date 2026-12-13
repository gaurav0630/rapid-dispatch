import type { Metadata } from 'next';
import { DispatcherBoard } from '@/components/DispatcherBoard';

export const metadata: Metadata = { title: 'Dispatcher board' };

// Server Component shell. The board is a Client Component: it polls the API from the browser.
export default function Home() {
  return <DispatcherBoard />;
}
