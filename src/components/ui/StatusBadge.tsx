'use client';

import React from 'react';
import { STATUS_LABELS } from '@/lib/i18n/dictionary';
import type { AppointmentStatus, Locale } from '@/types/database';

export function StatusBadge({ status, locale }: { status: AppointmentStatus; locale: Locale }) {
  const info = STATUS_LABELS[status] ?? {
    ar: status,
    fr: status,
    badgeClass: 'bg-white/10 text-white border-white/20',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${info.badgeClass}`}
    >
      {locale === 'ar' ? info.ar : info.fr}
    </span>
  );
}
