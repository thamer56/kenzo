-- ============================================================================
-- KENZO Life v2.0 - Functions, Triggers & Atomic RPCs
-- Enforces server-side integrity, audit trail & idempotent loyalty rewards
-- ============================================================================

-- Helper: updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Apply updated_at triggers
DO $$
DECLARE tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'profiles','clients','salons','barbers','services',
      'appointments','rewards','products','subscriptions','reports'
    ])
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl);
  END LOOP;
END $$;

-- Helper: phone normalization (digits only, keeps leading +)
CREATE OR REPLACE FUNCTION public.normalize_phone(p_phone TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_phone IS NULL THEN NULL
    ELSE REGEXP_REPLACE(TRIM(p_phone), '[^0-9+]', '', 'g')
  END;
$$;

-- Trigger: maintain profiles.phone_normalized
CREATE OR REPLACE FUNCTION public.sync_profile_phone()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.phone_normalized := public.normalize_phone(NEW.phone);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_phone ON public.profiles;
CREATE TRIGGER trg_profiles_phone
  BEFORE INSERT OR UPDATE OF phone ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_phone();

-- Trigger: automatically create profile + client/barber record on auth signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_role public.user_role := 'client';
  v_first TEXT := COALESCE(NEW.raw_user_meta_data->>'first_name', '');
  v_last TEXT := COALESCE(NEW.raw_user_meta_data->>'last_name', '');
  v_phone TEXT := NEW.raw_user_meta_data->>'phone';
  v_locale TEXT := COALESCE(NEW.raw_user_meta_data->>'preferred_locale', 'ar');
  v_client_id UUID;
  v_slug TEXT;
BEGIN
  IF (NEW.raw_user_meta_data->>'role') IN ('barber', 'client') THEN
    v_role := (NEW.raw_user_meta_data->>'role')::public.user_role;
  END IF;
  -- Never allow self-registration as 'admin' via user metadata!

  IF v_locale NOT IN ('ar', 'fr') THEN
    v_locale := 'ar';
  END IF;

  INSERT INTO public.profiles (id, role, first_name, last_name, phone, preferred_locale)
  VALUES (NEW.id, v_role, v_first, v_last, v_phone, v_locale)
  ON CONFLICT (id) DO NOTHING;

  IF v_role = 'client' THEN
    INSERT INTO public.clients (profile_id, whatsapp_number)
    VALUES (NEW.id, v_phone)
    ON CONFLICT (profile_id) DO NOTHING
    RETURNING id INTO v_client_id;

    IF v_client_id IS NOT NULL THEN
      INSERT INTO public.loyalty_accounts (client_id)
      VALUES (v_client_id)
      ON CONFLICT (client_id) DO NOTHING;
    END IF;
  ELSIF v_role = 'barber' THEN
    v_slug := LOWER(REGEXP_REPLACE(COALESCE(NULLIF(TRIM(v_first || '-' || v_last), '-'), 'barber'), '[^a-zA-Z0-9]+', '-', 'g'))
              || '-' || SUBSTRING(REPLACE(NEW.id::text, '-', ''), 1, 6);

    INSERT INTO public.barbers (profile_id, slug, first_name, last_name, display_name, phone, whatsapp_number)
    VALUES (
      NEW.id,
      v_slug,
      v_first,
      v_last,
      TRIM(v_first || ' ' || v_last),
      COALESCE(v_phone, ''),
      COALESCE(v_phone, '')
    )
    ON CONFLICT (profile_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Trigger: compute barber.is_profile_complete automatically
CREATE OR REPLACE FUNCTION public.check_barber_profile_complete()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_has_location BOOLEAN;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.barber_locations bl WHERE bl.barber_id = NEW.id)
  INTO v_has_location;

  NEW.is_profile_complete := (
    COALESCE(TRIM(NEW.first_name), '') <> '' AND
    COALESCE(TRIM(NEW.last_name), '') <> '' AND
    COALESCE(TRIM(NEW.phone), '') <> '' AND
    COALESCE(TRIM(NEW.whatsapp_number), '') <> '' AND
    COALESCE(TRIM(NEW.salon_name), '') <> '' AND
    COALESCE(TRIM(NEW.address), '') <> '' AND
    COALESCE(TRIM(NEW.city), '') <> '' AND
    COALESCE(TRIM(NEW.region), '') <> '' AND
    v_has_location
  );

  -- Cannot be published if required fields are incomplete or admin has not validated;
  -- automatically publish once BOTH are true.
  IF NOT NEW.is_profile_complete OR NOT NEW.is_validated THEN
    NEW.is_published := FALSE;
  ELSE
    NEW.is_published := TRUE;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_barbers_complete ON public.barbers;
CREATE TRIGGER trg_barbers_complete
  BEFORE INSERT OR UPDATE ON public.barbers
  FOR EACH ROW EXECUTE FUNCTION public.check_barber_profile_complete();

-- Trigger: re-evaluate barber profile completeness when location is added/updated
CREATE OR REPLACE FUNCTION public.touch_barber_on_location_change()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.barbers SET updated_at = NOW() WHERE id = COALESCE(NEW.barber_id, OLD.barber_id);
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_barber_locations_touch ON public.barber_locations;
CREATE TRIGGER trg_barber_locations_touch
  AFTER INSERT OR UPDATE OR DELETE ON public.barber_locations
  FOR EACH ROW EXECUTE FUNCTION public.touch_barber_on_location_change();

-- Trigger: keep appointment time_range & history audit trail in sync
CREATE OR REPLACE FUNCTION public.sync_appointment_time_range()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.time_range := tstzrange(NEW.starts_at, NEW.ends_at, '[)');
  IF NEW.is_guest THEN
    NEW.guest_phone_normalized := public.normalize_phone(NEW.guest_phone);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_appointments_time_range ON public.appointments;
CREATE TRIGGER trg_appointments_time_range
  BEFORE INSERT OR UPDATE OF starts_at, ends_at, guest_phone, is_guest ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.sync_appointment_time_range();

-- Trigger: log appointment status changes & award loyalty points ONCE on completed
CREATE OR REPLACE FUNCTION public.on_appointment_status_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_points INT;
  v_account_id UUID;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.appointment_history (appointment_id, old_status, new_status, changed_by, changed_role, reason)
    VALUES (NEW.id, NULL, NEW.status, auth.uid(), COALESCE(public.current_user_role()::text, 'guest'), 'created');
    RETURN NEW;
  END IF;

  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.appointment_history (appointment_id, old_status, new_status, changed_by, changed_role, reason)
    VALUES (
      NEW.id,
      OLD.status,
      NEW.status,
      auth.uid(),
      COALESCE(public.current_user_role()::text, 'system'),
      NEW.cancellation_reason
    );

    -- Award loyalty points ONLY when:
    -- 1. status transitions to 'completed'
    -- 2. client is registered (is_guest = FALSE and client_id IS NOT NULL)
    -- 3. protected by unique index idx_loyalty_unique_earn_per_appointment
    IF NEW.status = 'completed' AND NOT NEW.is_guest AND NEW.client_id IS NOT NULL THEN
      SELECT COALESCE((value)::text::int, 10)
      INTO v_points
      FROM public.platform_settings
      WHERE key = 'loyalty_points_per_completed_appointment';

      v_points := COALESCE(v_points, 10);

      SELECT id INTO v_account_id
      FROM public.loyalty_accounts
      WHERE client_id = NEW.client_id;

      IF v_account_id IS NULL THEN
        INSERT INTO public.loyalty_accounts (client_id)
        VALUES (NEW.client_id)
        RETURNING id INTO v_account_id;
      END IF;

      INSERT INTO public.loyalty_transactions (
        loyalty_account_id, client_id, appointment_id, type, points, description, created_by
      )
      VALUES (
        v_account_id,
        NEW.client_id,
        NEW.id,
        'earn',
        v_points,
        'Points fidélité - prestation effectuée (' || NEW.reference_code || ')',
        auth.uid()
      )
      ON CONFLICT (appointment_id) WHERE (type = 'earn' AND appointment_id IS NOT NULL) DO NOTHING;

      IF FOUND THEN
        UPDATE public.loyalty_accounts
        SET points_balance = points_balance + v_points,
            total_earned = total_earned + v_points,
            updated_at = NOW()
        WHERE id = v_account_id;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Helper functions for RLS (declared before triggers referencing them)
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin' AND is_active = TRUE);
$$;

CREATE OR REPLACE FUNCTION public.my_barber_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.barbers WHERE profile_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.my_client_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.clients WHERE profile_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_salon_manager(p_salon_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_salon_id IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.salons s WHERE s.id = p_salon_id AND s.owner_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.salon_members sm
      WHERE sm.salon_id = p_salon_id
        AND sm.profile_id = auth.uid()
        AND sm.is_active = TRUE
        AND sm.role IN ('owner', 'manager')
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_barber_data(p_barber_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin()
    OR EXISTS (SELECT 1 FROM public.barbers b WHERE b.id = p_barber_id AND b.profile_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.barbers b
      WHERE b.id = p_barber_id
        AND b.salon_id IS NOT NULL
        AND public.is_salon_manager(b.salon_id)
    );
$$;

DROP TRIGGER IF EXISTS trg_appointments_status_change ON public.appointments;
CREATE TRIGGER trg_appointments_status_change
  AFTER INSERT OR UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.on_appointment_status_change();

-- Trigger: recalculate barber rating average & count on review changes
CREATE OR REPLACE FUNCTION public.recalc_barber_rating()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_barber_id UUID := COALESCE(NEW.barber_id, OLD.barber_id);
BEGIN
  UPDATE public.barbers b
  SET rating_avg = COALESCE((
        SELECT ROUND(AVG(r.rating)::numeric, 2)
        FROM public.reviews r
        WHERE r.barber_id = v_barber_id AND r.is_visible = TRUE
      ), 0),
      rating_count = (
        SELECT COUNT(*)
        FROM public.reviews r
        WHERE r.barber_id = v_barber_id AND r.is_visible = TRUE
      )
  WHERE b.id = v_barber_id;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_reviews_rating ON public.reviews;
CREATE TRIGGER trg_reviews_rating
  AFTER INSERT OR UPDATE OR DELETE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.recalc_barber_rating();

-- Trigger: enforce review eligibility (completed appointment, registered owner, not cancelled)
CREATE OR REPLACE FUNCTION public.validate_review_eligibility()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_appt RECORD;
BEGIN
  SELECT id, barber_id, client_id, is_guest, status
  INTO v_appt
  FROM public.appointments
  WHERE id = NEW.appointment_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Appointment not found';
  END IF;

  IF v_appt.status <> 'completed' THEN
    RAISE EXCEPTION 'Reviews are only allowed for completed appointments';
  END IF;

  IF v_appt.is_guest OR v_appt.client_id IS NULL THEN
    RAISE EXCEPTION 'Guest appointments cannot leave verified reviews';
  END IF;

  IF v_appt.client_id <> NEW.client_id THEN
    RAISE EXCEPTION 'Only the client of this appointment can review it';
  END IF;

  NEW.barber_id := v_appt.barber_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reviews_validate ON public.reviews;
CREATE TRIGGER trg_reviews_validate
  BEFORE INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_review_eligibility();

-- Trigger: enforce max 2 photos per barber (v1 spec)
CREATE OR REPLACE FUNCTION public.enforce_barber_photo_limit()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_count INT;
BEGIN
  SELECT COUNT(*) INTO v_count
  FROM public.barber_photos
  WHERE barber_id = NEW.barber_id
    AND id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid);

  IF v_count >= 2 THEN
    RAISE EXCEPTION 'Maximum 2 gallery photos allowed per barber in v1';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_barber_photos_limit ON public.barber_photos;
CREATE TRIGGER trg_barber_photos_limit
  BEFORE INSERT ON public.barber_photos
  FOR EACH ROW EXECUTE FUNCTION public.enforce_barber_photo_limit();

-- Atomic RPC: decrement product stock on completed order
CREATE OR REPLACE FUNCTION public.create_shop_order(
  p_product_id UUID,
  p_quantity INT,
  p_buyer_name TEXT DEFAULT NULL,
  p_client_id UUID DEFAULT NULL
)
RETURNS public.orders LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_product public.products;
  v_order public.orders;
BEGIN
  IF p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be positive';
  END IF;

  SELECT * INTO v_product FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  IF NOT (public.is_admin() OR (v_product.barber_id IS NOT NULL AND public.can_access_barber_data(v_product.barber_id))) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF v_product.stock_quantity < p_quantity THEN
    RAISE EXCEPTION 'Insufficient stock';
  END IF;

  UPDATE public.products
  SET stock_quantity = stock_quantity - p_quantity
  WHERE id = p_product_id;

  INSERT INTO public.orders (
    product_id, barber_id, salon_id, client_id, buyer_name,
    quantity, unit_price_snapshot, unit_cost_snapshot, total_amount, profit_amount, status
  )
  VALUES (
    v_product.id,
    v_product.barber_id,
    v_product.salon_id,
    p_client_id,
    p_buyer_name,
    p_quantity,
    v_product.sale_price,
    v_product.cost_price,
    v_product.sale_price * p_quantity,
    (v_product.sale_price - v_product.cost_price) * p_quantity,
    'completed'
  )
  RETURNING * INTO v_order;

  INSERT INTO public.transactions (
    barber_id, salon_id, order_id, type, status, amount, currency, note, transaction_date
  )
  VALUES (
    v_product.barber_id,
    v_product.salon_id,
    v_order.id,
    'product_sale',
    'paid',
    v_order.total_amount,
    v_product.currency,
    v_product.name || ' x' || p_quantity,
    CURRENT_DATE
  );

  RETURN v_order;
END;
$$;
