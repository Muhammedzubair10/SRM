import type { Metadata, Viewport } from 'next';
import { Instrument_Serif, Outfit } from 'next/font/google';
import './globals.css';
import './srm-skin.css';
import './admin-skin.css';
import { AppProviders } from '@/components/providers/app-providers';
import { getServerEnv } from '@/lib/env';
import { BRAND_NAME } from '@/lib/site';

// Display face: a modern editorial serif for headlines and the wordmark. Body/UI face: a geometric sans with a distinct 'a' and wide caps.
const outfit = Outfit({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-outfit',
  display: 'swap',
});

const instrument = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-instrument',
  display: 'swap',
});

// Fails fast on unsafe configuration (placeholder domain, missing Supabase keys…).
const env = getServerEnv();

export const metadata: Metadata = {
  metadataBase: new URL(env.siteUrl),
  title: { default: BRAND_NAME, template: `%s | ${BRAND_NAME}` },
  applicationName: BRAND_NAME,
  // Staging and development must never be indexed.
  robots: env.isProduction ? { index: true, follow: true } : { index: false, follow: false },
  /**
   * Search Console ownership. Set NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION to the token Google shows in the verification dialog and the meta
   * tag appears on the next deploy; nothing else is needed to claim the property.
   */
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } }
    : {}),
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#F2EDE4' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN" className={`${outfit.variable} ${instrument.variable}`}>
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
