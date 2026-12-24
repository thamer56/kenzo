'use client';

import React, { useState } from 'react';
import { Calendar, MapPin, Search, ShieldCheck, XCircle } from 'lucide-react';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatMoney, formatTimeShort } from '@/lib/utils';
import type { Appointment } from '@/types/database';

export default function TrackBookingPage() {
  const { t, locale } = useLanguage();
  const [trackingCode, setTrackingCode] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    appointment: Appointment;
    canCancel: boolean;
    cancellationMinHours: number;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelMessage, setCancelMessage] = useState<string | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setCancelMessage(null);
    try {
      const res = await fetch('/api/appointments/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trackingCode, phone }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResult(null);
        setError(data.error || t.track.notFound);
        return;
      }
      setResult(data);
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    if (!result) return;
    if (!window.confirm(t.track.cancelConfirm)) return;
    setCancelling(true);
    setError(null);
    try {
      const res = await fetch('/api/appointments/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trackingCode, phone, reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.track.cancelBlocked);
        return;
      }
      setResult({
        ...result,
        canCancel: false,
        appointment: { ...result.appointment, status: data.status },
      });
      setCancelMessage(
        locale === 'ar'
          ? 'تم إلغاء الموعد بنجاح وتحرير التوقيت.'
          : 'Rendez-vous annulé et créneau libéré avec succès.'
      );
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6 space-y-6">
      <div className="text-center space-y-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold">{t.track.title}</h1>
        <p className="text-sm text-[#a8a49c]">{t.track.subtitle}</p>
      </div>

      <form onSubmit={handleSearch} className="kenzo-card p-6 space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[#a8a49c]">{t.track.trackingCode}</label>
          <input
            type="text"
            value={trackingCode}
            onChange={(e) => setTrackingCode(e.target.value)}
            placeholder="XXXXX-XXXXX"
            className="kenzo-input font-mono uppercase tracking-widest"
            dir="ltr"
            required
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[#a8a49c]">{t.track.phone}</label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+216 XX XXX XXX"
            className="kenzo-input"
            dir="ltr"
            required
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="gold-btn w-full rounded-xl py-3 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Search className="h-4 w-4" />
          {loading ? t.track.searching : t.track.search}
        </button>

        <p className="text-[11px] text-[#76726b] flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-[#d4af37] shrink-0" />
          <span>{t.track.securityNote}</span>
        </p>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {cancelMessage && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200">
          {cancelMessage}
        </div>
      )}

      {result && (
        <div className="kenzo-card p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-[#a8a49c] font-mono" dir="ltr">
                {result.appointment.reference_code}
              </p>
              <h2 className="text-xl font-extrabold mt-0.5">
                {result.appointment.barber?.salon_name || result.appointment.barber?.display_name}
              </h2>
            </div>
            <StatusBadge status={result.appointment.status} locale={locale} />
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-sm bg-[#101014] rounded-xl p-4 border border-white/10">
            <div>
              <span className="text-xs text-[#a8a49c]">{t.dashboard.client}</span>
              <p className="font-bold">{result.appointment.client_name_snapshot}</p>
            </div>
            <div>
              <span className="text-xs text-[#a8a49c]">{t.dashboard.service}</span>
              <p className="font-bold">{result.appointment.service_name_snapshot}</p>
            </div>
            <div>
              <span className="text-xs text-[#a8a49c]">{t.dashboard.date}</span>
              <p className="font-bold flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-[#d4af37]" />
                {result.appointment.appointment_date} • {formatTimeShort(result.appointment.start_time)}–
                {formatTimeShort(result.appointment.end_time)}
              </p>
            </div>
            <div>
              <span className="text-xs text-[#a8a49c]">{t.dashboard.price}</span>
              <p className="font-bold text-[#f0d068]">
                {formatMoney(result.appointment.price_snapshot, locale, result.appointment.currency_snapshot)}
              </p>
            </div>
            {result.appointment.barber?.address && (
              <div className="sm:col-span-2">
                <span className="text-xs text-[#a8a49c] flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-[#d4af37]" />
                  {result.appointment.barber.address}, {result.appointment.barber.city}
                </span>
              </div>
            )}
          </div>

          {result.canCancel ? (
            <div className="space-y-3 pt-2 border-t border-white/10">
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t.track.cancelReason}
                className="kenzo-input"
              />
              <button
                type="button"
                disabled={cancelling}
                onClick={handleCancel}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 py-2.5 text-sm font-bold text-rose-200 hover:bg-rose-500/20 cursor-pointer"
              >
                <XCircle className="h-4 w-4" />
                {t.track.cancelBtn}
              </button>
            </div>
          ) : (
            (result.appointment.status === 'pending' || result.appointment.status === 'confirmed') && (
              <p className="text-xs text-amber-300">{t.track.cancelBlocked}</p>
            )
          )}
        </div>
      )}
    </div>
  );
}
