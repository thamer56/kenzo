-- ============================================================================
-- KENZO Life v2.0 - Row Level Security (RLS) Policies & Storage Rules
-- Principle: least privilege, strict role & salon isolation
-- ============================================================================

-- Enable RLS on every table
DO $$
DECLARE tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'platform_settings','profiles','clients','salons','barbers','salon_members',
      'barber_locations','services','working_hours','breaks','special_availability',
      'appointments','appointment_history','waiting_list','barber_photos','reviews',
      'loyalty_accounts','loyalty_transactions','rewards','notifications',
      'notification_logs','expenses','transactions','products','orders',
      'subscriptions','subscription_payments','reports'
    ])
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END $$;

-- PLATFORM SETTINGS: public read, admin write
CREATE POLICY "settings_read_all" ON public.platform_settings FOR SELECT USING (TRUE);
CREATE POLICY "settings_admin_write" ON public.platform_settings FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- PROFILES: user reads/updates own profile (cannot change role!), admin reads/updates all
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles FOR SELECT
  USING (id = auth.uid() OR public.is_admin());
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()));
CREATE POLICY "profiles_admin_all" ON public.profiles FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- CLIENTS: own or admin
CREATE POLICY "clients_own_select" ON public.clients FOR SELECT
  USING (profile_id = auth.uid() OR public.is_admin());
CREATE POLICY "clients_own_update" ON public.clients FOR UPDATE
  USING (profile_id = auth.uid()) WITH CHECK (profile_id = auth.uid());
CREATE POLICY "clients_admin_all" ON public.clients FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- SALONS: public reads published active salons; owner/manager/admin manage
CREATE POLICY "salons_public_read" ON public.salons FOR SELECT
  USING ((is_published = TRUE AND is_active = TRUE) OR owner_id = auth.uid() OR public.is_salon_manager(id) OR public.is_admin());
CREATE POLICY "salons_owner_insert" ON public.salons FOR INSERT
  WITH CHECK (owner_id = auth.uid() OR public.is_admin());
CREATE POLICY "salons_manage_update" ON public.salons FOR UPDATE
  USING (owner_id = auth.uid() OR public.is_salon_manager(id) OR public.is_admin())
  WITH CHECK (owner_id = auth.uid() OR public.is_salon_manager(id) OR public.is_admin());
CREATE POLICY "salons_admin_delete" ON public.salons FOR DELETE
  USING (public.is_admin());

-- BARBERS: public reads validated & published barbers; barber/manager/admin manage
CREATE POLICY "barbers_public_read" ON public.barbers FOR SELECT
  USING ((is_published = TRUE AND is_validated = TRUE) OR public.can_access_barber_data(id));
CREATE POLICY "barbers_own_update" ON public.barbers FOR UPDATE
  USING (profile_id = auth.uid() OR public.is_admin())
  WITH CHECK (
    public.is_admin() OR (
      profile_id = auth.uid()
      AND is_validated = (SELECT b.is_validated FROM public.barbers b WHERE b.id = id)
    )
  );
CREATE POLICY "barbers_admin_all" ON public.barbers FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- SALON MEMBERS: salon managers/admin manage; members can view self
CREATE POLICY "salon_members_select" ON public.salon_members FOR SELECT
  USING (profile_id = auth.uid() OR public.is_salon_manager(salon_id) OR public.is_admin());
CREATE POLICY "salon_members_manage" ON public.salon_members FOR ALL
  USING (public.is_salon_manager(salon_id) OR public.is_admin())
  WITH CHECK (public.is_salon_manager(salon_id) OR public.is_admin());

-- BARBER LOCATIONS: public read for published barbers; barber/admin write
CREATE POLICY "barber_locations_read" ON public.barber_locations FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.barbers b WHERE b.id = barber_id AND b.is_published = TRUE AND b.is_validated = TRUE)
    OR public.can_access_barber_data(barber_id)
  );
CREATE POLICY "barber_locations_write" ON public.barber_locations FOR ALL
  USING (public.can_access_barber_data(barber_id))
  WITH CHECK (public.can_access_barber_data(barber_id));

-- SERVICES: public read active services of published barbers; barber/manager/admin write
CREATE POLICY "services_read" ON public.services FOR SELECT
  USING (
    (is_active = TRUE AND EXISTS (SELECT 1 FROM public.barbers b WHERE b.id = barber_id AND b.is_published = TRUE AND b.is_validated = TRUE))
    OR public.can_access_barber_data(barber_id)
  );
CREATE POLICY "services_write" ON public.services FOR ALL
  USING (public.can_access_barber_data(barber_id))
  WITH CHECK (public.can_access_barber_data(barber_id));

