'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Award, Bell, Calendar, Star, XCircle } from 'lucide-react';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { SetupBanner } from '@/components/ui/SetupBanner';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { createClient } from '@/lib/supabase/client';
import { formatMoney, formatTimeShort } from '@/lib/utils';
import type { Appointment, NotificationItem } from '@/types/database';

interface LoyaltyTx {
  id: string;
  type: string;
  points: number;
  description: string | null;
  created_at: string;
}

export default function ClientDashboardPage() {
  const { t, locale } = useLanguage();
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loggedIn, setLoggedIn] = useState(false);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [reviewedIds, setReviewedIds] = useState<Set<string>>(new Set());
  const [loyalty, setLoyalty] = useState({ points_balance: 0, total_earned: 0, total_spent: 0 });
  const [loyaltyTx, setLoyaltyTx] = useState<LoyaltyTx[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [clientId, setClientId] = useState<string | null>(null);

  // Review composer
  const [reviewTarget, setReviewTarget] = useState<Appointment | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const supabase = createClient();
    if (!supabase) {
      setConfigured(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      setLoggedIn(false);
      setLoading(false);
      return;
    }
    setLoggedIn(true);

    const [{ data: appts }, { data: clientRow }, { data: notifs }] = await Promise.all([
      supabase
        .from('appointments')
        .select(
          `
          *,
          barber:barbers(id, slug, display_name, salon_name, city, region, address, phone, cancellation_min_hours)
        `
        )
        .eq('client_profile_id', auth.user.id)
        .order('appointment_date', { ascending: false }),
      supabase.from('clients').select('id').eq('profile_id', auth.user.id).maybeSingle(),
      supabase
        .from('notifications')
        .select('*')
        .eq('recipient_profile_id', auth.user.id)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    setAppointments((appts as Appointment[]) || []);
    setNotifications((notifs as NotificationItem[]) || []);

    if (clientRow?.id) {
      setClientId(clientRow.id);
      const [{ data: acc }, { data: tx }, { data: revs }] = await Promise.all([
        supabase
          .from('loyalty_accounts')
          .select('points_balance, total_earned, total_spent')
          .eq('client_id', clientRow.id)
          .maybeSingle(),
        supabase
          .from('loyalty_transactions')
          .select('id, type, points, description, created_at')
          .eq('client_id', clientRow.id)
          .order('created_at', { ascending: false }),
        supabase.from('reviews').select('appointment_id').eq('client_id', clientRow.id),
      ]);
      if (acc) setLoyalty(acc);
      setLoyaltyTx(tx || []);
      setReviewedIds(new Set((revs || []).map((r) => r.appointment_id)));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCancel = async (appt: Appointment) => {
    if (!window.confirm(t.track.cancelConfirm)) return;
    const res = await fetch('/api/appointments/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appointmentId: appt.id }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback(data.error || t.track.cancelBlocked);
      return;
    }
    setFeedback(locale === 'ar' ? 'تم إلغاء الموعد بنجاح.' : 'Rendez-vous annulé avec succès.');
    loadData();
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget || !clientId) return;
    const supabase = createClient();
    if (!supabase) return;

    const { error } = await supabase.from('reviews').insert({
      appointment_id: reviewTarget.id,
      barber_id: reviewTarget.barber_id,
      client_id: clientId,
      rating,
      comment: comment.trim() || null,
    });
    if (error) {
      setFeedback(error.message);
      return;
    }
    setReviewTarget(null);
    setComment('');
    setRating(5);
    setFeedback(locale === 'ar' ? 'شكراً! تم نشر تقييمك.' : 'Merci ! Votre avis a été publié.');
    loadData();
  };

  if (!configured) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <SetupBanner />
      </div>
    );
  }

  if (loading) {
    return <div className="mx-auto max-w-4xl px-4 py-16 text-center text-[#a8a49c]">{t.dashboard.loading}</div>;
  }

  if (!loggedIn) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-extrabold">{t.spaces.clientTitle}</h1>
        <p className="text-sm text-[#a8a49c]">
          {locale === 'ar'
            ? 'سجّل الدخول لعرض مواعيدك ونقاط الوفاء وتقييماتك. أو يمكنك الحجز بدون حساب مباشرة.'
            : 'Connectez-vous pour voir vos rendez-vous, points de fidélité et avis.'}
        </p>
        <div className="flex justify-center gap-3">
          <Link href="/auth/login" className="gold-btn rounded-xl px-5 py-2.5 text-sm">
            {t.nav.login}
          </Link>
          <Link href="/explore" className="rounded-xl border border-white/15 px-5 py-2.5 text-sm font-semibold">
            {t.nav.explore}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl sm:text-3xl font-extrabold">{t.spaces.clientTitle}</h1>
        <Link href="/explore" className="gold-btn rounded-xl px-4 py-2 text-xs text-center">
          {t.hero.ctaBook}
        </Link>
      </div>

      {feedback && (
        <div className="rounded-xl border border-[#d4af37]/35 bg-[#d4af37]/10 p-3 text-sm text-[#f0d068]">
          {feedback}
        </div>
      )}

      {/* Loyalty KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="kenzo-card p-5 space-y-1">
          <p className="text-xs text-[#a8a49c] flex items-center gap-1.5">
            <Award className="h-4 w-4 text-[#d4af37]" />
            {locale === 'ar' ? 'رصيد نقاط الوفاء' : 'Solde fidélité'}
          </p>
          <p className="text-3xl font-extrabold gold-gradient-text">{loyalty.points_balance}</p>
          <p className="text-[11px] text-[#76726b]">
            {locale === 'ar'
              ? 'تُمنح النقاط فقط بعد إنجاز الحصة (Effectué) • نسبة التحويل ستُحدد لاحقاً'
              : 'Points attribués uniquement après prestation effectuée • Taux de conversion TBD'}
          </p>
        </div>
        <div className="kenzo-card p-5 space-y-1">
          <p className="text-xs text-[#a8a49c]">{locale === 'ar' ? 'النقاط المكتسبة' : 'Total gagné'}</p>
          <p className="text-3xl font-extrabold text-emerald-300">{loyalty.total_earned}</p>
        </div>
        <div className="kenzo-card p-5 space-y-1">
          <p className="text-xs text-[#a8a49c]">{locale === 'ar' ? 'النقاط المستعملة' : 'Total utilisé'}</p>
          <p className="text-3xl font-extrabold text-[#d4d1c9]">{loyalty.total_spent}</p>
        </div>
      </div>

      {/* Appointments History */}
      <div className="kenzo-card p-5 space-y-4">
        <h2 className="text-lg font-extrabold flex items-center gap-2">
          <Calendar className="h-5 w-5 text-[#d4af37]" />
          {t.dashboard.tabs.appointments}
        </h2>
        {appointments.length === 0 ? (
          <p className="text-sm text-[#76726b]">{t.dashboard.empty}</p>
        ) : (
          <div className="space-y-3">
            {appointments.map((appt) => {
              const barber = Array.isArray(appt.barber) ? appt.barber[0] : appt.barber;
              const canCancel = appt.status === 'pending' || appt.status === 'confirmed';
              const canReview = appt.status === 'completed' && !reviewedIds.has(appt.id);
              return (
                <div
                  key={appt.id}
                  className="rounded-xl border border-white/10 bg-[#101014] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-[#f0d068]" dir="ltr">
                        {appt.reference_code}
                      </span>
                      <StatusBadge status={appt.status} locale={locale} />
                    </div>
                    <p className="font-bold text-sm">
                      {barber?.salon_name || barber?.display_name} — {appt.service_name_snapshot}
                    </p>
                    <p className="text-xs text-[#a8a49c]">
                      {appt.appointment_date} • {formatTimeShort(appt.start_time)}–{formatTimeShort(appt.end_time)} •{' '}
                      <span className="text-[#f0d068] font-bold">
                        {formatMoney(appt.price_snapshot, locale, appt.currency_snapshot)}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {canReview && (
                      <button
                        type="button"
                        onClick={() => setReviewTarget(appt)}
                        className="gold-btn rounded-lg px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Star className="h-3.5 w-3.5" />
                        {locale === 'ar' ? 'تقييم' : 'Noter'}
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => handleCancel(appt)}
                        className="rounded-lg border border-rose-500/35 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/15 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        {t.dashboard.cancel}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Review Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form onSubmit={handleSubmitReview} className="kenzo-card p-6 w-full max-w-md space-y-4">
            <h3 className="font-bold text-lg">
              {locale === 'ar' ? 'تقييم الخدمة المنجزة' : 'Noter la prestation effectuée'}
            </h3>
            <p className="text-xs text-[#a8a49c]">{reviewTarget.service_name_snapshot}</p>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  type="button"
                  key={star}
                  onClick={() => setRating(star)}
                  className="cursor-pointer"
                >
                  <Star
                    className={`h-7 w-7 ${
                      star <= rating ? 'fill-[#d4af37] text-[#d4af37]' : 'text-[#555]'
                    }`}
                  />
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={locale === 'ar' ? 'تعليق اختياري...' : 'Commentaire facultatif...'}
              className="kenzo-input"
            />
            <div className="flex gap-2">
              <button type="submit" className="gold-btn flex-1 rounded-xl py-2.5 text-sm cursor-pointer">
                {t.dashboard.save}
              </button>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="flex-1 rounded-xl border border-white/15 py-2.5 text-sm cursor-pointer"
              >
                {t.dashboard.cancel}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Loyalty History & Notifications */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="kenzo-card p-5 space-y-3">
          <h3 className="font-bold text-base flex items-center gap-2">
            <Award className="h-4 w-4 text-[#d4af37]" />
            {locale === 'ar' ? 'سجل النقاط' : 'Historique des points'}
          </h3>
          {loyaltyTx.length === 0 ? (
            <p className="text-xs text-[#76726b]">{t.dashboard.empty}</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {loyaltyTx.map((tx) => (
                <div key={tx.id} className="flex items-center justify-between rounded-lg bg-[#101014] p-2.5 text-xs">
                  <div>
                    <p className="font-semibold">{tx.description || tx.type}</p>
                    <p className="text-[10px] text-[#76726b]">
                      {new Date(tx.created_at).toLocaleDateString(locale === 'ar' ? 'ar-TN' : 'fr-FR')}
                    </p>
                  </div>
                  <span className={`font-extrabold ${tx.points > 0 ? 'text-emerald-300' : 'text-rose-300'}`} dir="ltr">
                    {tx.points > 0 ? `+${tx.points}` : tx.points}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="kenzo-card p-5 space-y-3">
          <h3 className="font-bold text-base flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#d4af37]" />
            {t.dashboard.tabs.notifications}
          </h3>
          {notifications.length === 0 ? (
            <p className="text-xs text-[#76726b]">{t.dashboard.empty}</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {notifications.map((n) => (
                <div key={n.id} className="rounded-lg bg-[#101014] p-2.5 text-xs space-y-0.5">
                  <p className="font-bold text-[#f0d068]">{locale === 'ar' ? n.title_ar : n.title_fr}</p>
                  <p className="text-[#d4d1c9]">{locale === 'ar' ? n.body_ar : n.body_fr}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
