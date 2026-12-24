import { createBrowserClient } from '@supabase/ssr';
import { getSupabasePublicKey, isSupabaseConfigured } from '@/lib/utils';

export function createClient() {
  if (!isSupabaseConfigured()) {
    return null;
  }
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    getSupabasePublicKey()!
  );
}
