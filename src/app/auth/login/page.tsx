'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Scissors } from 'lucide-react';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { SetupBanner } from '@/components/ui/SetupBanner';
import { createClient } from '@/lib/supabase/client';

export default function LoginPage() {
  const { t } = useLanguage();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const supabase = createClient();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setError(t.auth.supabaseMissing);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const normalizedEmail = email.includes('@') ? email.trim() : `${email.trim().toLowerCase()}@kenzolife.tn`;
      const { data, error: signErr } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      if (signErr) {
        setError(signErr.message);
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', data.user.id)
        .maybeSingle();

      if (profile?.role === 'admin') router.push('/admin');
      else if (profile?.role === 'barber') router.push('/barber/dashboard');
      else router.push('/client');
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14 space-y-6">
      <div className="text-center space-y-2">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#d4af37]/40 bg-[#1a1812] text-[#d4af37]">
          <Scissors className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-extrabold">{t.auth.loginTitle}</h1>
      </div>

      {!supabase && <SetupBanner />}

      <form onSubmit={handleSubmit} className="kenzo-card p-6 space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[#a8a49c]">{t.auth.email}</label>
          <input
            type="text"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="email@domain.com / firas"
            className="kenzo-input"
            dir="ltr"
            required
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[#a8a49c]">{t.auth.password}</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="kenzo-input"
            dir="ltr"
            required
          />
        </div>

        {error && (
          <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </p>
        )}

        <button type="submit" disabled={loading} className="gold-btn w-full rounded-xl py-3 text-sm cursor-pointer">
          {loading ? t.dashboard.loading : t.auth.submitLogin}
        </button>

        <p className="text-center text-xs text-[#a8a49c]">
          {t.auth.noAccount}{' '}
          <Link href="/auth/signup" className="text-[#f0d068] font-bold hover:underline">
            {t.nav.signup}
          </Link>
        </p>
      </form>
    </div>
  );
}
