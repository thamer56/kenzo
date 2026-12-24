import { NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server';

async function requireAdmin() {
  const userClient = await createServerSupabaseClient();
  if (!userClient) {
    return { error: NextResponse.json({ error: 'Database not configured' }, { status: 503 }) };
  }
  const { data: authData } = await userClient.auth.getUser();
  if (!authData?.user) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  const admin = createServiceRoleClient();
  if (!admin) {
    return { error: NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY not configured' }, { status: 503 }) };
  }

  const { data: profile } = await admin
    .from('profiles')
    .select('role, is_active')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (profile?.role !== 'admin' || profile.is_active === false) {
    return { error: NextResponse.json({ error: 'Forbidden: admin only' }, { status: 403 }) };
  }

  return { admin, callerId: authData.user.id };
}

/**
 * GET /api/admin/users
 * Lists all accounts with profile, email (from Auth), and barber/location info.
 * Never returns passwords or password hashes.
 */
export async function GET() {
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;
  const { admin } = auth;

  const [{ data: profiles, error: pErr }, { data: barbers }, { data: authList, error: aErr }] =
    await Promise.all([
      admin.from('profiles').select('*').order('created_at', { ascending: false }).limit(500),
      admin
        .from('barbers')
        .select('id, profile_id, salon_name, city, region, address, is_validated, is_published, is_profile_complete'),
      admin.auth.admin.listUsers({ perPage: 500 }),
    ]);

  if (pErr) return NextResponse.json({ error: pErr.message }, { status: 500 });
  if (aErr) return NextResponse.json({ error: aErr.message }, { status: 500 });

  const emailById = new Map<string, string>();
  const lastSignInById = new Map<string, string | null>();
  (authList?.users || []).forEach((u) => {
    if (u.email) emailById.set(u.id, u.email);
    lastSignInById.set(u.id, u.last_sign_in_at ?? null);
  });

  const barberByProfileId = new Map<string, Record<string, unknown>>();
  (barbers || []).forEach((b) => {
    barberByProfileId.set(b.profile_id, b);
  });

  const users = (profiles || []).map((p) => ({
    ...p,
    email: emailById.get(p.id) || '',
    last_sign_in_at: lastSignInById.get(p.id) ?? null,
    barber: barberByProfileId.get(p.id) ?? null,
  }));

  return NextResponse.json({ users });
}
