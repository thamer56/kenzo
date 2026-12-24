import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { Cairo, Plus_Jakarta_Sans } from 'next/font/google';
import { LanguageProvider } from '@/components/providers/LanguageProvider';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { getDir } from '@/lib/i18n/dictionary';
import type { Locale } from '@/types/database';
import './globals.css';

const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  variable: '--font-cairo',
  weight: ['400', '500', '600', '700', '800'],
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-plus-jakarta',
  weight: ['400', '500', '600', '700', '800'],
});

export const metadata: Metadata = {
  title: 'KENZO Life | حجز صالونات الحلاقة — Réservation Barbier',
  description:
    'منصة KENZO Life لحجز وإدارة صالونات الحلاقة في تونس — Dégradé, Brushing, Skin Fade, QR Code, Fidelity.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const rawLocale = cookieStore.get('kenzo_locale')?.value;
  const initialLocale: Locale = rawLocale === 'fr' ? 'fr' : 'ar';

  return (
    <html
      lang={initialLocale}
      dir={getDir(initialLocale)}
      className={`${cairo.variable} ${plusJakarta.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen flex flex-col bg-[#08080a] text-[#f5f3ee] font-sans antialiased">
        <LanguageProvider initialLocale={initialLocale}>
          <Navbar />
          <main className="flex-1">{children}</main>
          <Footer />
        </LanguageProvider>
      </body>
    </html>
  );
}
