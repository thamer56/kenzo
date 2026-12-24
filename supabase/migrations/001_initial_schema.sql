-- ============================================================================
-- KENZO Life v2.0 - Initial PostgreSQL / Supabase Schema
-- Covers all 26 core tables + reports & platform_settings
-- Default locale: 'ar' (RTL), optional 'fr' (LTR)
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- ============================================================================
-- ENUM TYPES
-- ============================================================================

DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('client', 'barber', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.salon_member_role AS ENUM ('owner', 'manager', 'employee');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.appointment_status AS ENUM (
    'pending',
    'confirmed',
    'refused',
    'cancelled_by_client',
    'cancelled_by_barber',
    'completed',
    'no_show'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_status AS ENUM ('unpaid', 'paid', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.waitlist_status AS ENUM ('waiting', 'notified', 'booked', 'expired', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.loyalty_tx_type AS ENUM ('earn', 'redeem', 'admin_adjustment');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.notification_channel AS ENUM ('in_app', 'whatsapp', 'web_push');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.notification_delivery_status AS ENUM ('queued', 'sent', 'delivered', 'failed', 'skipped');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.financial_tx_type AS ENUM ('appointment_payment', 'product_sale', 'other_income', 'refund');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.financial_tx_status AS ENUM ('pending', 'paid', 'cancelled', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.order_status AS ENUM ('pending', 'completed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.subscription_plan_code AS ENUM ('2m', '6m', '12m');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.subscription_status AS ENUM ('pending', 'active', 'expiring_soon', 'expired', 'suspended');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.subscription_payment_status AS ENUM ('pending', 'confirmed', 'failed', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 0. PLATFORM SETTINGS (configurable without hardcoding business rules)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.platform_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  description TEXT,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.platform_settings (key, value, description)
VALUES
  ('default_cancellation_min_hours', '3'::jsonb, 'Default minimum hours before appointment allowing client cancellation'),
  ('loyalty_points_per_completed_appointment', '10'::jsonb, 'Points credited once when a registered client appointment reaches completed status (conversion rate TBD)'),
  ('reminder_offsets_hours', '[24, 2]'::jsonb, 'Client reminder offsets in hours before appointment'),
  ('max_barber_photos', '2'::jsonb, 'Maximum gallery photos per barber in v1'),
  ('subscription_plans', '{"2m":{"months":2,"price_tnd":20},"6m":{"months":6,"price_tnd":40},"12m":{"months":12,"price_tnd":80}}'::jsonb, 'Professional barber subscription pricing in DT')
ON CONFLICT (key) DO NOTHING;

-- ============================================================================
-- 1. PROFILES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.user_role NOT NULL DEFAULT 'client',
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  full_name TEXT GENERATED ALWAYS AS (TRIM(first_name || ' ' || last_name)) STORED,
  phone TEXT,
  phone_normalized TEXT,
  preferred_locale TEXT NOT NULL DEFAULT 'ar' CHECK (preferred_locale IN ('ar', 'fr')),
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_phone_norm ON public.profiles(phone_normalized);

-- ============================================================================
-- 2. CLIENTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  whatsapp_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  whatsapp_opt_in_at TIMESTAMPTZ,
  whatsapp_number TEXT,
  city TEXT,
  region TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. SALONS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.salons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  address TEXT,
  city TEXT,
  region TEXT,
  phone TEXT,
  whatsapp_number TEXT,
  latitude DOUBLE PRECISION CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
  longitude DOUBLE PRECISION CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180)),
  cancellation_min_hours INT NOT NULL DEFAULT 3 CHECK (cancellation_min_hours >= 0),
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_salons_region_city ON public.salons(region, city);
CREATE INDEX IF NOT EXISTS idx_salons_owner ON public.salons(owner_id);

-- ============================================================================
-- 4. BARBERS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.barbers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  salon_id UUID REFERENCES public.salons(id) ON DELETE SET NULL,
  slug TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  bio TEXT,
  phone TEXT NOT NULL DEFAULT '',
  whatsapp_number TEXT NOT NULL DEFAULT '',
  salon_name TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  cancellation_min_hours INT NOT NULL DEFAULT 3 CHECK (cancellation_min_hours >= 0),
  timezone TEXT NOT NULL DEFAULT 'Africa/Tunis',
  is_profile_complete BOOLEAN NOT NULL DEFAULT FALSE,
  is_validated BOOLEAN NOT NULL DEFAULT FALSE,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  accepts_bookings BOOLEAN NOT NULL DEFAULT TRUE,
  rating_avg NUMERIC(3,2) NOT NULL DEFAULT 0.00,
  rating_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_barbers_slug ON public.barbers(slug);
CREATE INDEX IF NOT EXISTS idx_barbers_salon ON public.barbers(salon_id);
CREATE INDEX IF NOT EXISTS idx_barbers_published ON public.barbers(is_published, is_validated, accepts_bookings);
CREATE INDEX IF NOT EXISTS idx_barbers_region_city ON public.barbers(region, city);

-- ============================================================================
-- 5. SALON MEMBERS (Multi-employee support)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.salon_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id UUID NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.salon_member_role NOT NULL DEFAULT 'employee',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (salon_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_salon_members_profile ON public.salon_members(profile_id);
CREATE INDEX IF NOT EXISTS idx_salon_members_salon ON public.salon_members(salon_id);

-- ============================================================================
-- 6. BARBER LOCATIONS (GPS abstraction - OSM/Leaflet default)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.barber_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID NOT NULL UNIQUE REFERENCES public.barbers(id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  full_address TEXT NOT NULL,
  city TEXT NOT NULL,
  region TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'osm',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_barber_locations_coords ON public.barber_locations(latitude, longitude);
CREATE INDEX IF NOT EXISTS idx_barber_locations_region_city ON public.barber_locations(region, city);

-- ============================================================================
-- 7. SERVICES (Personalized pricing & duration per barber)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  salon_id UUID REFERENCES public.salons(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  name_ar TEXT,
  name_fr TEXT,
  category TEXT NOT NULL DEFAULT 'coupe',
  description TEXT,
  price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  currency TEXT NOT NULL DEFAULT 'TND',
  duration_minutes INT NOT NULL CHECK (duration_minutes > 0 AND duration_minutes <= 480),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_services_barber ON public.services(barber_id, is_active);

-- ============================================================================
-- 8. WORKING HOURS (day_of_week: 0=Sunday ... 6=Saturday)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.working_hours (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  is_working BOOLEAN NOT NULL DEFAULT TRUE,
  start_time TIME,
  end_time TIME,
  slot_interval_minutes SMALLINT NOT NULL DEFAULT 15 CHECK (slot_interval_minutes IN (10, 15, 20, 30, 60)),
  UNIQUE (barber_id, day_of_week),
  CHECK (
    (is_working = FALSE) OR
    (start_time IS NOT NULL AND end_time IS NOT NULL AND end_time > start_time)
  )
);

-- ============================================================================
-- 9. BREAKS (Daily recurring breaks per barber)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.breaks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  day_of_week SMALLINT CHECK (day_of_week IS NULL OR (day_of_week BETWEEN 0 AND 6)),
  label TEXT NOT NULL DEFAULT 'Pause',
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_breaks_barber ON public.breaks(barber_id, day_of_week);

-- ============================================================================
-- 10. SPECIAL AVAILABILITY (Exceptional closures / custom day hours)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.special_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  is_closed BOOLEAN NOT NULL DEFAULT TRUE,
  start_time TIME,
  end_time TIME,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (barber_id, date),
  CHECK (
    (is_closed = TRUE) OR
    (start_time IS NOT NULL AND end_time IS NOT NULL AND end_time > start_time)
  )
);

CREATE INDEX IF NOT EXISTS idx_special_availability_lookup ON public.special_availability(barber_id, date);

-- ============================================================================
-- 11. APPOINTMENTS (Centralized booking table + anti-double-booking)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code TEXT NOT NULL UNIQUE,
  tracking_code_hash TEXT NOT NULL,
  salon_id UUID REFERENCES public.salons(id) ON DELETE SET NULL,
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE RESTRICT,
  service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  client_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_guest BOOLEAN NOT NULL DEFAULT FALSE,
  guest_first_name TEXT,
  guest_last_name TEXT,
  guest_phone TEXT,
  guest_phone_normalized TEXT,
  client_name_snapshot TEXT NOT NULL,
  client_phone_snapshot TEXT NOT NULL,
  whatsapp_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  service_name_snapshot TEXT NOT NULL,
  price_snapshot NUMERIC(10,2) NOT NULL CHECK (price_snapshot >= 0),
  duration_snapshot INT NOT NULL CHECK (duration_snapshot > 0),
  currency_snapshot TEXT NOT NULL DEFAULT 'TND',
  appointment_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  time_range TSTZRANGE NOT NULL,
  status public.appointment_status NOT NULL DEFAULT 'pending',
  payment_status public.payment_status NOT NULL DEFAULT 'unpaid',
  paid_amount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  notes TEXT,
  cancellation_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  cancelled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  reminder_24h_sent_at TIMESTAMPTZ,
  reminder_2h_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at),
  -- CRITICAL: Database-level protection against simultaneous double booking
  CONSTRAINT no_overlapping_active_appointments EXCLUDE USING gist (
    barber_id WITH =,
    time_range WITH &&
  ) WHERE (status IN ('pending', 'confirmed'))
);

CREATE INDEX IF NOT EXISTS idx_appointments_barber_date ON public.appointments(barber_id, appointment_date);
CREATE INDEX IF NOT EXISTS idx_appointments_salon_date ON public.appointments(salon_id, appointment_date);
CREATE INDEX IF NOT EXISTS idx_appointments_client ON public.appointments(client_profile_id, appointment_date DESC);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON public.appointments(status, starts_at);
CREATE INDEX IF NOT EXISTS idx_appointments_tracking ON public.appointments(tracking_code_hash, guest_phone_normalized);

-- ============================================================================
-- 12. APPOINTMENT HISTORY (Full status audit trail)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.appointment_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  old_status public.appointment_status,
  new_status public.appointment_status NOT NULL,
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  changed_role TEXT NOT NULL DEFAULT 'system',
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_appointment_history_appt ON public.appointment_history(appointment_id, created_at DESC);

-- ============================================================================
-- 13. WAITING LIST
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.waiting_list (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  client_name TEXT NOT NULL,
  client_phone TEXT NOT NULL,
  client_phone_normalized TEXT NOT NULL,
  whatsapp_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  desired_date DATE NOT NULL,
  desired_from TIME,
  desired_to TIME,
  status public.waitlist_status NOT NULL DEFAULT 'waiting',
  notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (desired_to IS NULL OR desired_from IS NULL OR desired_to > desired_from)
);

CREATE INDEX IF NOT EXISTS idx_waiting_list_lookup ON public.waiting_list(barber_id, desired_date, status);

-- ============================================================================
-- 14. BARBER PHOTOS (Maximum 2 photos in v1)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.barber_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  public_url TEXT NOT NULL,
  caption TEXT,
  slot_index SMALLINT NOT NULL CHECK (slot_index IN (1, 2)),
  size_bytes INT CHECK (size_bytes IS NULL OR size_bytes <= 5242880),
  mime_type TEXT CHECK (mime_type IS NULL OR mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (barber_id, slot_index)
);

-- ============================================================================
-- 15. REVIEWS (1 review per completed appointment, immutable by barber)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL UNIQUE REFERENCES public.appointments(id) ON DELETE CASCADE,
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  moderated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  moderation_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reviews_barber ON public.reviews(barber_id, is_visible, created_at DESC);

-- ============================================================================
-- 16. LOYALTY ACCOUNTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.loyalty_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL UNIQUE REFERENCES public.clients(id) ON DELETE CASCADE,
  points_balance INT NOT NULL DEFAULT 0 CHECK (points_balance >= 0),
  total_earned INT NOT NULL DEFAULT 0 CHECK (total_earned >= 0),
  total_spent INT NOT NULL DEFAULT 0 CHECK (total_spent >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 17. LOYALTY TRANSACTIONS (Idempotent earn per completed appointment)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.loyalty_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loyalty_account_id UUID NOT NULL REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  type public.loyalty_tx_type NOT NULL,
  points INT NOT NULL CHECK (points <> 0),
  description TEXT,
  reason TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- CRITICAL: Prevent multiple point awards for the same appointment
CREATE UNIQUE INDEX IF NOT EXISTS idx_loyalty_unique_earn_per_appointment
  ON public.loyalty_transactions(appointment_id)
  WHERE (type = 'earn' AND appointment_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_loyalty_tx_client ON public.loyalty_transactions(client_id, created_at DESC);

-- ============================================================================
-- 18. REWARDS (Structure prepared for future conversion rules)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title_ar TEXT NOT NULL,
  title_fr TEXT NOT NULL,
  description_ar TEXT,
  description_fr TEXT,
  points_required INT CHECK (points_required IS NULL OR points_required > 0),
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 19. NOTIFICATIONS (In-app & dashboard)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_phone TEXT,
  barber_id UUID REFERENCES public.barbers(id) ON DELETE CASCADE,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  title_ar TEXT NOT NULL,
  title_fr TEXT NOT NULL,
  body_ar TEXT NOT NULL,
  body_fr TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications(recipient_profile_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_barber ON public.notifications(barber_id, created_at DESC);

-- ============================================================================
-- 20. NOTIFICATION LOGS (WhatsApp / Web Push delivery audit)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID REFERENCES public.notifications(id) ON DELETE SET NULL,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  channel public.notification_channel NOT NULL,
  template_name TEXT,
  recipient TEXT NOT NULL,
  status public.notification_delivery_status NOT NULL DEFAULT 'queued',
  provider_message_id TEXT,
  error_message TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notification_logs_appt ON public.notification_logs(appointment_id, created_at DESC);

-- ============================================================================
-- 21. EXPENSES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  salon_id UUID REFERENCES public.salons(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'general',
  description TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL DEFAULT 'TND',
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expenses_barber_date ON public.expenses(barber_id, expense_date DESC);

-- ============================================================================
-- 22. TRANSACTIONS (Revenues & payments)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID REFERENCES public.barbers(id) ON DELETE CASCADE,
  salon_id UUID REFERENCES public.salons(id) ON DELETE SET NULL,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  order_id UUID,
  type public.financial_tx_type NOT NULL,
  status public.financial_tx_status NOT NULL DEFAULT 'pending',
  amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL DEFAULT 'TND',
  payment_method TEXT NOT NULL DEFAULT 'cash',
  note TEXT,
  transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_barber_date ON public.transactions(barber_id, transaction_date DESC);

-- ============================================================================
-- 23. PRODUCTS (Boutique)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID REFERENCES public.barbers(id) ON DELETE CASCADE,
  salon_id UUID REFERENCES public.salons(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  name_ar TEXT,
  name_fr TEXT,
  description TEXT,
  photo_url TEXT,
  storage_path TEXT,
  cost_price NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  sale_price NUMERIC(10,2) NOT NULL CHECK (sale_price >= 0),
  currency TEXT NOT NULL DEFAULT 'TND',
  stock_quantity INT NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_barber ON public.products(barber_id, is_active);

-- ============================================================================
-- 24. ORDERS (Boutique sales)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  barber_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
  salon_id UUID REFERENCES public.salons(id) ON DELETE SET NULL,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  buyer_name TEXT,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price_snapshot NUMERIC(10,2) NOT NULL CHECK (unit_price_snapshot >= 0),
  unit_cost_snapshot NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (unit_cost_snapshot >= 0),
  total_amount NUMERIC(10,2) NOT NULL CHECK (total_amount >= 0),
  profit_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  status public.order_status NOT NULL DEFAULT 'completed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_barber ON public.orders(barber_id, created_at DESC);

-- Add FK on transactions.order_id
DO $$ BEGIN
  ALTER TABLE public.transactions
    ADD CONSTRAINT fk_transactions_order FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 25. SUBSCRIPTIONS (2m=20 DT, 6m=40 DT, 12m=80 DT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  salon_id UUID REFERENCES public.salons(id) ON DELETE SET NULL,
  plan_code public.subscription_plan_code NOT NULL,
  duration_months INT NOT NULL CHECK (duration_months IN (2, 6, 12)),
  price_tnd NUMERIC(10,2) NOT NULL CHECK (price_tnd > 0),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  status public.subscription_status NOT NULL DEFAULT 'pending',
  auto_alert_sent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (expires_at > starts_at),
  CHECK (
    (plan_code = '2m' AND duration_months = 2 AND price_tnd = 20) OR
    (plan_code = '6m' AND duration_months = 6 AND price_tnd = 40) OR
    (plan_code = '12m' AND duration_months = 12 AND price_tnd = 80)
  )
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_barber ON public.subscriptions(barber_id, status, expires_at);

-- ============================================================================
-- 26. SUBSCRIPTION PAYMENTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.subscription_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  amount_tnd NUMERIC(10,2) NOT NULL CHECK (amount_tnd > 0),
  payment_method TEXT NOT NULL DEFAULT 'manual',
  provider_reference TEXT,
  status public.subscription_payment_status NOT NULL DEFAULT 'pending',
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_payments_sub ON public.subscription_payments(subscription_id);

-- ============================================================================
-- 27. REPORTS (Admin quality moderation & complaints)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  barber_id UUID REFERENCES public.barbers(id) ON DELETE CASCADE,
  review_id UUID REFERENCES public.reviews(id) ON DELETE CASCADE,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  resolution_note TEXT,
  resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
