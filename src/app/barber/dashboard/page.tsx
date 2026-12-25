'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  Calendar,
  Clock,
  CreditCard,
  Crosshair,
  Download,
  Image as ImageIcon,
  MapPin,
  Plus,
  QrCode,
  Scissors,
  ShoppingBag,
  Trash2,
  User,
} from 'lucide-react';
import { BarberStatsCharts } from '@/components/barber/BarberStatsCharts';
import { BarberMap } from '@/components/map/BarberMap';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { SetupBanner } from '@/components/ui/SetupBanner';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { DAY_NAMES } from '@/lib/i18n/dictionary';
import { compressImageFile } from '@/lib/image-compress';
import { createClient } from '@/lib/supabase/client';
import { formatMoney, formatTimeShort } from '@/lib/utils';
import { buildWhatsAppShareUrl } from '@/lib/whatsapp';
import {
  SUBSCRIPTION_PLANS,
  TECHNICAL_SERVICE_PRESETS,
  TUNISIA_REGIONS,
  type Appointment,
  type AppointmentStatus,
  type Barber,
  type BarberBreak,
  type BarberPhoto,
  type Service,
  type SpecialAvailability,
  type WorkingHour,
} from '@/types/database';

type TabKey =
  | 'appointments'
  | 'profile'
  | 'services'
  | 'schedule'
  | 'gallery'
  | 'qr'
  | 'finances'
  | 'shop'
  | 'subscription';

interface ExpenseRow {
  id: string;
  description: string;
  category: string;
  amount: number;
  expense_date: string;
}

interface ProductRow {
  id: string;
  name: string;
  sale_price: number;
  cost_price: number;
  stock_quantity: number;
  is_active: boolean;
}

interface SubRow {
  id: string;
  plan_code: string;
  price_tnd: number;
  starts_at: string;
  expires_at: string;
  status: string;
}

