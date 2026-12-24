'use client';

import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Locale } from '@/types/database';

interface BarberStatsChartsProps {
  dailyAppointments: Array<{ date: string; count: number; revenue: number }>;
  topServices: Array<{ name: string; count: number; revenue: number }>;
  locale: Locale;
}

export function BarberStatsCharts({ dailyAppointments, topServices, locale }: BarberStatsChartsProps) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="kenzo-card p-5 space-y-3">
        <h4 className="font-bold text-sm">
          {locale === 'ar' ? 'الحجوزات والمداخيل حسب اليوم' : 'Rendez-vous & revenus par jour'}
        </h4>
        <div className="h-60 w-full">
          {dailyAppointments.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#76726b]">
              {locale === 'ar' ? 'لا توجد بيانات بعد' : 'Aucune donnée pour le moment'}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyAppointments}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="date" stroke="#a8a49c" fontSize={11} />
                <YAxis stroke="#a8a49c" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#151518',
                    border: '1px solid rgba(212,175,55,0.4)',
                    borderRadius: '10px',
                    color: '#f5f3ee',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name={locale === 'ar' ? 'المواعيد' : 'RDV'} fill="#d4af37" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="kenzo-card p-5 space-y-3">
        <h4 className="font-bold text-sm">
          {locale === 'ar' ? 'الخدمات الأكثر طلباً' : 'Services les plus demandés'}
        </h4>
        <div className="h-60 w-full">
          {topServices.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#76726b]">
              {locale === 'ar' ? 'لا توجد بيانات بعد' : 'Aucune donnée pour le moment'}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topServices} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis type="number" stroke="#a8a49c" fontSize={11} />
                <YAxis type="category" dataKey="name" width={110} stroke="#a8a49c" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#151518',
                    border: '1px solid rgba(212,175,55,0.4)',
                    borderRadius: '10px',
                    color: '#f5f3ee',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="revenue" name={locale === 'ar' ? 'المداخيل' : 'Revenus'} fill="#f0d068" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
