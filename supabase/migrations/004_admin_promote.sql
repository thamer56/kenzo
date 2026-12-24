-- ============================================================================
-- KENZO Life v2.0 - Idempotent Admin Account Promotion
-- Run this in Supabase SQL Editor AFTER running 001, 002, 003 AND creating
-- the user 'firas@kenzolife.tn' in Supabase Authentication -> Users.
--
-- Works even if the user was created BEFORE the triggers were installed.
-- Never stores plaintext passwords in SQL or source code.
-- ============================================================================

INSERT INTO public.profiles (id, role, first_name, last_name, preferred_locale, is_active)
SELECT
  u.id,
  'admin'::public.user_role,
  'Firas',
  'Admin',
  'fr',
  TRUE
FROM auth.users u
WHERE u.email = 'firas@kenzolife.tn'
ON CONFLICT (id) DO UPDATE
SET
  role = 'admin'::public.user_role,
  is_active = TRUE;

-- Verify the admin account exists and has role = 'admin'
SELECT u.email, p.role, p.is_active, p.created_at
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE u.email = 'firas@kenzolife.tn';