-- WORKING HOURS, BREAKS, SPECIAL AVAILABILITY: public read for published barbers; barber/manager/admin write
CREATE POLICY "working_hours_read" ON public.working_hours FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.barbers b WHERE b.id = barber_id AND b.is_published = TRUE AND b.is_validated = TRUE)
    OR public.can_access_barber_data(barber_id)
  );
CREATE POLICY "working_hours_write" ON public.working_hours FOR ALL
  USING (public.can_access_barber_data(barber_id))
  WITH CHECK (public.can_access_barber_data(barber_id));

CREATE POLICY "breaks_read" ON public.breaks FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.barbers b WHERE b.id = barber_id AND b.is_published = TRUE AND b.is_validated = TRUE)
    OR public.can_access_barber_data(barber_id)
  );
CREATE POLICY "breaks_write" ON public.breaks FOR ALL
  USING (public.can_access_barber_data(barber_id))
  WITH CHECK (public.can_access_barber_data(barber_id));

CREATE POLICY "special_avail_read" ON public.special_availability FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.barbers b WHERE b.id = barber_id AND b.is_published = TRUE AND b.is_validated = TRUE)
    OR public.can_access_barber_data(barber_id)
  );
CREATE POLICY "special_avail_write" ON public.special_availability FOR ALL
  USING (public.can_access_barber_data(barber_id))
  WITH CHECK (public.can_access_barber_data(barber_id));

-- APPOINTMENTS: strictly scoped!
-- Guest bookings & tracking go exclusively through verified Next.js server API routes (service role)
CREATE POLICY "appointments_select" ON public.appointments FOR SELECT
  USING (
    client_profile_id = auth.uid()
    OR public.can_access_barber_data(barber_id)
  );
CREATE POLICY "appointments_barber_update" ON public.appointments FOR UPDATE
  USING (public.can_access_barber_data(barber_id))
  WITH CHECK (public.can_access_barber_data(barber_id));
CREATE POLICY "appointments_admin_all" ON public.appointments FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- APPOINTMENT HISTORY: same scope as appointment, append-only via trigger/server
CREATE POLICY "appointment_history_select" ON public.appointment_history FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = appointment_id
        AND (a.client_profile_id = auth.uid() OR public.can_access_barber_data(a.barber_id))
    )
  );

-- WAITING LIST: client sees own; barber/manager/admin see barber's waitlist
CREATE POLICY "waiting_list_select" ON public.waiting_list FOR SELECT
  USING (client_id = public.my_client_id() OR public.can_access_barber_data(barber_id));
CREATE POLICY "waiting_list_barber_manage" ON public.waiting_list FOR UPDATE
  USING (public.can_access_barber_data(barber_id))
  WITH CHECK (public.can_access_barber_data(barber_id));

-- BARBER PHOTOS: public read for published barbers; barber/manager/admin write
CREATE POLICY "barber_photos_read" ON public.barber_photos FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.barbers b WHERE b.id = barber_id AND b.is_published = TRUE AND b.is_validated = TRUE)
    OR public.can_access_barber_data(barber_id)
  );
CREATE POLICY "barber_photos_write" ON public.barber_photos FOR ALL
  USING (public.can_access_barber_data(barber_id))
  WITH CHECK (public.can_access_barber_data(barber_id));

-- REVIEWS: public reads visible reviews; client inserts for own completed appointment;
--          BARBER CANNOT UPDATE/DELETE REVIEWS; only admin moderates!
CREATE POLICY "reviews_public_read" ON public.reviews FOR SELECT
  USING (is_visible = TRUE OR client_id = public.my_client_id() OR public.is_admin());
CREATE POLICY "reviews_client_insert" ON public.reviews FOR INSERT
  WITH CHECK (client_id = public.my_client_id());
CREATE POLICY "reviews_admin_moderate" ON public.reviews FOR UPDATE
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "reviews_admin_delete" ON public.reviews FOR DELETE
  USING (public.is_admin());

-- LOYALTY ACCOUNTS & TRANSACTIONS: client reads own; admin manages
CREATE POLICY "loyalty_accounts_select" ON public.loyalty_accounts FOR SELECT
  USING (client_id = public.my_client_id() OR public.is_admin());
CREATE POLICY "loyalty_accounts_admin_all" ON public.loyalty_accounts FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "loyalty_tx_select" ON public.loyalty_transactions FOR SELECT
  USING (client_id = public.my_client_id() OR public.is_admin());
