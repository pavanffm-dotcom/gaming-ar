import type { Metadata, Viewport } from 'next';
import { Chakra_Petch, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import { FirebaseProvider } from '@/src/components/providers/FirebaseProvider';
import AuthBanner from '@/src/components/ui/AuthBanner';
import './globals.css';

const chakraPetch = Chakra_Petch({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'PulseGrid AR',
  description:
    'Mobile-first Web AR laser tag and drone shooter with squad room pairing, custom gunsmith loadouts, floating combat damage, and battery-saving thermal camera modes.',
  openGraph: {
    title: 'PulseGrid AR',
    description:
      'Mobile-first Web AR laser tag and drone shooter with squad room pairing, custom gunsmith loadouts, floating combat damage, and battery-saving thermal camera modes.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'PulseGrid AR',
    description:
      'Mobile-first Web AR laser tag and drone shooter with squad room pairing, custom gunsmith loadouts, floating combat damage, and battery-saving thermal camera modes.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#090D12',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${chakraPetch.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body
        className="bg-[#090D12] text-[#F1F5F9] font-sans antialiased overflow-x-hidden selection:bg-cyan-500/30 selection:text-cyan-100"
        suppressHydrationWarning
      >
        <FirebaseProvider>
          <AuthBanner />
          {children}
        </FirebaseProvider>
      </body>
    </html>
  );
}
