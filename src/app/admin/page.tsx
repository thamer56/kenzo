'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, CheckCircle2, CreditCard, Shield, Star, Users } from 'lucide-react';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { SetupBanner } from '@/components/ui/SetupBanner';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { createClient } from '@/lib/supabase/client';
import { formatMoney, formatTimeShort } from '@/lib/utils';
import {
  SUBSCRIPTION_PLANS,
  type Appointment,
  type Barber,
  type Profile,
  type SubscriptionPlanCode,
} from '@/types/database';

type AdminTab = 'overview' | 'barbers' | 'appointments' | 'subscriptions' | 'reviews';

interface AdminReviewRow {
  id: string;
  rating: number;
  comment: string | null;
  is_visible: boolean;
  created_at: string;
  barber?: { display_name: string } | Array<{ display_name: string }>;
}

interface AdminSubRow {
  id: string;
  barber_id: string;
  plan_code: SubscriptionPlanCode;
  price_tnd: number;
  starts_at: string;
  expires_at: string;
  status: string;
  barber?: { display_name: string; salon_name: string } | Array<{ display_name: string; salon_name: string }>;
}

export default function AdminDashboardPage() {
  const { t, locale } = useLanguage();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [reviews, setReviews] = useState<AdminReviewRow[]>([]);
  const [subscriptions, setSubscriptions] = useState<AdminSubRow[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [message, setMessage] = useState<string | null>(null);

  const [subBarberId, setSubBarberId] = useState('');
  const [subPlan, setSubPlan] = useState<SubscriptionPlanCode>('2m');

  const loadAll = useCallback(async () => {
    const supabase = createClient();
    if (!supabase) {
      setConfigured(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      setAuthorized(false);
      setLoading(false);
      return;
    }

    const { data: me } = await supabase.from('profiles').select('role').eq('id', auth.user.id).maybeSingle();
    if (me?.role !== 'admin') {
      setAuthorized(false);
      setLoading(false);
      return;
    }
    setAuthorized(true);

    const [pRes, bRes, aRes, rRes, sRes] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('barbers').select('*').order('created_at', { ascending: false }),
      supabase
        .from('appointments')
        .select('*, barber:barbers(id, slug, display_name, salon_name, city, region, address, phone, cancellation_min_hours)')
        .order('appointment_date', { ascending: false })
        .limit(200),
      supabase.from('reviews').select('*, barber:barbers(display_name)').order('created_at', { ascending: false }),
      supabase.from('subscriptions').select('*, barber:barbers(display_name, salon_name)').order('created_at', { ascending: false }),
    ]);

    setProfiles((pRes.data as Profile[]) || []);
    setBarbers((bRes.data as Barber[]) || []);
    setAppointments((aRes.data as Appointment[]) || []);
    setReviews((rRes.data as AdminReviewRow[]) || []);
    setSubscriptions((sRes.data as AdminSubRow[]) || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const toggleBarberValidation = async (b: Barber) => {
    const supabase = createClient();
    if (!supabase) return;
    const nextVal = !b.is_validated;
    const { error } = await supabase
      .from('barbers')
      .update({
        is_validated: nextVal,
        is_published: nextVal && b.is_profile_complete,
      })
      .eq('id', b.id);
    if (error) {
      setMessage(error.message);
      return;
    }
    setMessage(
      locale === 'ar'
        ? nextVal
          ? 'تم اعتماد الحلاق بنجاح.'
          : 'تم إلغاء اعتماد الحلاق.'
        : nextVal
        ? 'Barbier validé.'
        : 'Validation retirée.'
    );
    loadAll();
  };

  const toggleReviewVisibility = async (r: AdminReviewRow) => {
    const supabase = createClient();
    if (!supabase) return;
    await supabase.from('reviews').update({ is_visible: !r.is_visible }).eq('id', r.id);
    loadAll();
  };

  const handleActivateSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = createClient();
    if (!supabase || !subBarberId) return;
    const plan = SUBSCRIPTION_PLANS[subPlan];
    const startsAt = new Date();
    const expiresAt = new Date(startsAt);
    expiresAt.setMonth(expiresAt.getMonth() + plan.months);

    const { data: sub, error } = await supabase
      .from('subscriptions')
      .insert({
        barber_id: subBarberId,
        plan_code: subPlan,
        duration_months: plan.months,
        price_tnd: plan.priceTnd,
        starts_at: startsAt.toISOString(),
        expires_at: expiresAt.toISOString(),
        status: 'active',
      })
      .select('id')
      .single();

    if (error) {
      setMessage(error.message);
      return;
    }

    await supabase.from('subscription_payments').insert({
      subscription_id: sub.id,
      barber_id: subBarberId,
      amount_tnd: plan.priceTnd,
      payment_method: 'manual',
      status: 'confirmed',
      paid_at: new Date().toISOString(),
    });

    setMessage(locale === 'ar' ? 'تم تفعيل الاشتراك وتسجيل الدفع.' : 'Abonnement activé et paiement enregistré.');
    loadAll();
  };

  if (!configured) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <SetupBanner />
      </div>
    );
  }

  if (loading) {
    return <div className="mx-auto max-w-5xl px-4 py-16 text-center text-[#a8a49c]">{t.dashboard.loading}</div>;
  }

  if (!authorized) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <Shield className="h-10 w-10 text-[#d4af37] mx-auto" />
        <h1 className="text-2xl font-extrabold">{t.spaces.adminTitle}</h1>
        <p className="text-sm text-[#a8a49c]">
          {locale === 'ar'
            ? 'هذا الفضاء محجوز لحساب المدير (role = admin) فقط.'
            : 'Cet espace est strictement réservé aux administrateurs (role = admin).'}
        </p>
        <Link href="/auth/login" className="gold-btn inline-block rounded-xl px-5 py-2.5 text-sm">
          {t.nav.login}
        </Link>
      </div>
    );
  }

  const totalSubRevenue = subscriptions.reduce((sum, s) => sum + Number(s.price_tnd || 0), 0);
  const filteredAppts = appointments.filter((a) => statusFilter === 'all' || a.status === statusFilter);

  const tabs: Array<{ key: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'overview', label: t.dashboard.tabs.overview, icon: Shield },
    { key: 'barbers', label: t.dashboard.tabs.users, icon: Users },
    { key: 'appointments', label: t.dashboard.tabs.appointments, icon: Calendar },
    { key: 'subscriptions', label: t.dashboard.tabs.subscription, icon: CreditCard },
    { key: 'reviews', label: t.dashboard.tabs.moderation, icon: Star },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold">{t.spaces.adminTitle}</h1>
        <span className="text-xs text-[#a8a49c]">
          {locale === 'ar'
            ? 'كلمات المرور مشفّرة في Supabase Auth ولا يمكن للمدير الاطلاع عليها.'
            : 'Les mots de passe ne sont jamais accessibles à l’administrateur.'}
        </span>
      </div>

      {message && (
        <div className="rounded-xl border border-[#d4af37]/35 bg-[#d4af37]/10 p-3 text-sm text-[#f0d068]">
          {message}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-nowrap sm:flex-wrap gap-2 border-b border-white/10 pb-3 overflow-x-auto">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#d4af37] text-[#08080a]'
                  : 'bg-[#151518] border border-white/10 text-[#d4d1c9] hover:border-[#d4af37]/40'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="kenzo-card p-5">
            <p className="text-xs text-[#a8a49c]">{locale === 'ar' ? 'إجمالي المستخدمين' : 'Utilisateurs'}</p>
            <p className="text-3xl font-extrabold mt-1">{profiles.length}</p>
          </div>
          <div className="kenzo-card p-5">
            <p className="text-xs text-[#a8a49c]">{locale === 'ar' ? 'الحلاقون المسجلون' : 'Barbiers'}</p>
            <p className="text-3xl font-extrabold mt-1 text-[#f0d068]">{barbers.length}</p>
          </div>
          <div className="kenzo-card p-5">
            <p className="text-xs text-[#a8a49c]">{locale === 'ar' ? 'إجمالي الحجوزات' : 'Réservations'}</p>
            <p className="text-3xl font-extrabold mt-1 text-emerald-300">{appointments.length}</p>
          </div>
          <div className="kenzo-card p-5">
            <p className="text-xs text-[#a8a49c]">{locale === 'ar' ? 'مداخيل الاشتراكات' : 'Revenus abonnements'}</p>
            <p className="text-3xl font-extrabold mt-1 gold-gradient-text">{formatMoney(totalSubRevenue, locale)}</p>
          </div>
        </div>
      )}

      {tab === 'barbers' && (
        <div className="kenzo-card p-5 overflow-x-auto">
          <table className="w-full text-sm text-start">
            <thead className="text-xs text-[#a8a49c] border-b border-white/10">
              <tr>
                <th className="py-2 text-start">{t.dashboard.barber}</th>
                <th className="py-2 text-start">{locale === 'ar' ? 'الصالون' : 'Salon'}</th>
                <th className="py-2 text-start">{locale === 'ar' ? 'المدينة' : 'Ville'}</th>
                <th className="py-2 text-start">{locale === 'ar' ? 'مكتمل؟' : 'Complet ?'}</th>
                <th className="py-2 text-start">{locale === 'ar' ? 'معتمد؟' : 'Validé ?'}</th>
                <th className="py-2 text-start">{t.dashboard.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {barbers.map((b) => (
                <tr key={b.id}>
                  <td className="py-3 font-semibold">{b.display_name || b.slug}</td>
                  <td className="py-3 text-[#d4d1c9]">{b.salon_name || '—'}</td>
                  <td className="py-3 text-[#a8a49c]">{b.city || b.region || '—'}</td>
                  <td className="py-3">{b.is_profile_complete ? '✓' : '✗'}</td>
                  <td className="py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        b.is_validated
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {b.is_validated ? (locale === 'ar' ? 'معتمد' : 'Validé') : locale === 'ar' ? 'معلق' : 'En attente'}
                    </span>
                  </td>
                  <td className="py-3">
                    <button
                      type="button"
                      onClick={() => toggleBarberValidation(b)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d4af37]/40 px-3 py-1 text-xs font-bold text-[#f0d068] hover:bg-[#d4af37]/15 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {b.is_validated
                        ? locale === 'ar'
                          ? 'سحب الاعتماد'
                          : 'Suspendre'
                        : locale === 'ar'
                        ? 'اعتماد ونشر'
                        : 'Valider'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'appointments' && (
        <div className="kenzo-card p-5 space-y-4 overflow-x-auto">
          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="kenzo-input max-w-xs"
            >
              <option value="all">{locale === 'ar' ? 'كل الحالات' : 'Tous les statuts'}</option>
              <option value="pending">pending</option>
              <option value="confirmed">confirmed</option>
              <option value="completed">completed</option>
              <option value="cancelled_by_client">cancelled_by_client</option>
              <option value="cancelled_by_barber">cancelled_by_barber</option>
              <option value="no_show">no_show</option>
            </select>
          </div>
          <table className="w-full text-sm">
            <thead className="text-xs text-[#a8a49c] border-b border-white/10">
              <tr>
                <th className="py-2 text-start">Ref</th>
                <th className="py-2 text-start">{t.dashboard.client}</th>
                <th className="py-2 text-start">{t.dashboard.barber}</th>
                <th className="py-2 text-start">{t.dashboard.service}</th>
                <th className="py-2 text-start">{t.dashboard.price}</th>
                <th className="py-2 text-start">{t.dashboard.date}</th>
                <th className="py-2 text-start">{t.dashboard.status}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredAppts.map((a) => {
                const b = Array.isArray(a.barber) ? a.barber[0] : a.barber;
                return (
                  <tr key={a.id}>
                    <td className="py-2.5 font-mono text-xs text-[#f0d068]" dir="ltr">
                      {a.reference_code}
                    </td>
                    <td className="py-2.5">
                      <div>{a.client_name_snapshot}</div>
                      <div className="text-[11px] text-[#76726b]" dir="ltr">
                        {a.client_phone_snapshot}
                      </div>
                    </td>
                    <td className="py-2.5 text-[#d4d1c9]">{b?.display_name || '—'}</td>
                    <td className="py-2.5">{a.service_name_snapshot}</td>
                    <td className="py-2.5 font-bold text-[#f0d068]">
                      {formatMoney(a.price_snapshot, locale, a.currency_snapshot)}
                    </td>
                    <td className="py-2.5 text-xs">
                      {a.appointment_date} {formatTimeShort(a.start_time)}
                    </td>
                    <td className="py-2.5">
                      <StatusBadge status={a.status} locale={locale} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'subscriptions' && (
        <div className="space-y-5">
          <form onSubmit={handleActivateSubscription} className="kenzo-card p-5 grid gap-3 sm:grid-cols-3 items-end">
            <div>
              <label className="text-xs font-bold text-[#a8a49c]">{t.dashboard.barber}</label>
              <select
                value={subBarberId}
                onChange={(e) => setSubBarberId(e.target.value)}
                className="kenzo-input mt-1"
                required
              >
                <option value="">--</option>
                {barbers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.display_name || b.slug}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-[#a8a49c]">{locale === 'ar' ? 'الباقة' : 'Formule'}</label>
              <select
                value={subPlan}
                onChange={(e) => setSubPlan(e.target.value as SubscriptionPlanCode)}
                className="kenzo-input mt-1"
              >
                {(Object.keys(SUBSCRIPTION_PLANS) as SubscriptionPlanCode[]).map((code) => (
                  <option key={code} value={code}>
                    {SUBSCRIPTION_PLANS[code].labelFr} — {SUBSCRIPTION_PLANS[code].priceTnd} DT
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="gold-btn rounded-xl py-2.5 text-sm cursor-pointer">
              {locale === 'ar' ? 'تفعيل وتسجيل الدفع' : 'Activer & enregistrer'}
            </button>
          </form>

          <div className="kenzo-card p-5 space-y-2">
            {subscriptions.length === 0 ? (
              <p className="text-xs text-[#76726b]">{t.dashboard.empty}</p>
            ) : (
              subscriptions.map((s) => {
                const b = Array.isArray(s.barber) ? s.barber[0] : s.barber;
                return (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#101014] p-3 text-xs">
                    <div>
                      <p className="font-bold">{b?.salon_name || b?.display_name || s.barber_id}</p>
                      <p className="text-[#a8a49c]">
                        {s.plan_code} • {s.price_tnd} DT • → {new Date(s.expires_at).toLocaleDateString()}
                      </p>
                    </div>
                    <span className="rounded-full bg-emerald-500/15 text-emerald-300 px-2.5 py-0.5 font-bold">
                      {s.status}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === 'reviews' && (
        <div className="kenzo-card p-5 space-y-3">
          {reviews.length === 0 ? (
            <p className="text-xs text-[#76726b]">{t.dashboard.empty}</p>
          ) : (
            reviews.map((r) => {
              const b = Array.isArray(r.barber) ? r.barber[0] : r.barber;
              return (
                <div key={r.id} className="flex items-center justify-between gap-3 rounded-xl bg-[#101014] p-3 text-xs">
                  <div>
                    <p className="font-bold text-[#f0d068]">
                      {'★'.repeat(r.rating)} — {b?.display_name || ''}
                    </p>
                    {r.comment && <p className="text-[#d4d1c9] mt-0.5">{r.comment}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleReviewVisibility(r)}
                    className="rounded-lg border border-white/15 px-3 py-1 font-bold hover:border-[#d4af37] cursor-pointer"
                  >
                    {r.is_visible ? (locale === 'ar' ? 'إخفاء' : 'Masquer') : locale === 'ar' ? 'إظهار' : 'Afficher'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
