'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Scissors, User } from 'lucide-react';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { SetupBanner } from '@/components/ui/SetupBanner';
import { createClient } from '@/lib/supabase/client';

export default function SignupPage() {
  const { t, locale } = useLanguage();
  const router = useRouter();
  const [role, setRole] = useState<'client' | 'barber'>('client');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const supabase = createClient();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setError(t.auth.supabaseMissing);
      return;
    }
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const { data, error: signErr } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            role,
            first_name: firstName,
            last_name: lastName,
            phone,
            preferred_locale: locale,
          },
        },
      });
      if (signErr) {
        setError(signErr.message);
        return;
      }

      if (data.session) {
        router.push(role === 'barber' ? '/barber/dashboard' : '/client');
        router.refresh();
      } else {
        setSuccess(
          locale === 'ar'
            ? 'تم إنشاء الحساب! يرجى التحقق من بريدك الإلكتروني لتأكيد التسجيل.'
            : 'Compte créé ! Veuillez vérifier votre boîte email pour confirmer votre inscription.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 space-y-6">
      <div className="text-center space-y-2">
        <h1 className="text-2xl font-extrabold">{t.auth.signupTitle}</h1>
      </div>

      {!supabase && <SetupBanner />}

      <form onSubmit={handleSubmit} className="kenzo-card p-6 space-y-4">
        {/* Role selector (only client or barber — never admin!) */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[#a8a49c]">{t.auth.roleLabel}</label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setRole('client')}
              className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold cursor-pointer ${
                role === 'client'
                  ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#f0d068]'
                  : 'border-white/10 text-[#a8a49c]'
              }`}
            >
              <User className="h-4 w-4" />
              {t.auth.roleClient}
            </button>
            <button
              type="button"
              onClick={() => setRole('barber')}
              className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold cursor-pointer ${
                role === 'barber'
                  ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#f0d068]'
                  : 'border-white/10 text-[#a8a49c]'
              }`}
            >
              <Scissors className="h-4 w-4" />
              {t.auth.roleBarber}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <input
            type="text"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            placeholder={t.auth.firstName}
            className="kenzo-input"
            required
          />
          <input
            type="text"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            placeholder={t.auth.lastName}
            className="kenzo-input"
            required
          />
        </div>

        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder={`${t.auth.phone} (+216 ...)`}
          className="kenzo-input"
          dir="ltr"
          required
        />

        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t.auth.email}
          className="kenzo-input"
          dir="ltr"
          required
        />

        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={t.auth.password}
          minLength={6}
          className="kenzo-input"
          dir="ltr"
          required
        />

        {error && (
          <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </p>
        )}

        {success && (
          <p className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            {success}
          </p>
        )}

        <button type="submit" disabled={loading} className="gold-btn w-full rounded-xl py-3 text-sm cursor-pointer">
          {loading ? t.dashboard.loading : t.auth.submitSignup}
        </button>

        <p className="text-center text-xs text-[#a8a49c]">
          {t.auth.haveAccount}{' '}
          <Link href="/auth/login" className="text-[#f0d068] font-bold hover:underline">
            {t.nav.login}
          </Link>
        </p>
      </form>
    </div>
  );
}