export default function BarberDashboardPage() {
  const { t, locale } = useLanguage();
  const [tab, setTab] = useState<TabKey>('appointments');
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [barber, setBarber] = useState<Barber | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Domain states
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [workingHours, setWorkingHours] = useState<WorkingHour[]>([]);
  const [breaks, setBreaks] = useState<BarberBreak[]>([]);
  const [specials, setSpecials] = useState<SpecialAvailability[]>([]);
  const [photos, setPhotos] = useState<BarberPhoto[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubRow[]>([]);

  // Profile form
  const [profileForm, setProfileForm] = useState({
    first_name: '',
    last_name: '',
    display_name: '',
    bio: '',
    phone: '',
    whatsapp_number: '',
    salon_name: '',
    address: '',
    city: '',
    region: 'Tunis',
    cancellation_min_hours: 3,
    accepts_bookings: true,
  });
  const [gpsPos, setGpsPos] = useState<[number, number] | null>(null);
  const [addressQuery, setAddressQuery] = useState('');

  // Service form
  const [newSvc, setNewSvc] = useState({ name: '', price: '', duration: '30', category: 'coupe' });

  // Break & special availability forms
  const [newBreak, setNewBreak] = useState({ label: 'Pause déjeuner', start_time: '12:00', end_time: '14:00' });
  const [newSpecial, setNewSpecial] = useState({ date: '', is_closed: true, start_time: '09:00', end_time: '18:00', reason: '' });

  // Expense & Product forms
  const [newExpense, setNewExpense] = useState({ description: '', amount: '', category: 'general' });
  const [newProduct, setNewProduct] = useState({ name: '', sale_price: '', cost_price: '', stock_quantity: '1' });

  // Gallery upload preview
  const [previewSlot, setPreviewSlot] = useState<1 | 2>(1);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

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
    setUserId(auth.user.id);

    const { data: barberRow } = await supabase
      .from('barbers')
      .select('*, location:barber_locations(*)')
      .eq('profile_id', auth.user.id)
      .maybeSingle();

    if (!barberRow) {
      setAuthorized(false);
      setLoading(false);
      return;
    }

    setAuthorized(true);
    const loc = Array.isArray(barberRow.location) ? barberRow.location[0] : barberRow.location;
    setBarber({ ...barberRow, location: loc || null } as Barber);
    setProfileForm({
      first_name: barberRow.first_name || '',
      last_name: barberRow.last_name || '',
      display_name: barberRow.display_name || '',
      bio: barberRow.bio || '',
      phone: barberRow.phone || '',
      whatsapp_number: barberRow.whatsapp_number || '',
      salon_name: barberRow.salon_name || '',
      address: barberRow.address || '',
      city: barberRow.city || '',
      region: barberRow.region || 'Tunis',
      cancellation_min_hours: barberRow.cancellation_min_hours ?? 3,
      accepts_bookings: barberRow.accepts_bookings ?? true,
    });
    if (loc?.latitude && loc?.longitude) {
      setGpsPos([loc.latitude, loc.longitude]);
    }

    const bId = barberRow.id;
    const [aRes, sRes, whRes, brRes, spRes, phRes, exRes, prRes, subRes] = await Promise.all([
      supabase.from('appointments').select('*').eq('barber_id', bId).order('appointment_date', { ascending: false }).order('start_time', { ascending: true }),
      supabase.from('services').select('*').eq('barber_id', bId).order('sort_order', { ascending: true }),
      supabase.from('working_hours').select('*').eq('barber_id', bId).order('day_of_week', { ascending: true }),
      supabase.from('breaks').select('*').eq('barber_id', bId).order('start_time', { ascending: true }),
      supabase.from('special_availability').select('*').eq('barber_id', bId).order('date', { ascending: true }),
      supabase.from('barber_photos').select('*').eq('barber_id', bId).order('slot_index', { ascending: true }),
      supabase.from('expenses').select('*').eq('barber_id', bId).order('expense_date', { ascending: false }),
      supabase.from('products').select('*').eq('barber_id', bId).order('created_at', { ascending: false }),
      supabase.from('subscriptions').select('*').eq('barber_id', bId).order('created_at', { ascending: false }),
    ]);

    setAppointments((aRes.data as Appointment[]) || []);
    setServices((sRes.data as Service[]) || []);

    // Initialize default 7-day grid if empty
    const existingWh = (whRes.data as WorkingHour[]) || [];
    const fullWeek: WorkingHour[] = [0, 1, 2, 3, 4, 5, 6].map((day) => {
      const found = existingWh.find((w) => w.day_of_week === day);
      return (
        found || {
          barber_id: bId,
          day_of_week: day,
          is_working: day !== 0,
          start_time: '09:00',
          end_time: '18:00',
          slot_interval_minutes: 15,
        }
      );
    });
    setWorkingHours(fullWeek);
    setBreaks((brRes.data as BarberBreak[]) || []);
    setSpecials((spRes.data as SpecialAvailability[]) || []);
    setPhotos((phRes.data as BarberPhoto[]) || []);
    setExpenses((exRes.data as ExpenseRow[]) || []);
    setProducts((prRes.data as ProductRow[]) || []);
    setSubscriptions((subRes.data as SubRow[]) || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Supabase Realtime updates for barber appointments
  useEffect(() => {
    if (!barber?.id) return;
    const supabase = createClient();
    if (!supabase) return;
    const channel = supabase
      .channel(`barber-appts-${barber.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'appointments', filter: `barber_id=eq.${barber.id}` },
        () => loadAll()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [barber?.id, loadAll]);

  const updateApptStatus = async (appt: Appointment, nextStatus: AppointmentStatus) => {
    const supabase = createClient();
    if (!supabase) return;
    const payload: Record<string, unknown> = { status: nextStatus };
    if (nextStatus === 'completed') payload.completed_at = new Date().toISOString();
    const { error } = await supabase.from('appointments').update(payload).eq('id', appt.id);
    if (error) {
      setNotice(error.message);
      return;
    }
    setNotice(t.dashboard.saved);
    loadAll();
  };

  const markApptPaid = async (appt: Appointment) => {
    const supabase = createClient();
    if (!supabase || !barber) return;
    await supabase
      .from('appointments')
      .update({ payment_status: 'paid', paid_amount: appt.price_snapshot })
      .eq('id', appt.id);
    await supabase.from('transactions').insert({
      barber_id: barber.id,
      salon_id: barber.salon_id,
      appointment_id: appt.id,
      type: 'appointment_payment',
      status: 'paid',
      amount: appt.price_snapshot,
      currency: appt.currency_snapshot,
      note: `${appt.service_name_snapshot} (${appt.reference_code})`,
    });
    setNotice(t.dashboard.saved);
    loadAll();
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = createClient();
    if (!supabase || !barber) return;

    const { error } = await supabase
      .from('barbers')
      .update({
        ...profileForm,
        display_name: profileForm.display_name || `${profileForm.first_name} ${profileForm.last_name}`.trim(),
      })
      .eq('id', barber.id);

    if (error) {
      setNotice(error.message);
      return;
    }

    if (gpsPos) {
      await supabase.from('barber_locations').upsert(
        {
          barber_id: barber.id,
          latitude: gpsPos[0],
          longitude: gpsPos[1],
          full_address: profileForm.address || `${profileForm.city}, ${profileForm.region}`,
          city: profileForm.city,
          region: profileForm.region,
          provider: 'osm',
        },
        { onConflict: 'barber_id' }
      );
      if (barber.is_validated) {
        await supabase.from('barbers').update({ is_published: true }).eq('id', barber.id);
      }
    }

    setNotice(t.dashboard.saved);
    loadAll();
  };

  const reverseGeocodeAndFill = async (lat: number, lng: number) => {
    setGpsPos([lat, lng]);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&accept-language=${locale}`
      );
      const data = await res.json();
      if (data?.display_name) {
        const addr = data.address || {};
        const city =
          addr.city || addr.town || addr.village || addr.municipality || addr.suburb || addr.county || '';
        const rawState = String(addr.state || addr.region || '').toLowerCase();
        const matchedRegion = TUNISIA_REGIONS.find(
          (r) => rawState.includes(r.toLowerCase()) || r.toLowerCase().includes(rawState)
        );
        setAddressQuery(data.display_name);
        setProfileForm((p) => ({
          ...p,
          address: data.display_name,
          city: city || p.city,
          region: matchedRegion || p.region,
        }));
      }
    } catch {
      // Keep coordinates even if reverse geocoding is temporarily unavailable
    }
  };

  const handleDetectLocation = () => {
    if (!navigator.geolocation) {
      setNotice(locale === 'ar' ? 'المتصفح لا يدعم تحديد الموقع.' : 'Géolocalisation non supportée.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        reverseGeocodeAndFill(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        setNotice(
          locale === 'ar'
            ? 'يرجى السماح بالوصول إلى الموقع الجغرافي في المتصفح.'
            : 'Veuillez autoriser la localisation dans votre navigateur.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSearchAddress = async () => {
    if (!addressQuery.trim()) return;
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&q=${encodeURIComponent(
          `${addressQuery}, Tunisia`
        )}`
      );
      const data = await res.json();
      if (data?.[0]) {
        const hit = data[0];
        const lat = Number(hit.lat);
        const lng = Number(hit.lon);
        const addr = hit.address || {};
        const city =
          addr.city || addr.town || addr.village || addr.municipality || addr.suburb || addr.county || '';
        const rawState = String(addr.state || addr.region || '').toLowerCase();
        const matchedRegion = TUNISIA_REGIONS.find(
          (r) => rawState.includes(r.toLowerCase()) || r.toLowerCase().includes(rawState)
        );
        setGpsPos([lat, lng]);
        setProfileForm((p) => ({
          ...p,
          address: hit.display_name || addressQuery,
          city: city || p.city,
          region: matchedRegion || p.region,
        }));
      } else {
        setNotice(locale === 'ar' ? 'لم يتم العثور على هذا العنوان.' : 'Adresse introuvable.');
      }
    } catch {
      setNotice(locale === 'ar' ? 'تعذر البحث عن العنوان حالياً.' : 'Recherche d’adresse indisponible.');
    }
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = createClient();
    if (!supabase || !barber) return;
    const { error } = await supabase.from('services').insert({
      barber_id: barber.id,
      salon_id: barber.salon_id,
      name: newSvc.name,
      name_fr: newSvc.name,
      name_ar: newSvc.name,
      category: newSvc.category,
      price: Number(newSvc.price),
      duration_minutes: Number(newSvc.duration),
      currency: 'TND',
      is_active: true,
    });
    if (error) {
      setNotice(error.message);
      return;
    }
    setNewSvc({ name: '', price: '', duration: '30', category: 'coupe' });
    loadAll();
  };

  const handleSaveWorkingHours = async () => {
    const supabase = createClient();
    if (!supabase || !barber) return;
    const rows = workingHours.map((w) => ({
      barber_id: barber.id,
      day_of_week: w.day_of_week,
      is_working: w.is_working,
      start_time: w.is_working ? (w.start_time || '09:00').slice(0, 5) : null,
      end_time: w.is_working ? (w.end_time || '18:00').slice(0, 5) : null,
      slot_interval_minutes: w.slot_interval_minutes || 15,
    }));
    const { error } = await supabase.from('working_hours').upsert(rows, { onConflict: 'barber_id,day_of_week' });
    setNotice(error ? error.message : t.dashboard.saved);
    loadAll();
  };

  const handleAddBreak = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = createClient();
    if (!supabase || !barber) return;
    const { error } = await supabase.from('breaks').insert({
      barber_id: barber.id,
      day_of_week: null,
      label: newBreak.label,
      start_time: newBreak.start_time,
      end_time: newBreak.end_time,
    });
    if (error) setNotice(error.message);
    else loadAll();
  };

  const handleAddSpecial = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = createClient();
    if (!supabase || !barber || !newSpecial.date) return;
    const { error } = await supabase.from('special_availability').upsert(
      {
        barber_id: barber.id,
        date: newSpecial.date,
        is_closed: newSpecial.is_closed,
        start_time: newSpecial.is_closed ? null : newSpecial.start_time,
        end_time: newSpecial.is_closed ? null : newSpecial.end_time,
        reason: newSpecial.reason || null,
      },
      { onConflict: 'barber_id,date' }
    );
    if (error) setNotice(error.message);
    else loadAll();
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !barber || !userId) return;
    const supabase = createClient();
    if (!supabase) return;

    setUploadingPhoto(true);
    try {
      const compressed = await compressImageFile(file);
      const storagePath = `${userId}/slot-${previewSlot}-${Date.now()}.webp`;
      const { error: upErr } = await supabase.storage
        .from('barber-gallery')
        .upload(storagePath, compressed, { upsert: true, contentType: 'image/webp' });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from('barber-gallery').getPublicUrl(storagePath);
      const existing = photos.find((p) => p.slot_index === previewSlot);
      if (existing) {
        await supabase.from('barber_photos').delete().eq('id', existing.id);
      }
      await supabase.from('barber_photos').insert({
        barber_id: barber.id,
        storage_path: storagePath,
        public_url: pub.publicUrl,
        slot_index: previewSlot,
        size_bytes: compressed.size,
        mime_type: 'image/webp',
      });
      setNotice(t.dashboard.saved);
      loadAll();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = createClient();
    if (!supabase || !barber) return;
    await supabase.from('expenses').insert({
      barber_id: barber.id,
      salon_id: barber.salon_id,
      description: newExpense.description,
      amount: Number(newExpense.amount),
      category: newExpense.category,
    });
    setNewExpense({ description: '', amount: '', category: 'general' });
    loadAll();
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = createClient();
    if (!supabase || !barber) return;
    await supabase.from('products').insert({
      barber_id: barber.id,
      salon_id: barber.salon_id,
      name: newProduct.name,
      sale_price: Number(newProduct.sale_price),
      cost_price: Number(newProduct.cost_price || 0),
      stock_quantity: Number(newProduct.stock_quantity || 0),
    });
    setNewProduct({ name: '', sale_price: '', cost_price: '', stock_quantity: '1' });
    loadAll();
  };

  const handleRecordSale = async (productId: string) => {
    const supabase = createClient();
    if (!supabase) return;
    const { error } = await supabase.rpc('create_shop_order', {
      p_product_id: productId,
      p_quantity: 1,
      p_buyer_name: 'Client comptoir',
    });
    if (error) setNotice(error.message);
    else {
      setNotice(t.dashboard.saved);
      loadAll();
    }
  };

  // Financial & stats calculations
  const analytics = useMemo(() => {
    const completed = appointments.filter((a) => a.status === 'completed');
    const paid = appointments.filter((a) => a.payment_status === 'paid');
    const cancelled = appointments.filter(
      (a) => a.status === 'cancelled_by_client' || a.status === 'cancelled_by_barber'
    );
    const noShows = appointments.filter((a) => a.status === 'no_show');
    const reservedTotal = appointments.reduce((s, a) => s + Number(a.price_snapshot || 0), 0);
    const completedTotal = completed.reduce((s, a) => s + Number(a.price_snapshot || 0), 0);
    const paidTotal = paid.reduce((s, a) => s + Number(a.paid_amount || a.price_snapshot || 0), 0);
    const expensesTotal = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);

    const byDate = new Map<string, { date: string; count: number; revenue: number }>();
    const byService = new Map<string, { name: string; count: number; revenue: number }>();
    appointments.forEach((a) => {
      const d = byDate.get(a.appointment_date) || { date: a.appointment_date.slice(5), count: 0, revenue: 0 };
      d.count += 1;
      if (a.status === 'completed') d.revenue += Number(a.price_snapshot || 0);
      byDate.set(a.appointment_date, d);

      const sv = byService.get(a.service_name_snapshot) || {
        name: a.service_name_snapshot,
        count: 0,
        revenue: 0,
      };
      sv.count += 1;
      if (a.status === 'completed') sv.revenue += Number(a.price_snapshot || 0);
      byService.set(a.service_name_snapshot, sv);
    });

    return {
      reservedTotal,
      completedTotal,
      paidTotal,
      expensesTotal,
      netProfit: paidTotal - expensesTotal,
      cancelRate: appointments.length ? Math.round((cancelled.length / appointments.length) * 100) : 0,
      noShowRate: appointments.length ? Math.round((noShows.length / appointments.length) * 100) : 0,
      dailyAppointments: Array.from(byDate.values()).slice(0, 14).reverse(),
      topServices: Array.from(byService.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 6),
    };
  }, [appointments, expenses]);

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

  if (!authorized || !barber) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <Scissors className="h-10 w-10 text-[#d4af37] mx-auto" />
        <h1 className="text-2xl font-extrabold">{t.spaces.barberTitle}</h1>
        <p className="text-sm text-[#a8a49c]">
          {locale === 'ar'
            ? 'سجّل الدخول بحساب حلاق لإدارة ملفك وحجوزاتك وخدماتك.'
            : 'Connectez-vous avec un compte barbier pour gérer votre salon.'}
        </p>
        <div className="flex justify-center gap-3">
          <Link href="/auth/login" className="gold-btn rounded-xl px-5 py-2.5 text-sm">
            {t.nav.login}
          </Link>
          <Link href="/auth/signup" className="rounded-xl border border-white/15 px-5 py-2.5 text-sm font-semibold">
            {t.nav.signup}
          </Link>
        </div>
      </div>
    );
  }

  const tabs: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'appointments', label: t.dashboard.tabs.appointments, icon: Calendar },
    { key: 'profile', label: t.dashboard.tabs.profile, icon: User },
    { key: 'services', label: t.dashboard.tabs.services, icon: Scissors },
    { key: 'schedule', label: t.dashboard.tabs.schedule, icon: Clock },
    { key: 'gallery', label: t.dashboard.tabs.gallery, icon: ImageIcon },
    { key: 'qr', label: t.dashboard.tabs.qr, icon: QrCode },
    { key: 'finances', label: t.dashboard.tabs.finances, icon: BarChart3 },
    { key: 'shop', label: t.dashboard.tabs.shop, icon: ShoppingBag },
    { key: 'subscription', label: t.dashboard.tabs.subscription, icon: CreditCard },
  ];

  const qrUrl = `/api/qr/${encodeURIComponent(barber.slug)}`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold">{barber.salon_name || barber.display_name}</h1>
          <p className="text-xs text-[#a8a49c]" dir="ltr">
            /barber/{barber.slug}
          </p>
        </div>
        <Link
          href={`/barber/${encodeURIComponent(barber.slug)}`}
          className="rounded-xl border border-[#d4af37]/35 px-4 py-2 text-xs font-bold text-[#f0d068] text-center"
        >
          {locale === 'ar' ? 'عرض الملف العمومي' : 'Voir le profil public'}
        </Link>
      </div>

      {/* Mandatory profile / validation status */}
      <div
        className={`rounded-xl border p-3.5 text-xs font-semibold ${
          barber.is_published && barber.is_validated
            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
            : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
        }`}
      >
        {barber.is_published && barber.is_validated ? t.dashboard.profileComplete : t.dashboard.profileIncomplete}
      </div>

      {notice && (
        <div className="rounded-xl border border-[#d4af37]/40 bg-[#d4af37]/10 p-3 text-xs font-semibold text-[#f0d068]">
          {notice}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-nowrap sm:flex-wrap gap-2 border-b border-white/10 pb-3 overflow-x-auto">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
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

      {/* TAB: APPOINTMENTS */}
      {tab === 'appointments' && (
        <div className="kenzo-card p-5 overflow-x-auto space-y-3">
          {appointments.length === 0 ? (
            <p className="text-sm text-[#76726b]">{t.dashboard.empty}</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-[#a8a49c] border-b border-white/10">
                <tr>
                  <th className="py-2 text-start">{t.dashboard.client}</th>
                  <th className="py-2 text-start">{t.dashboard.service}</th>
                  <th className="py-2 text-start">{t.dashboard.price}</th>
                  <th className="py-2 text-start">{t.dashboard.date}</th>
                  <th className="py-2 text-start">{t.dashboard.status}</th>
                  <th className="py-2 text-start">{t.dashboard.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {appointments.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3">
                      <p className="font-bold">{a.client_name_snapshot}</p>
                      <p className="text-[11px] text-[#76726b]" dir="ltr">
                        {a.client_phone_snapshot}
                      </p>
                    </td>
                    <td className="py-3">{a.service_name_snapshot}</td>
                    <td className="py-3 font-bold text-[#f0d068]">
                      {formatMoney(a.price_snapshot, locale, a.currency_snapshot)}
                    </td>
                    <td className="py-3 text-xs whitespace-nowrap">
                      {a.appointment_date} • {formatTimeShort(a.start_time)}–{formatTimeShort(a.end_time)}
                    </td>
                    <td className="py-3">
                      <StatusBadge status={a.status} locale={locale} />
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {a.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => updateApptStatus(a, 'confirmed')}
                              className="rounded-lg bg-emerald-500/20 text-emerald-300 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                            >
                              {t.dashboard.confirm}
                            </button>
                            <button
                              type="button"
                              onClick={() => updateApptStatus(a, 'refused')}
                              className="rounded-lg bg-rose-500/20 text-rose-300 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                            >
                              {t.dashboard.refuse}
                            </button>
                          </>
                        )}
                        {(a.status === 'pending' || a.status === 'confirmed') && (
                          <>
                            <button
                              type="button"
                              onClick={() => updateApptStatus(a, 'completed')}
                              className="rounded-lg bg-[#d4af37]/20 text-[#f0d068] px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                            >
                              {t.dashboard.complete}
                            </button>
                            <button
                              type="button"
                              onClick={() => updateApptStatus(a, 'no_show')}
                              className="rounded-lg bg-red-500/20 text-red-300 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                            >
                              {t.dashboard.noShow}
                            </button>
                          </>
                        )}
                        {a.status === 'completed' && a.payment_status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => markApptPaid(a)}
                            className="rounded-lg border border-emerald-500/40 text-emerald-300 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                          >
                            {t.dashboard.markPaid}
                          </button>
                        )}
                        <a
                          href={buildWhatsAppShareUrl(
                            a.client_phone_snapshot,
                            locale === 'ar'
                              ? `مرحباً ${a.client_name_snapshot}، تذكير/تأكيد بموعدك في ${barber.salon_name || barber.display_name} (${a.service_name_snapshot}) يوم ${a.appointment_date} على الساعة ${formatTimeShort(a.start_time)} — رقم الحجز: ${a.reference_code}`
                              : `Bonjour ${a.client_name_snapshot}, confirmation/rappel de votre rendez-vous chez ${barber.salon_name || barber.display_name} (${a.service_name_snapshot}) le ${a.appointment_date} à ${formatTimeShort(a.start_time)} — Réf : ${a.reference_code}`
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 px-2.5 py-1 text-[11px] font-bold hover:bg-emerald-500/30"
                        >
                          WhatsApp
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB: PROFILE & GPS */}
      {tab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 kenzo-card p-5 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <input
                value={profileForm.first_name}
                onChange={(e) => setProfileForm((p) => ({ ...p, first_name: e.target.value }))}
                placeholder={t.auth.firstName}
                className="kenzo-input"
                required
              />
              <input
                value={profileForm.last_name}
                onChange={(e) => setProfileForm((p) => ({ ...p, last_name: e.target.value }))}
                placeholder={t.auth.lastName}
                className="kenzo-input"
                required
              />
            </div>
            <input
              value={profileForm.salon_name}
              onChange={(e) => setProfileForm((p) => ({ ...p, salon_name: e.target.value }))}
              placeholder={locale === 'ar' ? 'اسم الصالون' : 'Nom du salon'}
              className="kenzo-input"
              required
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                value={profileForm.phone}
                onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder={t.auth.phone}
                className="kenzo-input"
                dir="ltr"
                required
              />
              <input
                value={profileForm.whatsapp_number}
                onChange={(e) => setProfileForm((p) => ({ ...p, whatsapp_number: e.target.value }))}
                placeholder="WhatsApp (+216 ...)"
                className="kenzo-input"
                dir="ltr"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={profileForm.region}
                onChange={(e) => setProfileForm((p) => ({ ...p, region: e.target.value }))}
                className="kenzo-input"
              >
                {TUNISIA_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <input
                value={profileForm.city}
                onChange={(e) => setProfileForm((p) => ({ ...p, city: e.target.value }))}
                placeholder={locale === 'ar' ? 'المدينة / المعتمدية' : 'Ville'}
                className="kenzo-input"
                required
              />
            </div>
            <input
              value={profileForm.address}
              onChange={(e) => setProfileForm((p) => ({ ...p, address: e.target.value }))}
              placeholder={locale === 'ar' ? 'العنوان الكامل' : 'Adresse complète'}
              className="kenzo-input"
              required
            />
            <textarea
              rows={2}
              value={profileForm.bio}
              onChange={(e) => setProfileForm((p) => ({ ...p, bio: e.target.value }))}
              placeholder={locale === 'ar' ? 'نبذة قصيرة' : 'Présentation'}
              className="kenzo-input"
            />
            <div className="grid grid-cols-2 gap-3 items-center">
              <label className="text-xs text-[#a8a49c]">
                {locale === 'ar' ? 'أقل مهلة للإلغاء (ساعات)' : 'Délai min annulation (h)'}
                <input
                  type="number"
                  min={0}
                  value={profileForm.cancellation_min_hours}
                  onChange={(e) => setProfileForm((p) => ({ ...p, cancellation_min_hours: Number(e.target.value) }))}
                  className="kenzo-input mt-1"
                />
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold pt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={profileForm.accepts_bookings}
                  onChange={(e) => setProfileForm((p) => ({ ...p, accepts_bookings: e.target.checked }))}
                  className="accent-[#d4af37]"
                />
                {locale === 'ar' ? 'قبول الحجوزات مفتوح' : 'Réservations ouvertes'}
              </label>
            </div>
            <button type="submit" className="gold-btn w-full rounded-xl py-3 text-sm cursor-pointer">
              {t.dashboard.save}
            </button>
          </div>

          {/* Interactive GPS Picker (3 methods: auto, map click/drag, address search) */}
          <div className="lg:col-span-6 kenzo-card p-5 space-y-3">
            <h3 className="font-bold text-sm flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-[#d4af37]" />
              {locale === 'ar' ? 'تحديد الموقع GPS (OpenStreetMap)' : 'Sélection GPS (OpenStreetMap)'}
            </h3>
            <div className="flex gap-2">
              <input
                value={addressQuery}
                onChange={(e) => setAddressQuery(e.target.value)}
                placeholder={locale === 'ar' ? 'ابحث بالعنوان...' : 'Rechercher une adresse...'}
                className="kenzo-input"
              />
              <button
                type="button"
                onClick={handleSearchAddress}
                className="rounded-xl border border-white/15 px-3 text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                {locale === 'ar' ? 'بحث' : 'Chercher'}
              </button>
              <button
                type="button"
                onClick={handleDetectLocation}
                className="gold-btn rounded-xl px-3 text-xs whitespace-nowrap inline-flex items-center gap-1 cursor-pointer"
              >
                <Crosshair className="h-3.5 w-3.5" />
                GPS
              </button>
            </div>
            <BarberMap
              pickerPosition={gpsPos}
              onPickPosition={(lat, lng) => reverseGeocodeAndFill(lat, lng)}
              heightClass="h-[260px] sm:h-[340px]"
            />
            {gpsPos && (
              <p className="text-[11px] font-mono text-[#f0d068]" dir="ltr">
                Lat: {gpsPos[0].toFixed(6)} | Lng: {gpsPos[1].toFixed(6)}
              </p>
            )}
          </div>
        </form>
      )}

      {/* TAB: SERVICES */}
      {tab === 'services' && (
        <div className="space-y-5">
          <form onSubmit={handleAddService} className="kenzo-card p-5 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {TECHNICAL_SERVICE_PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setNewSvc((s) => ({ ...s, name: p.labelFr, category: p.category }))}
                  className="rounded-full border border-[#d4af37]/25 px-3 py-1 text-[11px] text-[#f0d068] hover:bg-[#d4af37]/10 cursor-pointer"
                  dir="ltr"
                >
                  + {p.labelFr}
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-4 items-end">
              <div className="sm:col-span-2 space-y-1">
                <label className="block text-xs font-bold text-[#a8a49c]">
                  {locale === 'ar' ? 'اسم الخدمة' : 'Nom du service'}
                </label>
                <input
                  value={newSvc.name}
                  onChange={(e) => setNewSvc((s) => ({ ...s, name: e.target.value }))}
                  placeholder={locale === 'ar' ? 'مثال: Dégradé' : 'Ex: Dégradé'}
                  className="kenzo-input"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#a8a49c]">
                  {locale === 'ar' ? 'سعر الخدمة (DT)' : 'Prix du service (DT)'}
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={newSvc.price}
                  onChange={(e) => setNewSvc((s) => ({ ...s, price: e.target.value }))}
                  placeholder={locale === 'ar' ? 'السعر بـ DT' : 'Prix en DT'}
                  className="kenzo-input"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#a8a49c]">
                  {locale === 'ar' ? 'المدة المخصّصة للخدمة (دقائق)' : 'Temps réservé au service (min)'}
                </label>
                <input
                  type="number"
                  min="5"
                  value={newSvc.duration}
                  onChange={(e) => setNewSvc((s) => ({ ...s, duration: e.target.value }))}
                  placeholder={locale === 'ar' ? 'بالدقائق (مثال: 30)' : 'Minutes (ex: 30)'}
                  className="kenzo-input"
                  required
                />
              </div>
            </div>
            <button type="submit" className="gold-btn rounded-xl px-5 py-2 text-xs inline-flex items-center gap-1 cursor-pointer">
              <Plus className="h-3.5 w-3.5" />
              {t.dashboard.add}
            </button>
          </form>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((s) => (
              <div key={s.id} className="kenzo-card p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-sm">{s.name_fr || s.name}</p>
                  <p className="text-xs text-[#f0d068] font-bold">
                    {formatMoney(s.price, locale, s.currency)} • {s.duration_minutes} {t.barberProfile.minutes}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const supabase = createClient();
                    if (!supabase) return;
                    await supabase.from('services').delete().eq('id', s.id);
                    loadAll();
                  }}
                  className="text-rose-300 hover:text-rose-200 p-1.5 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: SCHEDULE & BREAKS */}
      {tab === 'schedule' && (
        <div className="space-y-6">
          <div className="kenzo-card p-5 space-y-3">
            <h3 className="font-bold text-base">{locale === 'ar' ? 'أوقات العمل الأسبوعية' : 'Horaires habituels'}</h3>
            <div className="space-y-2">
              {workingHours.map((wh, idx) => (
                <div key={wh.day_of_week} className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-center rounded-xl bg-[#101014] p-2.5 text-xs">
                  <label className="flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wh.is_working}
                      onChange={(e) => {
                        const copy = [...workingHours];
                        copy[idx] = { ...wh, is_working: e.target.checked };
                        setWorkingHours(copy);
                      }}
                      className="accent-[#d4af37]"
                    />
                    {DAY_NAMES[locale][wh.day_of_week]}
                  </label>
                  <input
                    type="time"
                    disabled={!wh.is_working}
                    value={formatTimeShort(wh.start_time) || '09:00'}
                    onChange={(e) => {
                      const copy = [...workingHours];
                      copy[idx] = { ...wh, start_time: e.target.value };
                      setWorkingHours(copy);
                    }}
                    className="kenzo-input py-1.5"
                    dir="ltr"
                  />
                  <input
                    type="time"
                    disabled={!wh.is_working}
                    value={formatTimeShort(wh.end_time) || '18:00'}
                    onChange={(e) => {
                      const copy = [...workingHours];
                      copy[idx] = { ...wh, end_time: e.target.value };
                      setWorkingHours(copy);
                    }}
                    className="kenzo-input py-1.5"
                    dir="ltr"
                  />
                  <span className="text-[11px] text-[#76726b]">
                    {wh.is_working ? (locale === 'ar' ? 'مفتوح' : 'Ouvert') : locale === 'ar' ? 'راحة' : 'Repos'}
                  </span>
                </div>
              ))}
            </div>
            <button type="button" onClick={handleSaveWorkingHours} className="gold-btn rounded-xl px-5 py-2 text-xs cursor-pointer">
              {t.dashboard.save}
            </button>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {/* Breaks */}
            <div className="kenzo-card p-5 space-y-3">
              <h3 className="font-bold text-sm">{locale === 'ar' ? 'الـ Pauses اليومية' : 'Pauses quotidiennes'}</h3>
              <form onSubmit={handleAddBreak} className="grid grid-cols-3 gap-2">
                <input
                  value={newBreak.label}
                  onChange={(e) => setNewBreak((b) => ({ ...b, label: e.target.value }))}
                  className="kenzo-input col-span-3"
                  required
                />
                <input
                  type="time"
                  value={newBreak.start_time}
                  onChange={(e) => setNewBreak((b) => ({ ...b, start_time: e.target.value }))}
                  className="kenzo-input"
                  dir="ltr"
                />
                <input
                  type="time"
                  value={newBreak.end_time}
                  onChange={(e) => setNewBreak((b) => ({ ...b, end_time: e.target.value }))}
                  className="kenzo-input"
                  dir="ltr"
                />
                <button type="submit" className="gold-btn rounded-xl text-xs cursor-pointer">
                  {t.dashboard.add}
                </button>
              </form>
              <div className="space-y-2">
                {breaks.map((b) => (
                  <div key={b.id} className="flex items-center justify-between rounded-lg bg-[#101014] p-2.5 text-xs">
                    <span>
                      {b.label} ({formatTimeShort(b.start_time)}–{formatTimeShort(b.end_time)})
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const supabase = createClient();
                        if (!supabase || !b.id) return;
                        await supabase.from('breaks').delete().eq('id', b.id);
                        loadAll();
                      }}
                      className="text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Exceptional Closures */}
            <div className="kenzo-card p-5 space-y-3">
              <h3 className="font-bold text-sm">{locale === 'ar' ? 'الإغلاق الاستثنائي' : 'Indisponibilités exceptionnelles'}</h3>
              <form onSubmit={handleAddSpecial} className="space-y-2">
                <input
                  type="date"
                  value={newSpecial.date}
                  onChange={(e) => setNewSpecial((s) => ({ ...s, date: e.target.value }))}
                  className="kenzo-input"
                  required
                />
                <input
                  value={newSpecial.reason}
                  onChange={(e) => setNewSpecial((s) => ({ ...s, reason: e.target.value }))}
                  placeholder={locale === 'ar' ? 'السبب (اختياري)' : 'Motif (optionnel)'}
                  className="kenzo-input"
                />
                <button type="submit" className="gold-btn rounded-xl px-4 py-2 text-xs cursor-pointer">
                  {locale === 'ar' ? 'إغلاق هذا اليوم' : 'Fermer cette journée'}
                </button>
              </form>
              <div className="space-y-2">
                {specials.map((sp) => (
                  <div key={sp.id} className="flex items-center justify-between rounded-lg bg-[#101014] p-2.5 text-xs">
                    <span>
                      {sp.date} — {sp.is_closed ? (locale === 'ar' ? 'مغلق' : 'Fermé') : `${sp.start_time}-${sp.end_time}`}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const supabase = createClient();
                        if (!supabase || !sp.id) return;
                        await supabase.from('special_availability').delete().eq('id', sp.id);
                        loadAll();
                      }}
                      className="text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: GALLERY (Max 2 compressed photos) */}
      {tab === 'gallery' && (
        <div className="kenzo-card p-5 space-y-4">
          <p className="text-xs text-[#a8a49c]">
            {locale === 'ar'
              ? 'الحد الأقصى صورتان في النسخة الأولى — يتم ضغط الصور تلقائياً بصيغة WebP لتسريع التحميل.'
              : 'Maximum 2 photos en v1 — compression automatique WebP avant publication.'}
          </p>
          <div className="grid sm:grid-cols-2 gap-4">
            {([1, 2] as const).map((slot) => {
              const photo = photos.find((p) => p.slot_index === slot);
              return (
                <div key={slot} className="rounded-xl border border-white/10 bg-[#101014] p-4 space-y-3">
                  <p className="text-xs font-bold text-[#f0d068]">Photo {slot} / 2</p>
                  {photo ? (
                    <img src={photo.public_url} alt={`Photo ${slot}`} className="h-48 w-full object-cover rounded-lg" />
                  ) : (
                    <div className="h-48 rounded-lg border border-dashed border-white/15 flex items-center justify-center text-xs text-[#76726b]">
                      {locale === 'ar' ? 'فارغة' : 'Vide'}
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <label
                      onClick={() => setPreviewSlot(slot)}
                      className="gold-btn flex-1 rounded-xl py-2 text-center text-xs cursor-pointer"
                    >
                      {uploadingPhoto && previewSlot === slot
                        ? t.dashboard.saving
                        : photo
                        ? locale === 'ar'
                          ? 'تغيير'
                          : 'Modifier'
                        : locale === 'ar'
                        ? 'إضافة صورة'
                        : 'Ajouter'}
                      <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handlePhotoUpload} />
                    </label>
                    {photo && (
                      <button
                        type="button"
                        onClick={async () => {
                          const supabase = createClient();
                          if (!supabase) return;
                          await supabase.from('barber_photos').delete().eq('id', photo.id);
                          loadAll();
                        }}
                        className="rounded-xl border border-rose-500/35 px-3 py-2 text-xs text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB: QR CODE */}
      {tab === 'qr' && (
        <div className="kenzo-card p-8 max-w-md mx-auto text-center space-y-4">
          <h3 className="text-lg font-extrabold">{t.barberProfile.qrTitle}</h3>
          <img src={qrUrl} alt="QR Code" className="mx-auto h-52 w-52 rounded-2xl bg-[#f5f3ee] p-3 border border-[#d4af37]/40" />
          <p className="text-xs font-mono text-[#f0d068]" dir="ltr">
            {`/barber/${barber.slug}`}
          </p>
          <p className="text-xs text-[#a8a49c]">{t.barberProfile.qrHint}</p>
          <a href={qrUrl} download={`kenzolife-${barber.slug}.png`} className="gold-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm">
            <Download className="h-4 w-4" />
            {t.barberProfile.downloadQr}
          </a>
        </div>
      )}

      {/* TAB: FINANCES & STATS */}
      {tab === 'finances' && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="kenzo-card p-4">
              <p className="text-[11px] text-[#a8a49c]">{locale === 'ar' ? 'محجوز (Réservé)' : 'Réservé'}</p>
              <p className="text-xl font-extrabold mt-1">{formatMoney(analytics.reservedTotal, locale)}</p>
            </div>
            <div className="kenzo-card p-4">
              <p className="text-[11px] text-[#a8a49c]">{locale === 'ar' ? 'منجز (Effectué)' : 'Effectué'}</p>
              <p className="text-xl font-extrabold mt-1 text-[#f0d068]">{formatMoney(analytics.completedTotal, locale)}</p>
            </div>
            <div className="kenzo-card p-4">
              <p className="text-[11px] text-[#a8a49c]">{locale === 'ar' ? 'مدفوع (Payé)' : 'Payé'}</p>
              <p className="text-xl font-extrabold mt-1 text-emerald-300">{formatMoney(analytics.paidTotal, locale)}</p>
            </div>
            <div className="kenzo-card p-4">
              <p className="text-[11px] text-[#a8a49c]">{locale === 'ar' ? 'المصاريف' : 'Dépenses'}</p>
              <p className="text-xl font-extrabold mt-1 text-rose-300">{formatMoney(analytics.expensesTotal, locale)}</p>
            </div>
            <div className="kenzo-card p-4">
              <p className="text-[11px] text-[#a8a49c]">{locale === 'ar' ? 'الربح الصافي' : 'Bénéfice net'}</p>
              <p className="text-xl font-extrabold mt-1 gold-gradient-text">{formatMoney(analytics.netProfit, locale)}</p>
            </div>
          </div>

          <BarberStatsCharts
            dailyAppointments={analytics.dailyAppointments}
            topServices={analytics.topServices}
            locale={locale}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="kenzo-card p-4 text-xs flex justify-between">
              <span>{locale === 'ar' ? 'نسبة الإلغاء' : "Taux d'annulation"}</span>
              <span className="font-bold text-amber-300">{analytics.cancelRate}%</span>
            </div>
            <div className="kenzo-card p-4 text-xs flex justify-between">
              <span>{locale === 'ar' ? 'نسبة الغياب' : "Taux d'absence"}</span>
              <span className="font-bold text-rose-300">{analytics.noShowRate}%</span>
            </div>
          </div>

          <form onSubmit={handleAddExpense} className="kenzo-card p-5 grid gap-3 sm:grid-cols-3">
            <input
              value={newExpense.description}
              onChange={(e) => setNewExpense((x) => ({ ...x, description: e.target.value }))}
              placeholder={locale === 'ar' ? 'وصف المصروف' : 'Libellé dépense'}
              className="kenzo-input"
              required
            />
            <input
              type="number"
              step="0.5"
              min="0"
              value={newExpense.amount}
              onChange={(e) => setNewExpense((x) => ({ ...x, amount: e.target.value }))}
              placeholder="DT"
              className="kenzo-input"
              required
            />
            <button type="submit" className="gold-btn rounded-xl py-2 text-xs cursor-pointer">
              + {locale === 'ar' ? 'إضافة مصروف' : 'Ajouter dépense'}
            </button>
          </form>
        </div>
      )}

      {/* TAB: SHOP / BOUTIQUE */}
      {tab === 'shop' && (
        <div className="space-y-5">
          <form onSubmit={handleAddProduct} className="kenzo-card p-5 grid gap-3 sm:grid-cols-5">
            <input
              value={newProduct.name}
              onChange={(e) => setNewProduct((p) => ({ ...p, name: e.target.value }))}
              placeholder={locale === 'ar' ? 'اسم المنتج' : 'Produit'}
              className="kenzo-input sm:col-span-2"
              required
            />
            <input
              type="number"
              step="0.5"
              min="0"
              value={newProduct.cost_price}
              onChange={(e) => setNewProduct((p) => ({ ...p, cost_price: e.target.value }))}
              placeholder={locale === 'ar' ? 'التكلفة' : 'Coût'}
              className="kenzo-input"
            />
            <input
              type="number"
              step="0.5"
              min="0"
              value={newProduct.sale_price}
              onChange={(e) => setNewProduct((p) => ({ ...p, sale_price: e.target.value }))}
              placeholder={locale === 'ar' ? 'سعر البيع' : 'Prix vente'}
              className="kenzo-input"
              required
            />
            <button type="submit" className="gold-btn rounded-xl text-xs cursor-pointer">
              + {t.dashboard.add}
            </button>
          </form>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((p) => (
              <div key={p.id} className="kenzo-card p-4 space-y-2">
                <p className="font-bold text-sm">{p.name}</p>
                <p className="text-xs text-[#a8a49c]">
                  {formatMoney(p.sale_price, locale)} • Stock: <strong className="text-[#f0d068]">{p.stock_quantity}</strong>
                </p>
                <button
                  type="button"
                  disabled={p.stock_quantity <= 0}
                  onClick={() => handleRecordSale(p.id)}
                  className="gold-btn w-full rounded-lg py-1.5 text-xs cursor-pointer"
                >
                  {locale === 'ar' ? 'تسجيل عملية بيع (-1)' : 'Enregistrer une vente (-1)'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: SUBSCRIPTION */}
      {tab === 'subscription' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-[#d4af37]/40 bg-[#d4af37]/10 p-4 text-sm text-[#f0d068]">
            <p className="font-bold">
              {locale === 'ar'
                ? 'طريقة دفع الاشتراك: يداً بيد مباشرة مع الإدارة (Admin)'
                : 'Paiement de l’abonnement : main à main avec l’administrateur'}
            </p>
            <p className="text-xs text-[#d4d1c9] mt-1">
              {locale === 'ar'
                ? 'بعد الاتفاق والدفع يداً بيد، تقوم الإدارة بتفعيل أو تمديد اشتراكك فوراً من لوحة التحكم.'
                : 'Après le règlement main à main, l’administrateur active ou prolonge immédiatement votre forfait.'}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {(Object.keys(SUBSCRIPTION_PLANS) as Array<keyof typeof SUBSCRIPTION_PLANS>).map((code) => {
              const p = SUBSCRIPTION_PLANS[code];
              return (
                <div key={code} className="kenzo-card p-5 space-y-2">
                  <p className="font-bold">{locale === 'ar' ? p.labelAr : p.labelFr}</p>
                  <p className="text-2xl font-extrabold gold-gradient-text" dir="ltr">
                    {p.priceTnd} DT
                  </p>
                  <p className="text-[11px] text-[#a8a49c]">
                    {locale === 'ar'
                      ? 'الدفع والتفعيل يداً بيد مع الإدارة (دفع إلكتروني قريباً)'
                      : 'Paiement et activation main à main avec l’admin (en ligne prévu)'}
                  </p>
                </div>
              );
            })}
          </div>
          <div className="kenzo-card p-5 space-y-2">
            <h4 className="font-bold text-sm">{locale === 'ar' ? 'سجل اشتراكاتك' : 'Vos abonnements'}</h4>
            {subscriptions.length === 0 ? (
              <p className="text-xs text-[#76726b]">{t.dashboard.empty}</p>
            ) : (
              subscriptions.map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg bg-[#101014] p-3 text-xs">
                  <span>
                    {s.plan_code} • {s.price_tnd} DT → {new Date(s.expires_at).toLocaleDateString()}
                  </span>
                  <span className="font-bold text-emerald-300">{s.status}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
