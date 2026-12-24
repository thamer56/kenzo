'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Globe, LogOut, Menu, Scissors, Shield, User, X } from 'lucide-react';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { createClient } from '@/lib/supabase/client';
import type { UserRole } from '@/types/database';

export function Navbar() {
  const { t, locale, toggleLocale } = useLanguage();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;

    let mounted = true;
    supabase.auth.getUser().then(async ({ data }) => {
      if (!mounted) return;
      if (data.user) {
        setUserEmail(data.user.email ?? null);
        const { data: profile } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', data.user.id)
          .maybeSingle();
        if (mounted && profile?.role) setRole(profile.role as UserRole);
      } else {
        setUserEmail(null);
        setRole(null);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (session?.user) {
        setUserEmail(session.user.email ?? null);
        supabase
          .from('profiles')
          .select('role')
          .eq('id', session.user.id)
          .maybeSingle()
          .then(({ data }) => {
            if (mounted && data?.role) setRole(data.role as UserRole);
          });
      } else {
        setUserEmail(null);
        setRole(null);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const handleLogout = async () => {
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUserEmail(null);
    setRole(null);
    router.push('/');
    router.refresh();
  };

  const navLinks = [
    { href: '/', label: t.nav.home },
    { href: '/explore', label: t.nav.explore },
    { href: '/track', label: t.nav.track },
  ];

  const dashboardHref =
    role === 'admin' ? '/admin' : role === 'barber' ? '/barber/dashboard' : '/client';
  const dashboardLabel =
    role === 'admin' ? t.nav.admin : role === 'barber' ? t.nav.barber : t.nav.client;

  return (
    <header className="sticky top-0 z-40 border-b border-[#d4af37]/15 bg-[#08080a]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 group">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#d4af37]/40 bg-gradient-to-br from-[#232018] to-[#121215] text-[#d4af37] shadow-inner">
            <Scissors className="h-4.5 w-4.5 transition-transform group-hover:rotate-12" />
          </span>
          <div className="flex flex-col leading-none">
            <span className="text-lg font-extrabold tracking-wide gold-gradient-text" dir="ltr">
              KENZO Life
            </span>
            <span className="text-[10px] text-[#a8a49c] mt-0.5 hidden sm:block">
              {locale === 'ar' ? 'صالونات وحجز ذكي' : 'Coiffure & Réservation'}
            </span>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-1">
          {navLinks.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-[#d4af37]/15 text-[#f0d068]'
                    : 'text-[#d4d1c9] hover:bg-white/5 hover:text-[#f0d068]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <Link
            href="/barber/dashboard"
            className="rounded-lg px-3.5 py-2 text-sm font-semibold text-[#d4d1c9] hover:bg-white/5 hover:text-[#f0d068] transition-colors"
          >
            {t.nav.barber}
          </Link>
          <Link
            href="/admin"
            className="rounded-lg px-3 py-2 text-sm font-semibold text-[#a8a49c] hover:bg-white/5 hover:text-[#f0d068] transition-colors flex items-center gap-1"
          >
            <Shield className="h-3.5 w-3.5" />
            {t.nav.admin}
          </Link>
        </nav>

        {/* Actions */}
        <div className="hidden md:flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLocale}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#151518] px-3 py-1.5 text-xs font-bold text-[#f0d068] hover:border-[#d4af37]/50 transition-colors cursor-pointer"
            aria-label="Switch language"
          >
            <Globe className="h-3.5 w-3.5" />
            {t.nav.switchLang}
          </button>

          {userEmail ? (
            <>
              <Link
                href={dashboardHref}
                className="flex items-center gap-1.5 rounded-lg border border-[#d4af37]/30 bg-[#1d1b14] px-3.5 py-1.5 text-xs font-bold text-[#f0d068] hover:border-[#d4af37]/60"
              >
                <User className="h-3.5 w-3.5" />
                {dashboardLabel}
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-[#a8a49c] hover:text-rose-300 hover:border-rose-500/30 cursor-pointer"
                title={t.nav.logout}
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <>
              <Link
                href="/auth/login"
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-[#d4d1c9] hover:text-[#f0d068]"
              >
                {t.nav.login}
              </Link>
              <Link href="/auth/signup" className="gold-btn rounded-lg px-3.5 py-1.5 text-xs">
                {t.nav.signup}
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu button */}
        <div className="flex items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={toggleLocale}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#151518] px-2.5 py-1.5 text-xs font-bold text-[#f0d068]"
          >
            <Globe className="h-3.5 w-3.5" />
            {t.nav.switchLang}
          </button>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="rounded-lg border border-white/10 p-2 text-[#f5f3ee]"
            aria-label="Toggle menu"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {open && (
        <div className="md:hidden border-t border-white/10 bg-[#0d0d10] px-4 py-4 space-y-2">
          {navLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="block rounded-lg px-3 py-2 text-sm font-semibold text-[#f5f3ee] hover:bg-white/5"
            >
              {item.label}
            </Link>
          ))}
          <Link
            href="/client"
            onClick={() => setOpen(false)}
            className="block rounded-lg px-3 py-2 text-sm font-semibold text-[#f5f3ee] hover:bg-white/5"
          >
            {t.nav.client}
          </Link>
          <Link
            href="/barber/dashboard"
            onClick={() => setOpen(false)}
            className="block rounded-lg px-3 py-2 text-sm font-semibold text-[#f5f3ee] hover:bg-white/5"
          >
            {t.nav.barber}
          </Link>
          <Link
            href="/admin"
            onClick={() => setOpen(false)}
            className="block rounded-lg px-3 py-2 text-sm font-semibold text-[#a8a49c] hover:bg-white/5"
          >
            {t.nav.admin}
          </Link>
          <div className="pt-2 border-t border-white/10 flex gap-2">
            {userEmail ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  handleLogout();
                }}
                className="w-full rounded-lg border border-rose-500/30 py-2 text-sm font-semibold text-rose-300"
              >
                {t.nav.logout}
              </button>
            ) : (
              <>
                <Link
                  href="/auth/login"
                  onClick={() => setOpen(false)}
                  className="flex-1 rounded-lg border border-white/15 py-2 text-center text-sm font-semibold"
                >
                  {t.nav.login}
                </Link>
                <Link
                  href="/auth/signup"
                  onClick={() => setOpen(false)}
                  className="gold-btn flex-1 rounded-lg py-2 text-center text-sm"
                >
                  {t.nav.signup}
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
