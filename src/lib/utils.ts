import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { Locale } from '@/types/database';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function normalizePhone(phone: string): string {
  return phone.trim().replace(/[^0-9+]/g, '');
}

export function formatMoney(amount: number, locale: Locale, currency = 'TND'): string {
  const value = Number.isFinite(amount) ? amount : 0;
  const formatted = value % 1 === 0 ? value.toFixed(0) : value.toFixed(2);
  if (currency === 'TND') {
    return locale === 'ar' ? `${formatted} د.ت` : `${formatted} DT`;
  }
  return `${formatted} ${currency}`;
}

export function formatTimeShort(time: string | null | undefined): string {
  if (!time) return '';
  return time.slice(0, 5);
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(
    url &&
      anon &&
      !url.includes('YOUR_PROJECT_REF') &&
      !anon.includes('YOUR_SUPABASE_ANON_KEY')
  );
}

export function hasServiceRoleKey(): boolean {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Boolean(key && !key.includes('YOUR_SUPABASE_SERVICE_ROLE_KEY'));
}
