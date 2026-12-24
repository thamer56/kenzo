'use client';

import React from 'react';
import Link from 'next/link';
import {
  Award,
  CalendarCheck,
  CheckCircle2,
  MapPin,
  QrCode,
  Scissors,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  UserCheck,
} from 'lucide-react';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { SUBSCRIPTION_PLANS, TECHNICAL_SERVICE_PRESETS } from '@/types/database';

export default function HomePage() {
  const { t, locale } = useLanguage();

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      {/* HERO */}
      <section className="relative py-16 sm:py-24 overflow-hidden">
        <div
          className="pointer-events-none absolute -top-32 start-1/2 -translate-x-1/2 h-96 w-[44rem] rounded-full bg-[#d4af37]/10 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative mx-auto max-w-3xl text-center space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#d4af37]/30 bg-[#1a1812] px-4 py-1.5 text-xs font-bold text-[#f0d068]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t.hero.badge}</span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-tight tracking-tight">
            <span className="text-[#f5f3ee]">{t.hero.title}</span>
          </h1>

          <p className="text-base sm:text-lg text-[#a8a49c] leading-relaxed max-w-2xl mx-auto">
            {t.hero.subtitle}
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Link
              href="/explore"
              className="gold-btn w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-sm"
            >
              <MapPin className="h-4 w-4" />
              {t.hero.ctaBook}
            </Link>
            <Link
              href="/track"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-[#d4af37]/35 bg-[#151518] px-6 py-3.5 text-sm font-bold text-[#f0d068] hover:border-[#d4af37]/70 transition-colors"
            >
              <Search className="h-4 w-4" />
              {t.hero.ctaTrack}
            </Link>
            <Link
              href="/barber/dashboard"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 px-5 py-3.5 text-sm font-semibold text-[#d4d1c9] hover:border-white/25 hover:text-white transition-colors"
            >
              <Scissors className="h-4 w-4 text-[#d4af37]" />
              {t.hero.ctaBarber}
            </Link>
          </div>
        </div>

        {/* Highlights */}
        <div className="mt-14 grid gap-4 sm:grid-cols-3">
          {[
            {
              icon: CalendarCheck,
              title: t.hero.feature1Title,
              desc: t.hero.feature1Desc,
            },
            {
              icon: Award,
              title: t.hero.feature2Title,
              desc: t.hero.feature2Desc,
            },
            {
              icon: QrCode,
              title: t.hero.feature3Title,
              desc: t.hero.feature3Desc,
            },
          ].map((f) => (
            <div key={f.title} className="kenzo-card p-6 space-y-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#d4af37]/15 text-[#f0d068] border border-[#d4af37]/25">
                <f.icon className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-[#f5f3ee]">{f.title}</h3>
              <p className="text-sm text-[#a8a49c] leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* TECHNICAL SERVICES PRESETS (kept in French/English per request) */}
      <section className="py-12 border-t border-white/5">
        <div className="text-center mb-8 space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold">{t.servicesSection.title}</h2>
          <p className="text-sm text-[#a8a49c]">{t.servicesSection.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {TECHNICAL_SERVICE_PRESETS.map((preset) => (
            <Link
              key={preset.key}
              href={`/explore`}
              className="rounded-full border border-[#d4af37]/25 bg-[#151518] px-4 py-2 text-sm font-semibold text-[#f0d068] hover:border-[#d4af37] hover:bg-[#d4af37]/10 transition-colors"
              dir="ltr"
            >
              {preset.labelFr}
            </Link>
          ))}
        </div>
      </section>

      {/* THREE SPACES */}
      <section className="py-12 border-t border-white/5">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-center mb-8">{t.spaces.title}</h2>
        <div className="grid gap-5 md:grid-cols-3">
          <Link href="/client" className="kenzo-card p-6 hover:border-[#d4af37]/50 transition-colors group space-y-3">
            <UserCheck className="h-7 w-7 text-[#d4af37]" />
            <h3 className="text-lg font-bold group-hover:text-[#f0d068] transition-colors">
              {t.spaces.clientTitle}
            </h3>
            <p className="text-sm text-[#a8a49c] leading-relaxed">{t.spaces.clientDesc}</p>
          </Link>

          <Link href="/barber/dashboard" className="kenzo-card p-6 hover:border-[#d4af37]/50 transition-colors group space-y-3">
            <Store className="h-7 w-7 text-[#d4af37]" />
            <h3 className="text-lg font-bold group-hover:text-[#f0d068] transition-colors">
              {t.spaces.barberTitle}
            </h3>
            <p className="text-sm text-[#a8a49c] leading-relaxed">{t.spaces.barberDesc}</p>
          </Link>

          <Link href="/admin" className="kenzo-card p-6 hover:border-[#d4af37]/50 transition-colors group space-y-3">
            <ShieldCheck className="h-7 w-7 text-[#d4af37]" />
            <h3 className="text-lg font-bold group-hover:text-[#f0d068] transition-colors">
              {t.spaces.adminTitle}
            </h3>
            <p className="text-sm text-[#a8a49c] leading-relaxed">{t.spaces.adminDesc}</p>
          </Link>
        </div>
      </section>

      {/* SUBSCRIPTIONS (20 / 40 / 80 DT) */}
      <section className="py-12 border-t border-white/5">
        <div className="text-center mb-8 space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold">{t.dashboard.subscriptions.title}</h2>
          <p className="text-sm text-[#a8a49c]">{t.dashboard.subscriptions.subtitle}</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-3 max-w-4xl mx-auto">
          {(Object.keys(SUBSCRIPTION_PLANS) as Array<keyof typeof SUBSCRIPTION_PLANS>).map((code) => {
            const plan = SUBSCRIPTION_PLANS[code];
            const featured = code === '12m';
            return (
              <div
                key={code}
                className={`kenzo-card p-6 flex flex-col justify-between space-y-5 ${
                  featured ? 'border-[#d4af37]/60 ring-1 ring-[#d4af37]/30' : ''
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-lg text-[#f5f3ee]">
                      {locale === 'ar' ? plan.labelAr : plan.labelFr}
                    </h3>
                    {featured && (
                      <span className="rounded-full bg-[#d4af37]/20 px-2.5 py-0.5 text-[11px] font-bold text-[#f0d068]">
                        {locale === 'ar' ? 'الأكثر توفيراً' : 'Meilleur choix'}
                      </span>
                    )}
                  </div>
                  <p className="text-3xl font-extrabold gold-gradient-text" dir="ltr">
                    {plan.priceTnd} DT
                  </p>
                  <p className="text-xs text-[#a8a49c] leading-relaxed flex items-start gap-1.5 pt-2">
                    <CheckCircle2 className="h-4 w-4 text-[#d4af37] shrink-0 mt-0.5" />
                    <span>{t.dashboard.subscriptions.perks}</span>
                  </p>
                </div>
                <Link
                  href="/auth/signup"
                  className={
                    featured
                      ? 'gold-btn rounded-xl py-2.5 text-center text-sm'
                      : 'rounded-xl border border-[#d4af37]/30 py-2.5 text-center text-sm font-bold text-[#f0d068] hover:border-[#d4af37]'
                  }
                >
                  {locale === 'ar' ? 'سجّل كحلاق' : 'Créer un compte pro'}
                </Link>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
