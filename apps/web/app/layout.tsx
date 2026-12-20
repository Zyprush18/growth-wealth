import type { Metadata, Viewport } from 'next';
import { Inter_Tight, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const interTight = Inter_Tight({ subsets: ['latin'], variable: '--font-inter-tight', display: 'swap' });
const jetbrains = JetBrains_Mono({ subsets: ['latin'], variable: '--font-jetbrains-mono', display: 'swap' });

export const metadata: Metadata = {
  title: 'Growth & Wealth OS',
  description: 'Dashboard keuangan pribadi: alokasi 60/20/10/10, rencana belanja, tracker investasi, dan showcase proyek.',
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#F5F4F0',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${interTight.variable} ${jetbrains.variable}`}>
      <body className="min-h-[100dvh] bg-paper text-ink">{children}</body>
    </html>
  );
}