CREATE POLICY "loyalty_tx_admin_all" ON public.loyalty_transactions FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- REWARDS: public read active; admin write
CREATE POLICY "rewards_read" ON public.rewards FOR SELECT USING (is_active = TRUE OR public.is_admin());
CREATE POLICY "rewards_admin_write" ON public.rewards FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- NOTIFICATIONS: recipient reads & marks read; barber reads barber notifications; admin all
CREATE POLICY "notifications_select" ON public.notifications FOR SELECT
  USING (
    recipient_profile_id = auth.uid()
    OR (barber_id IS NOT NULL AND public.can_access_barber_data(barber_id))
    OR public.is_admin()
  );
CREATE POLICY "notifications_update_read" ON public.notifications FOR UPDATE
  USING (recipient_profile_id = auth.uid() OR (barber_id IS NOT NULL AND public.can_access_barber_data(barber_id)))
  WITH CHECK (recipient_profile_id = auth.uid() OR (barber_id IS NOT NULL AND public.can_access_barber_data(barber_id)));
CREATE POLICY "notifications_admin_all" ON public.notifications FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- NOTIFICATION LOGS: admin & concerned barber read-only (writes via service role)
CREATE POLICY "notification_logs_select" ON public.notification_logs FOR SELECT
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = appointment_id AND public.can_access_barber_data(a.barber_id)
    )
  );

-- EXPENSES & TRANSACTIONS: barber/manager/admin
CREATE POLICY "expenses_access" ON public.expenses FOR ALL
  USING (public.can_access_barber_data(barber_id))
  WITH CHECK (public.can_access_barber_data(barber_id));

CREATE POLICY "transactions_access" ON public.transactions FOR ALL
  USING (public.is_admin() OR (barber_id IS NOT NULL AND public.can_access_barber_data(barber_id)))
  WITH CHECK (public.is_admin() OR (barber_id IS NOT NULL AND public.can_access_barber_data(barber_id)));

-- PRODUCTS & ORDERS: active products public read; barber/manager/admin write
CREATE POLICY "products_read" ON public.products FOR SELECT
  USING (is_active = TRUE OR public.is_admin() OR (barber_id IS NOT NULL AND public.can_access_barber_data(barber_id)));
CREATE POLICY "products_write" ON public.products FOR ALL
  USING (public.is_admin() OR (barber_id IS NOT NULL AND public.can_access_barber_data(barber_id)))
  WITH CHECK (public.is_admin() OR (barber_id IS NOT NULL AND public.can_access_barber_data(barber_id)));

CREATE POLICY "orders_select" ON public.orders FOR SELECT
  USING (
    client_id = public.my_client_id()
    OR public.is_admin()
    OR (barber_id IS NOT NULL AND public.can_access_barber_data(barber_id))
  );
CREATE POLICY "orders_write" ON public.orders FOR ALL
  USING (public.is_admin() OR (barber_id IS NOT NULL AND public.can_access_barber_data(barber_id)))
  WITH CHECK (public.is_admin() OR (barber_id IS NOT NULL AND public.can_access_barber_data(barber_id)));

-- SUBSCRIPTIONS & PAYMENTS: barber reads own; admin manages all
CREATE POLICY "subscriptions_select" ON public.subscriptions FOR SELECT
  USING (public.can_access_barber_data(barber_id));
CREATE POLICY "subscriptions_admin_all" ON public.subscriptions FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "subscription_payments_select" ON public.subscription_payments FOR SELECT
  USING (public.can_access_barber_data(barber_id));
CREATE POLICY "subscription_payments_admin_all" ON public.subscription_payments FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- REPORTS: authenticated client/barber creates; reporter & admin read; admin updates
CREATE POLICY "reports_insert" ON public.reports FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND reporter_profile_id = auth.uid());
CREATE POLICY "reports_select" ON public.reports FOR SELECT
  USING (reporter_profile_id = auth.uid() OR public.is_admin());
CREATE POLICY "reports_admin_update" ON public.reports FOR UPDATE
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ============================================================================
-- STORAGE BUCKETS (barber-gallery & products)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('barber-gallery', 'barber-gallery', TRUE, 5242880, ARRAY['image/jpeg','image/png','image/webp']),
  ('products', 'products', TRUE, 5242880, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "storage_public_read_gallery" ON storage.objects FOR SELECT
  USING (bucket_id IN ('barber-gallery', 'products'));

CREATE POLICY "storage_barber_upload_gallery" ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id IN ('barber-gallery', 'products')
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "storage_barber_delete_gallery" ON storage.objects FOR DELETE
  USING (
    bucket_id IN ('barber-gallery', 'products')
    AND auth.role() = 'authenticated'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
  );
