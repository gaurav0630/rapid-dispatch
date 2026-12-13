import { DispatcherBoard } from '@/components/DispatcherBoard';

// Server Component shell. The board is a Client Component: it polls the API from the browser.
export default function Home() {
  return <DispatcherBoard />;
}
