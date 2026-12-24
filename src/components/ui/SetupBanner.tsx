'use client';

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useLanguage } from '@/components/providers/LanguageProvider';

export function SetupBanner() {
  const { locale } = useLanguage();
  return (
    <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-sm text-amber-100 flex items-start gap-3">
      <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
      <div className="space-y-1">
        <p className="font-bold">
          {locale === 'ar'
            ? 'قاعدة البيانات Supabase غير مربوطة بعد'
            : 'Base de données Supabase non connectée'}
        </p>
        <p className="text-xs text-amber-200/80">
          {locale === 'ar'
            ? 'قم بنسخ .env.example إلى .env.local وأضف بيانات مشروع Supabase ثم شغّل ملفات SQL في supabase/migrations/. لا يتم عرض أي بيانات وهمية.'
            : 'Copiez .env.example vers .env.local, renseignez vos clés Supabase puis exécutez les migrations dans supabase/migrations/. Aucune donnée fictive n’est affichée.'}
        </p>
      </div>
    </div>
  );
}
