import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { AppHeader } from '@/components/AppHeader';
import { Sidebar } from '@/components/Sidebar';
// SweetAlert2's base styles first, so the toast theme in globals.css overrides them.
import 'sweetalert2/dist/sweetalert2.min.css';
import './globals.css';

// next/font downloads the fonts at build time and serves them from this app (no new library).
const inter = Inter({ variable: '--font-inter', subsets: ['latin'] });
const jetbrainsMono = JetBrains_Mono({ variable: '--font-jetbrains-mono', subsets: ['latin'], weight: '500' });

export const metadata: Metadata = {
  title: { default: 'RapidDispatch', template: '%s · RapidDispatch' },
  description: 'Ambulance booking and dispatch for Hyderabad',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body>
        <AppHeader />
        {/* Sidebar on the left, the page on the right. Each page renders its own <main>. */}
        <div className="shell">
          <Sidebar />
          <div className="shell-content">{children}</div>
        </div>
      </body>
    </html>
  );
}
