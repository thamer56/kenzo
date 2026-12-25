'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  MapPin,
  Navigation,
  Phone,
  QrCode,
  Star,
  User,
} from 'lucide-react';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { getDirectionsUrl } from '@/lib/geo';
import { createClient } from '@/lib/supabase/client';
import { formatMoney } from '@/lib/utils';
import { buildWhatsAppShareUrl } from '@/lib/whatsapp';
import type { Barber, Review, Service } from '@/types/database';

interface SlotOption {
  startTime: string;
  endTime: string;
}

export default function BarberPublicProfilePage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug;
  const { t, locale } = useLanguage();

  const [barber, setBarber] = useState<Barber | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [employees, setEmployees] = useState<Array<{ id: string; slug: string; display_name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedBarberId, setSelectedBarberId] = useState<string>('');
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string>('');

  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [mode, setMode] = useState<'guest' | 'account'>('guest');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    referenceCode: string;
    trackingCode: string;
    date: string;
    time: string;
    serviceName: string;
    price: number;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [waitlistDone, setWaitlistDone] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setIsLoggedIn(true);
        setMode('account');
        supabase
          .from('profiles')
          .select('first_name, last_name, phone')
          .eq('id', data.user.id)
          .maybeSingle()
          .then(({ data: p }) => {
            if (p) {
              setFirstName(p.first_name || '');
              setLastName(p.last_name || '');
              setPhone(p.phone || '');
            }
          });
      }
    });
  }, []);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    fetch(`/api/barbers/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Not found');
        setBarber(data.barber);
        setReviews(data.reviews || []);
        setEmployees(data.salonEmployees || []);
        setSelectedBarberId(data.barber.id);
        if (data.barber.services?.length > 0) {
          setSelectedService(data.barber.services[0]);
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [slug]);

  useEffect(() => {
    const activeBarberId = selectedBarberId || barber?.id;
    if (!activeBarberId || !selectedService || !selectedDate) return;
    setSlotsLoading(true);
    setSelectedSlot('');
    fetch(
      `/api/availability?barberId=${encodeURIComponent(activeBarberId)}&serviceId=${encodeURIComponent(
        selectedService.id
      )}&date=${encodeURIComponent(selectedDate)}`
    )
      .then((res) => res.json())
      .then((data) => setSlots(data.slots || []))
      .finally(() => setSlotsLoading(false));
  }, [selectedBarberId, barber?.id, selectedService, selectedDate]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!barber || !selectedService || !selectedSlot) return;
    setSubmitting(true);
    setBookingError(null);
    try {
      const res = await fetch('/api/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          barberId: selectedBarberId || barber.id,
          serviceId: selectedService.id,
          date: selectedDate,
          startTime: selectedSlot,
          mode,
          firstName,
          lastName,
          phone,
          notes,
          whatsappOptIn,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBookingError(data.error || t.barberProfile.errorBooking);
        return;
      }
      setConfirmation({
        referenceCode: data.appointment.reference_code,
        trackingCode: data.trackingCode,
        date: data.appointment.appointment_date,
        time: data.appointment.start_time.slice(0, 5),
        serviceName: data.appointment.service_name_snapshot,
        price: data.appointment.price_snapshot,
      });
    } catch {
      setBookingError(t.barberProfile.errorBooking);
    } finally {
      setSubmitting(false);
    }
  };

  const handleWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!barber) return;
    const res = await fetch('/api/waitlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        barberId: selectedBarberId || barber.id,
        serviceId: selectedService?.id ?? null,
        clientName: `${firstName} ${lastName}`.trim() || firstName,
        clientPhone: phone,
        desiredDate: selectedDate,
        whatsappOptIn,
      }),
    });
    if (res.ok) {
      setWaitlistDone(true);
      setWaitlistOpen(false);
    }
  };

  const qrUrl = useMemo(() => `/api/qr/${encodeURIComponent(slug || '')}`, [slug]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-center text-[#a8a49c]">
        {t.dashboard.loading}
      </div>
    );
  }

  if (error || !barber) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center space-y-4">
        <p className="text-lg font-bold text-rose-300">
          {locale === 'ar' ? 'لم يتم العثور على هذا الحلاق أو ملفه غير منشور بعد.' : 'Barbier introuvable ou non publié.'}
        </p>
        <Link href="/explore" className="gold-btn inline-block rounded-xl px-5 py-2.5 text-sm">
          {t.nav.explore}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-8">
      {/* Header Card */}
      <div className="kenzo-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3 py-0.5 text-xs font-bold text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {t.explore.verified}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold">{barber.salon_name || barber.display_name}</h1>
          <p className="text-sm text-[#d4d1c9] flex items-center gap-2">
            <User className="h-4 w-4 text-[#d4af37]" />
            {barber.display_name}
          </p>
          <p className="text-xs text-[#a8a49c] flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-[#d4af37]" />
              {barber.address}, {barber.city}, {barber.region}
            </span>
            <span className="inline-flex items-center gap-1">
              <Phone className="h-3.5 w-3.5 text-[#d4af37]" />
              <span dir="ltr">{barber.phone}</span>
            </span>
            <span className="inline-flex items-center gap-1 text-[#f0d068] font-bold">
              <Star className="h-3.5 w-3.5 fill-[#d4af37]" />
              {Number(barber.rating_avg || 0).toFixed(1)} ({barber.rating_count} {t.explore.reviews})
            </span>
          </p>
          {barber.bio && <p className="text-sm text-[#a8a49c] pt-1 max-w-2xl">{barber.bio}</p>}
        </div>

        <div className="flex flex-col items-center gap-2 shrink-0">
          {barber.location && (
            <a
              href={getDirectionsUrl(barber.location.latitude, barber.location.longitude)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-[#d4af37]/35 bg-[#151518] px-4 py-2 text-xs font-bold text-[#f0d068]"
            >
              <Navigation className="h-3.5 w-3.5" />
              {t.explore.directions}
            </a>
          )}
          <div className="text-[11px] text-[#a8a49c] text-center">
            {t.barberProfile.minCancelHours.replace('{hours}', String(barber.cancellation_min_hours))}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Booking Engine */}
        <div className="lg:col-span-7 space-y-6">
          {confirmation ? (
            <div className="kenzo-card p-6 border-emerald-500/40 space-y-4">
              <div className="flex items-center gap-2.5 text-emerald-300">
                <CheckCircle2 className="h-6 w-6" />
                <h2 className="text-xl font-extrabold">{t.barberProfile.bookingSuccessTitle}</h2>
              </div>
              <div className="grid sm:grid-cols-2 gap-3 text-sm bg-[#101014] rounded-xl p-4 border border-white/10">
                <div>
                  <span className="text-xs text-[#a8a49c]">{t.barberProfile.referenceLabel}</span>
                  <p className="font-mono font-bold text-[#f0d068]" dir="ltr">
                    {confirmation.referenceCode}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-[#a8a49c]">{t.dashboard.time}</span>
                  <p className="font-bold">
                    {confirmation.date} • {confirmation.time}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-[#a8a49c]">{t.dashboard.service}</span>
                  <p className="font-bold">{confirmation.serviceName}</p>
                </div>
                <div>
                  <span className="text-xs text-[#a8a49c]">{t.dashboard.price}</span>
                  <p className="font-bold text-[#f0d068]">{formatMoney(confirmation.price, locale)}</p>
                </div>
              </div>

              <div className="rounded-xl border border-[#d4af37]/40 bg-[#d4af37]/10 p-4 space-y-2">
                <p className="text-xs font-bold text-[#f0d068]">{t.barberProfile.trackingLabel}</p>
                <div className="flex items-center justify-between gap-2">
                  <code className="text-lg font-mono font-extrabold tracking-widest" dir="ltr">
                    {confirmation.trackingCode}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(confirmation.trackingCode);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#d4af37] text-[#08080a] px-3 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copied ? t.barberProfile.copied : t.barberProfile.copyCode}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={buildWhatsAppShareUrl(
                    barber.whatsapp_number || barber.phone,
                    locale === 'ar'
                      ? `مرحباً ${barber.salon_name || barber.display_name}، قمت بحجز موعد جديد عبر KENZO Life:\nالخدمة: ${confirmation.serviceName}\nالتاريخ: ${confirmation.date}\nالوقت: ${confirmation.time}\nرقم الحجز: ${confirmation.referenceCode}\nالسعر: ${formatMoney(confirmation.price, locale)}`
                      : `Bonjour ${barber.salon_name || barber.display_name}, j’ai réservé sur KENZO Life :\nService : ${confirmation.serviceName}\nDate : ${confirmation.date}\nHeure : ${confirmation.time}\nRéf : ${confirmation.referenceCode}\nPrix : ${formatMoney(confirmation.price, locale)}`
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-[#08080a] hover:bg-emerald-400 transition-colors"
                >
                  {locale === 'ar' ? 'إرسال التأكيد عبر WhatsApp' : 'Envoyer sur WhatsApp'}
                </a>
                <Link href="/track" className="inline-block text-xs font-bold text-[#f0d068] underline">
                  {t.nav.track} →
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleBook} className="kenzo-card p-6 space-y-5">
              <h2 className="text-xl font-extrabold flex items-center gap-2">
                <Calendar className="h-5 w-5 text-[#d4af37]" />
                {t.barberProfile.bookTitle}
              </h2>

              {!barber.accepts_bookings && (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
                  {t.barberProfile.statusUnavailable}
                </p>
              )}

              {/* Multi-employee selector if salon has >1 barber */}
              {employees.length > 1 && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#a8a49c]">{t.barberProfile.employeeSelect}</label>
                  <select
                    value={selectedBarberId}
                    onChange={(e) => setSelectedBarberId(e.target.value)}
                    className="kenzo-input"
                  >
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.display_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Services */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#a8a49c]">{t.barberProfile.chooseService}</label>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {(barber.services || []).map((svc) => {
                    const active = selectedService?.id === svc.id;
                    return (
                      <button
                        type="button"
                        key={svc.id}
                        onClick={() => setSelectedService(svc)}
                        className={`text-start rounded-xl border p-3 transition-colors cursor-pointer ${
                          active
                            ? 'border-[#d4af37] bg-[#d4af37]/15'
                            : 'border-white/10 bg-[#101014] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold text-sm">{svc.name_fr || svc.name}</span>
                          <span className="font-extrabold text-sm text-[#f0d068] whitespace-nowrap">
                            {formatMoney(svc.price, locale, svc.currency)}
                          </span>
                        </div>
                        <p className="text-xs text-[#a8a49c] mt-1 flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {svc.duration_minutes} {t.barberProfile.minutes}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Date */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#a8a49c]">{t.barberProfile.chooseDate}</label>
                <input
                  type="date"
                  value={selectedDate}
                  min={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="kenzo-input"
                  required
                />
              </div>

              {/* Time Slots */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#a8a49c]">{t.barberProfile.chooseTime}</label>
                {slotsLoading ? (
                  <p className="text-xs text-[#a8a49c]">{t.barberProfile.loadingSlots}</p>
                ) : slots.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-[#101014] p-4 space-y-2">
                    <p className="text-xs text-[#a8a49c]">{t.barberProfile.noSlots}</p>
                    {waitlistDone ? (
                      <p className="text-xs text-emerald-300 font-semibold">{t.barberProfile.waitlistSuccess}</p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setWaitlistOpen((v) => !v)}
                        className="text-xs font-bold text-[#f0d068] underline cursor-pointer"
                      >
                        {t.barberProfile.joinWaitlist}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                    {slots.map((slot) => (
                      <button
                        type="button"
                        key={slot.startTime}
                        onClick={() => setSelectedSlot(slot.startTime)}
                        className={`rounded-lg border py-2 text-xs font-bold transition-colors cursor-pointer ${
                          selectedSlot === slot.startTime
                            ? 'border-[#d4af37] bg-[#d4af37] text-[#08080a]'
                            : 'border-white/10 bg-[#101014] text-[#f5f3ee] hover:border-[#d4af37]/50'
                        }`}
                        dir="ltr"
                      >
                        {slot.startTime}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Booking Mode */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMode('guest')}
                  className={`rounded-xl border py-2 text-xs font-bold cursor-pointer ${
                    mode === 'guest'
                      ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#f0d068]'
                      : 'border-white/10 text-[#a8a49c]'
                  }`}
                >
                  {t.barberProfile.bookingModeGuest}
                </button>
                <button
                  type="button"
                  disabled={!isLoggedIn}
                  onClick={() => setMode('account')}
                  className={`rounded-xl border py-2 text-xs font-bold cursor-pointer disabled:opacity-40 ${
                    mode === 'account'
                      ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#f0d068]'
                      : 'border-white/10 text-[#a8a49c]'
                  }`}
                >
                  {t.barberProfile.bookingModeAccount}
                </button>
              </div>

              {mode === 'guest' && (
                <p className="text-[11px] text-[#a8a49c]">{t.barberProfile.guestNoPoints}</p>
              )}

              {/* Client fields */}
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder={t.barberProfile.firstName}
                  className="kenzo-input"
                  required={mode === 'guest'}
                />
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder={t.barberProfile.lastName}
                  className="kenzo-input"
                  required={mode === 'guest'}
                />
              </div>

              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={`${t.barberProfile.phone} (+216 ...)`}
                className="kenzo-input"
                dir="ltr"
                required
              />

              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t.barberProfile.notes}
                className="kenzo-input"
              />

              <label className="flex items-start gap-2.5 text-xs text-[#d4d1c9] cursor-pointer">
                <input
                  type="checkbox"
                  checked={whatsappOptIn}
                  onChange={(e) => setWhatsappOptIn(e.target.checked)}
                  className="mt-0.5 accent-[#d4af37]"
                />
                <span>{t.barberProfile.whatsappOptIn}</span>
              </label>

              {bookingError && (
                <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                  {bookingError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || !selectedSlot || !selectedService || !barber.accepts_bookings}
                className="gold-btn w-full rounded-xl py-3 text-sm cursor-pointer"
              >
                {submitting ? t.dashboard.saving : t.barberProfile.confirmBooking}
              </button>
            </form>
          )}

          {/* Waitlist quick form */}
          {waitlistOpen && (
            <form onSubmit={handleWaitlist} className="kenzo-card p-5 space-y-3 border-[#d4af37]/35">
              <h3 className="font-bold text-sm">{t.barberProfile.joinWaitlist}</h3>
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder={t.barberProfile.firstName}
                  className="kenzo-input"
                  required
                />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={t.barberProfile.phone}
                  className="kenzo-input"
                  dir="ltr"
                  required
                />
              </div>
              <button type="submit" className="gold-btn rounded-xl px-5 py-2 text-xs cursor-pointer">
                {t.barberProfile.joinWaitlist}
              </button>
            </form>
          )}
        </div>

        {/* Right: Gallery (max 2), QR Code, Reviews */}
        <div className="lg:col-span-5 space-y-6">
          {/* Gallery */}
          <div className="kenzo-card p-5 space-y-3">
            <h3 className="font-bold text-base">{t.barberProfile.galleryTitle}</h3>
            {barber.photos && barber.photos.length > 0 ? (
              <div className="grid grid-cols-2 gap-3">
                {barber.photos.slice(0, 2).map((p) => (
                  <img
                    key={p.id}
                    src={p.public_url}
                    alt={p.caption || barber.display_name}
                    className="h-40 w-full rounded-xl object-cover border border-white/10"
                  />
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#76726b]">{t.dashboard.empty}</p>
            )}
          </div>

          {/* Permanent QR Code */}
          <div className="kenzo-card p-5 space-y-3 text-center">
            <h3 className="font-bold text-base flex items-center justify-center gap-2">
              <QrCode className="h-4 w-4 text-[#d4af37]" />
              {t.barberProfile.qrTitle}
            </h3>
            <img
              src={qrUrl}
              alt={`QR Code ${barber.slug}`}
              className="mx-auto h-40 w-40 rounded-xl bg-[#f5f3ee] p-2 border border-[#d4af37]/40"
            />
            <p className="text-[11px] text-[#a8a49c]">{t.barberProfile.qrHint}</p>
            <a
              href={qrUrl}
              download={`kenzolife-${barber.slug}.png`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#d4af37]/35 px-3 py-1.5 text-xs font-bold text-[#f0d068]"
            >
              <Download className="h-3.5 w-3.5" />
              {t.barberProfile.downloadQr}
            </a>
          </div>

          {/* Reviews */}
          <div className="kenzo-card p-5 space-y-3">
            <h3 className="font-bold text-base">{t.barberProfile.reviewsTitle}</h3>
            {reviews.length === 0 ? (
              <p className="text-xs text-[#76726b]">{t.barberProfile.noReviews}</p>
            ) : (
              <div className="space-y-3 max-h-72 overflow-y-auto pe-1">
                {reviews.map((r) => (
                  <div key={r.id} className="rounded-xl bg-[#101014] border border-white/10 p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-0.5 text-[#d4af37]">
                        {Array.from({ length: r.rating }).map((_, idx) => (
                          <Star key={idx} className="h-3.5 w-3.5 fill-[#d4af37]" />
                        ))}
                      </div>
                      <span className="text-[10px] text-[#76726b]">
                        {new Date(r.created_at).toLocaleDateString(locale === 'ar' ? 'ar-TN' : 'fr-FR')}
                      </span>
                    </div>
                    {r.comment && <p className="text-xs text-[#d4d1c9]">{r.comment}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
