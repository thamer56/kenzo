'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Calendar, CheckCircle2, CreditCard, Pencil, Shield, Star, Trash2, Users } from 'lucide-react';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { SetupBanner } from '@/components/ui/SetupBanner';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { STATUS_LABELS } from '@/lib/i18n/dictionary';
import { createClient } from '@/lib/supabase/client';
import { formatMoney, formatTimeShort } from '@/lib/utils';
import {
  SUBSCRIPTION_PLANS,
  TUNISIA_REGIONS,
  type Appointment,
  type Barber,
  type Profile,
  type SubscriptionPlanCode,
  type UserRole,
} from '@/types/database';

type AdminTab = 'overview' | 'users' | 'barbers' | 'appointments' | 'subscriptions' | 'reviews';

interface AdminUserRow extends Profile {
  email?: string;
  last_sign_in_at?: string | null;
  barber?: {
    id: string;
    salon_name: string;
    city: string;
    region: string;
    is_validated: boolean;
    is_published: boolean;
  } | null;
}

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

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [reviews, setReviews] = useState<AdminReviewRow[]>([]);
  const [subscriptions, setSubscriptions] = useState<AdminSubRow[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [message, setMessage] = useState<string | null>(null);

  // User filters (person, location, role, date)
  const [userSearch, setUserSearch] = useState('');
  const [userRegion, setUserRegion] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [userDateFilter, setUserDateFilter] = useState('');

  // Edit user modal
  const [editingUser, setEditingUser] = useState<AdminUserRow | null>(null);
  const [editForm, setEditForm] = useState({
    first_name: '',
    last_name: '',
    phone: '',
    email: '',
    role: 'client' as UserRole,
    is_active: true,
    new_password: '',
    region: '',
    city: '',
    salon_name: '',
  });
  const [savingUser, setSavingUser] = useState(false);

  // Subscription activation / free extension
  const [subBarberId, setSubBarberId] = useState('');
  const [subPlan, setSubPlan] = useState<SubscriptionPlanCode>('2m');
  const [subFree, setSubFree] = useState(false);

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

    const [pRes, bRes, aRes, rRes, sRes, uApiRes] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('barbers').select('*').order('created_at', { ascending: false }),
      supabase
        .from('appointments')
        .select('*, barber:barbers(id, slug, display_name, salon_name, city, region, address, phone, cancellation_min_hours)')
        .order('appointment_date', { ascending: false })
        .limit(200),
      supabase.from('reviews').select('*, barber:barbers(display_name)').order('created_at', { ascending: false }),
      supabase.from('subscriptions').select('*, barber:barbers(display_name, salon_name)').order('created_at', { ascending: false }),
      fetch('/api/admin/users').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);

    if (uApiRes?.users) {
      setUsers(uApiRes.users as AdminUserRow[]);
    } else {
      setUsers(((pRes.data as Profile[]) || []).map((p) => ({ ...p, email: '' })));
    }
    setBarbers((bRes.data as Barber[]) || []);
    setAppointments((aRes.data as Appointment[]) || []);
    setReviews((rRes.data as AdminReviewRow[]) || []);
    setSubscriptions((sRes.data as AdminSubRow[]) || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openEditUser = (u: AdminUserRow) => {
    setEditingUser(u);
    setEditForm({
      first_name: u.first_name || '',
      last_name: u.last_name || '',
      phone: u.phone || '',
      email: u.email || '',
      role: u.role,
      is_active: u.is_active,
      new_password: '',
      region: u.barber?.region || '',
      city: u.barber?.city || '',
      salon_name: u.barber?.salon_name || '',
    });
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSavingUser(true);
    setMessage(null);
    try {
      const payload: Record<string, unknown> = {
        first_name: editForm.first_name,
        last_name: editForm.last_name,
        phone: editForm.phone || null,
        role: editForm.role,
        is_active: editForm.is_active,
      };
      if (editForm.email && editForm.email !== editingUser.email) {
        payload.email = editForm.email;
      }
      if (editForm.new_password.trim()) {
        payload.new_password = editForm.new_password.trim();
      }
      if (editingUser.barber) {
        payload.region = editForm.region;
        payload.city = editForm.city;
        payload.salon_name = editForm.salon_name;
      }

      const res = await fetch(`/api/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || 'Error updating user');
        return;
      }
      setEditingUser(null);
      setMessage(locale === 'ar' ? 'تم تحديث بيانات الحساب بنجاح.' : 'Compte mis à jour avec succès.');
      loadAll();
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (u: AdminUserRow) => {
    const confirmText =
      locale === 'ar'
        ? `هل أنت متأكد من حذف الحساب ${u.full_name || u.email} نهائياً؟`
        : `Supprimer définitivement le compte ${u.full_name || u.email} ?`;
    if (!window.confirm(confirmText)) return;

    const res = await fetch(`/api/admin/users/${u.id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error || 'Delete failed');
      return;
    }
    setMessage(locale === 'ar' ? 'تم حذف الحساب.' : 'Compte supprimé.');
    loadAll();
  };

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
      amount_tnd: subFree ? 0 : plan.priceTnd,
      payment_method: subFree ? 'admin_free' : 'manual',
      status: 'confirmed',
      paid_at: new Date().toISOString(),
    });

    // Auto-validate & publish if barber profile is complete
    const targetBarber = barbers.find((b) => b.id === subBarberId);
    if (targetBarber) {
      await supabase
        .from('barbers')
        .update({
          is_validated: true,
          is_published: targetBarber.is_profile_complete,
        })
        .eq('id', subBarberId);
    }

    setMessage(
      subFree
        ? locale === 'ar'
          ? 'تم تمديد الاشتراك مجاناً من طرف الإدارة.'
          : 'Forfait prolongé gratuitement par l’administrateur.'
        : locale === 'ar'
        ? 'تم تفعيل الاشتراك وتسجيل الدفع.'
        : 'Abonnement activé et paiement enregistré.'
    );
    loadAll();
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (userRegion) {
        const reg = u.barber?.region || '';
        if (reg.toLowerCase() !== userRegion.toLowerCase()) return false;
      }
      if (userDateFilter) {
        if (!u.created_at.startsWith(userDateFilter)) return false;
      }
      if (q) {
        const hay = `${u.first_name} ${u.last_name} ${u.email || ''} ${u.phone || ''} ${u.barber?.salon_name || ''} ${u.barber?.city || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, userSearch, userRegion, userRoleFilter, userDateFilter]);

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
  const clientsCount = users.filter((u) => u.role === 'client').length;
  const activeUsersCount = users.filter((u) => u.is_active).length;
  const validatedBarbersCount = barbers.filter((b) => b.is_validated).length;
  const completedApptsCount = appointments.filter((a) => a.status === 'completed').length;

  const tabs: Array<{ key: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'overview', label: t.dashboard.tabs.overview, icon: Shield },
    { key: 'users', label: locale === 'ar' ? 'الحسابات' : 'Comptes', icon: Users },
    { key: 'barbers', label: locale === 'ar' ? 'الحلاقون' : 'Barbiers', icon: CheckCircle2 },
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
            ? 'كلمات المرور مشفّرة ولا يمكن عرضها — يمكن للمدير إعادة تعيينها فقط.'
            : 'Mots de passe chiffrés (jamais lisibles) — réinitialisation sécurisée disponible.'}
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
            <p className="text-xs text-[#a8a49c]">{locale === 'ar' ? 'إجمالي الحسابات' : 'Comptes totaux'}</p>
            <p className="text-3xl font-extrabold mt-1">{users.length}</p>
            <p className="text-[11px] text-[#76726b] mt-1">
              {activeUsersCount} {locale === 'ar' ? 'نشط' : 'actifs'} • {clientsCount} {locale === 'ar' ? 'حريف' : 'clients'}
            </p>
          </div>
          <div className="kenzo-card p-5">
            <p className="text-xs text-[#a8a49c]">{locale === 'ar' ? 'الحلاقون المسجلون' : 'Barbiers'}</p>
            <p className="text-3xl font-extrabold mt-1 text-[#f0d068]">{barbers.length}</p>
            <p className="text-[11px] text-[#76726b] mt-1">
              {validatedBarbersCount} {locale === 'ar' ? 'معتمد' : 'validés'}
            </p>
          </div>
          <div className="kenzo-card p-5">
            <p className="text-xs text-[#a8a49c]">{locale === 'ar' ? 'إجمالي الحجوزات' : 'Réservations'}</p>
            <p className="text-3xl font-extrabold mt-1 text-emerald-300">{appointments.length}</p>
            <p className="text-[11px] text-[#76726b] mt-1">
              {completedApptsCount} {locale === 'ar' ? 'منجزة' : 'effectuées'}
            </p>
          </div>
          <div className="kenzo-card p-5">
            <p className="text-xs text-[#a8a49c]">{locale === 'ar' ? 'مداخيل الاشتراكات' : 'Revenus abonnements'}</p>
            <p className="text-3xl font-extrabold mt-1 gold-gradient-text">{formatMoney(totalSubRevenue, locale)}</p>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-4">
          {/* Filters: person, location, role, date */}
          <div className="kenzo-card p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder={locale === 'ar' ? 'بحث بالاسم، الإيميل أو الهاتف...' : 'Nom, email, téléphone...'}
              className="kenzo-input"
            />
            <select
              value={userRegion}
              onChange={(e) => setUserRegion(e.target.value)}
              className="kenzo-input"
            >
              <option value="">{locale === 'ar' ? 'كل الولايات' : 'Toutes les régions'}</option>
              {TUNISIA_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              value={userRoleFilter}
              onChange={(e) => setUserRoleFilter(e.target.value as 'all' | UserRole)}
              className="kenzo-input"
            >
              <option value="all">{locale === 'ar' ? 'كل الأدوار' : 'Tous les rôles'}</option>
              <option value="client">Client</option>
              <option value="barber">Barbier</option>
              <option value="admin">Admin</option>
            </select>
            <input
              type="date"
              value={userDateFilter}
              onChange={(e) => setUserDateFilter(e.target.value)}
              className="kenzo-input"
            />
          </div>

          <div className="kenzo-card p-5 overflow-x-auto">
            <table className="w-full min-w-[700px] text-sm">
              <thead className="text-xs text-[#a8a49c] border-b border-white/10">
                <tr>
                  <th className="py-2 text-start">{locale === 'ar' ? 'الشخص' : 'Personne'}</th>
                  <th className="py-2 text-start">{locale === 'ar' ? 'البريد / الهاتف' : 'Email / Tél'}</th>
                  <th className="py-2 text-start">{locale === 'ar' ? 'الدور' : 'Rôle'}</th>
                  <th className="py-2 text-start">{locale === 'ar' ? 'المكان' : 'Lieu'}</th>
                  <th className="py-2 text-start">{locale === 'ar' ? 'التاريخ' : 'Date'}</th>
                  <th className="py-2 text-start">{t.dashboard.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 font-semibold">
                      <div>{u.full_name || `${u.first_name} ${u.last_name}`.trim() || '—'}</div>
                      <span
                        className={`text-[10px] font-bold ${
                          u.is_active ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {u.is_active ? (locale === 'ar' ? 'نشط' : 'Actif') : locale === 'ar' ? 'معطل' : 'Désactivé'}
                      </span>
                    </td>
                    <td className="py-3 text-xs">
                      <div dir="ltr">{u.email || '—'}</div>
                      <div className="text-[#76726b]" dir="ltr">{u.phone || ''}</div>
                    </td>
                    <td className="py-3">
                      <span className="rounded-full bg-[#d4af37]/15 text-[#f0d068] px-2.5 py-0.5 text-xs font-bold">
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3 text-xs text-[#a8a49c]">
                      {u.barber?.region || u.barber?.city ? `${u.barber?.city || ''} ${u.barber?.region || ''}`.trim() : '—'}
                    </td>
                    <td className="py-3 text-xs text-[#a8a49c]">
                      {new Date(u.created_at).toLocaleDateString(locale === 'ar' ? 'ar-TN' : 'fr-FR')}
                    </td>
                    <td className="py-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditUser(u)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#d4af37]/35 px-2.5 py-1 text-xs font-bold text-[#f0d068] hover:bg-[#d4af37]/15 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          {locale === 'ar' ? 'تعديل' : 'Modifier'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 px-2.5 py-1 text-xs font-bold text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'barbers' && (
        <div className="kenzo-card p-5 overflow-x-auto">
          <table className="w-full min-w-[600px] text-sm text-start">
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
              {(Object.keys(STATUS_LABELS) as Array<keyof typeof STATUS_LABELS>).map((st) => (
                <option key={st} value={st}>
                  {locale === 'ar' ? STATUS_LABELS[st].ar : STATUS_LABELS[st].fr}
                </option>
              ))}
            </select>
          </div>
          {filteredAppts.length === 0 ? (
            <p className="text-sm text-[#76726b] py-4">{t.dashboard.empty}</p>
          ) : (
          <table className="w-full min-w-[650px] text-sm">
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
          )}
        </div>
      )}

      {tab === 'subscriptions' && (
        <div className="space-y-5">
          <form onSubmit={handleActivateSubscription} className="kenzo-card p-5 space-y-4">
            <div className="grid gap-3 sm:grid-cols-3 items-end">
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
                    <option key={code} value={code} dir="ltr">
                      {locale === 'ar'
                        ? `${SUBSCRIPTION_PLANS[code].months} أشهر — ${SUBSCRIPTION_PLANS[code].priceTnd} د.ت`
                        : `${SUBSCRIPTION_PLANS[code].labelFr} — ${SUBSCRIPTION_PLANS[code].priceTnd} DT`}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className="gold-btn rounded-xl py-2.5 text-sm cursor-pointer">
                {subFree
                  ? locale === 'ar'
                    ? 'تمديد مجاني'
                    : 'Prolonger sans paiement'
                  : locale === 'ar'
                  ? 'تفعيل وتسجيل الدفع'
                  : 'Activer & enregistrer'}
              </button>
            </div>
            <label className="flex items-center gap-2 text-xs text-[#f0d068] cursor-pointer">
              <input
                type="checkbox"
                checked={subFree}
                onChange={(e) => setSubFree(e.target.checked)}
                className="accent-[#d4af37]"
              />
              {locale === 'ar'
                ? 'تمديد بدون دفع (من طرف الإدارة)'
                : 'Prolonger / offrir sans paiement (décision admin)'}
            </label>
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

      {/* Edit User Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form onSubmit={handleSaveUser} className="kenzo-card p-6 w-full max-w-lg space-y-3 max-h-[90vh] overflow-y-auto">
            <h3 className="font-bold text-lg">
              {locale === 'ar' ? 'تعديل الحساب' : 'Modifier le compte'}
            </h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                value={editForm.first_name}
                onChange={(e) => setEditForm((f) => ({ ...f, first_name: e.target.value }))}
                placeholder={t.auth.firstName}
                className="kenzo-input"
              />
              <input
                value={editForm.last_name}
                onChange={(e) => setEditForm((f) => ({ ...f, last_name: e.target.value }))}
                placeholder={t.auth.lastName}
                className="kenzo-input"
              />
            </div>
            <input
              type="email"
              value={editForm.email}
              onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
              placeholder={t.auth.email}
              className="kenzo-input"
              dir="ltr"
            />
            <input
              type="tel"
              value={editForm.phone}
              onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder={t.auth.phone}
              className="kenzo-input"
              dir="ltr"
            />
            <div className="grid sm:grid-cols-2 gap-3 items-center">
              <select
                value={editForm.role}
                onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value as UserRole }))}
                className="kenzo-input"
              >
                <option value="client">Client</option>
                <option value="barber">Barbier</option>
                <option value="admin">Admin</option>
              </select>
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={editForm.is_active}
                  onChange={(e) => setEditForm((f) => ({ ...f, is_active: e.target.checked }))}
                  className="accent-[#d4af37]"
                />
                {locale === 'ar' ? 'الحساب نشط' : 'Compte actif'}
              </label>
            </div>
            {editingUser.barber && (
              <div className="grid sm:grid-cols-3 gap-2">
                <input
                  value={editForm.salon_name}
                  onChange={(e) => setEditForm((f) => ({ ...f, salon_name: e.target.value }))}
                  placeholder="Salon"
                  className="kenzo-input"
                />
                <input
                  value={editForm.city}
                  onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))}
                  placeholder="Ville"
                  className="kenzo-input"
                />
                <select
                  value={editForm.region}
                  onChange={(e) => setEditForm((f) => ({ ...f, region: e.target.value }))}
                  className="kenzo-input"
                >
                  <option value="">Région</option>
                  {TUNISIA_REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-1 pt-1">
              <label className="text-[11px] text-[#a8a49c]">
                {locale === 'ar'
                  ? 'إعادة تعيين كلمة المرور (اختياري — اتركه فارغاً لعدم التغيير)'
                  : 'Réinitialiser le mot de passe (optionnel)'}
              </label>
              <input
                type="password"
                value={editForm.new_password}
                onChange={(e) => setEditForm((f) => ({ ...f, new_password: e.target.value }))}
                placeholder={locale === 'ar' ? '6 أحرف على الأقل' : 'Min 6 caractères'}
                minLength={6}
                className="kenzo-input"
                dir="ltr"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button type="submit" disabled={savingUser} className="gold-btn flex-1 rounded-xl py-2.5 text-sm cursor-pointer">
                {savingUser ? t.dashboard.saving : t.dashboard.save}
              </button>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="flex-1 rounded-xl border border-white/15 py-2.5 text-sm cursor-pointer"
              >
                {t.dashboard.cancel}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
