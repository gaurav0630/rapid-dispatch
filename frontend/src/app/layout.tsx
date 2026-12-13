import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { AppHeader } from '@/components/AppHeader';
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
        {children}
      </body>
    </html>
  );
}
