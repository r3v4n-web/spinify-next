import './globals.css';
import { Inter, JetBrains_Mono } from 'next/font/google';

const disp = Inter({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-disp', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '600'], variable: '--font-mono', display: 'swap' });

export const metadata = {
  title: 'Spinify',
  description: 'Mixer DJ dua deck by Revan. M',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0a0d14',
};

export default function RootLayout({ children }) {
  return (
    <html lang="id" className={`${disp.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
