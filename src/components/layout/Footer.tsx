'use client';

import React from 'react';
import Link from 'next/link';
import { Scissors } from 'lucide-react';
import { useLanguage } from '@/components/providers/LanguageProvider';

export function Footer() {
  const { t } = useLanguage();

  return (
    <footer className="border-t border-[#d4af37]/15 bg-[#0a0a0d] mt-16">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#d4af37]/30 text-[#d4af37]">
            <Scissors className="h-4 w-4" />
          </span>
          <div>
            <p className="font-bold gold-gradient-text" dir="ltr">
              KENZO Life
            </p>
            <p className="text-xs text-[#a8a49c]">{t.footer.note}</p>
          </div>
        </div>
        <div className="flex items-center gap-5 text-xs text-[#a8a49c]">
          <Link href="/explore" className="hover:text-[#f0d068]">
            {t.nav.explore}
          </Link>
          <Link href="/track" className="hover:text-[#f0d068]">
            {t.nav.track}
          </Link>
          <Link href="/barber/dashboard" className="hover:text-[#f0d068]">
            {t.nav.barber}
          </Link>
        </div>
        <p className="text-xs text-[#76726b]">{t.footer.rights}</p>
      </div>
    </footer>
  );
}
