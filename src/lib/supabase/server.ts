import { createServerClient } from '@supabase/ssr';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { hasServiceRoleKey, isSupabaseConfigured } from '@/lib/utils';

export async function createServerSupabaseClient() {
  if (!isSupabaseConfigured()) return null;

  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Ignored inside read-only Server Components
          }
        },
      },
    }
  );
}

/**
 * Server-only privileged client using SUPABASE_SERVICE_ROLE_KEY.
 * Used exclusively inside validated API routes (guest bookings, tracking lookup,
 * waitlist notifications, cron reminders, server-authoritative price checks).
 */
export function createServiceRoleClient() {
  if (!isSupabaseConfigured() || !hasServiceRoleKey()) return null;

  return createSupabaseAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}
