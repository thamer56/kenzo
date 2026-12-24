# KENZO Life v2.0

منصة حجز وإدارة صالونات الحلاقة العصرية — العربية (RTL) افتراضياً مع خيار التبديل إلى الفرنسية (LTR).
المصطلحات التقنية للحلاقة (*Dégradé*, *Brushing*, *Skin Fade*, *Taper Fade*, *Barbe & Line-up*, *Kératine*) محفوظة بالفرنسية/الإنجليزية داخل الواجهة العربية.

## 1. الإعداد (Setup)

1. انسخ ملف البيئة:
   ```bash
   cp .env.example .env.local
   ```
2. أضف بيانات مشروع **Supabase** في `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (سري للسيرفر فقط)
   - `TRACKING_CODE_SECRET` (مفتاح عشوائي طويل لتشفير كود التتبّع HMAC-SHA256)
   - `CRON_SECRET` (لحماية `/api/reminders/run`)
3. شغّل ملفات الهجرة بالترتيب داخل **Supabase SQL Editor**:
   1. `supabase/migrations/001_initial_schema.sql`
   2. `supabase/migrations/002_functions_and_triggers.sql`
   3. `supabase/migrations/003_rls_policies.sql`
4. أنشئ أول حساب مدير (Admin) عبر **Supabase Auth** ثم عدّل دوره يدوياً من SQL:
   ```sql
   UPDATE public.profiles SET role = 'admin' WHERE id = 'USER_UUID';
   ```
5. شغّل المشروع:
   ```bash
   npm run dev
   ```

## 2. الأمان وقواعد العمل المدمجة

- **منع الحجز المزدوج على مستوى قاعدة البيانات:** قيد PostgreSQL `EXCLUDE USING gist (barber_id WITH =, time_range WITH &&) WHERE (status IN ('pending', 'confirmed'))`.
- **التحقق من السعر والمدة من السيرفر:** مسار `/api/appointments` يتجاهل أي سعر يرسله المتصفح ويقرأ السعر والمدة الحقيقيين من قاعدة البيانات ويثبتهما في `price_snapshot` / `duration_snapshot`.
- **كود التتبّع للضيوف:** يتم توليد كود عشوائي عالي الإنتروبيا وحفظ بصمته `HMAC-SHA256` فقط، مع اشتراط مطابقة الكود + رقم الهاتف و Rate Limiting.
- **نقاط الوفاء:** تُضاف تلقائياً مرة واحدة فقط للحسابات المسجلة عند انتقال الحجز إلى `completed` (فهرس فريد `idx_loyalty_unique_earn_per_appointment`).
- **التقييمات:** مسموحة فقط لحجز `completed` ومرة واحدة لكل حجز، ولا يمكن للحلاق تعديلها أو حذفها.
- **الصور:** حد أقصى صورتان للحلاق في النسخة الأولى مع ضغط تلقائي إلى `WebP`.
- **WhatsApp Business Cloud API:** اختياري بموافقة صريحة (`opt-in`)، مع fallback تلقائي إلى الإشعارات داخل المنصة وتسجيل في `notification_logs`.
- **قائمة الانتظار:** عند الإلغاء يتم إشعار المنتظرين دون حجز تلقائي (الأولوية لمن يؤكد أولاً).

## 3. المجلدات الأساسية

- `supabase/migrations/` — 28 جدولاً + Triggers + RPC + سياسات RLS + Storage Buckets
- `src/lib/i18n/dictionary.ts` — قاموس العربية (افتراضي RTL) والفرنسية (LTR)
- `src/lib/booking/availability.ts` — محرك حساب الأوقات المتاحة (ساعات العمل، Pauses، الإغلاق الاستثنائي، الحجوزات الحالية)
- `src/app/explore/` — البحث الجغرافي بالخريطة (Leaflet + OpenStreetMap + 1/5/10/20 كم)
- `src/app/barber/[slug]/` — ملف الحلاق العمومي + الحجز + قائمة الانتظار + QR Code دائم
- `src/app/track/` — تتبّع وإلغاء الحجز بدون حساب
- `src/app/client/` — فضاء الحريف ونقاط الوفاء والتقييمات
- `src/app/barber/dashboard/` — لوحة تحكم الحلاق (Realtime، GPS، الخدمات، الأوقات، الصور، QR، المالية، Boutique، الاشتراكات)
- `src/app/admin/` — لوحة تحكم الإدارة
