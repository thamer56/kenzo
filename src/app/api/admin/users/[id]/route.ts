import { NextResponse } from 'next/server';
import { z } from 'zod';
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

const patchUserSchema = z.object({
  first_name: z.string().trim().max(80).optional(),
  last_name: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  role: z.enum(['client', 'barber', 'admin']).optional(),
  is_active: z.boolean().optional(),
  email: z.string().trim().email().optional(),
  new_password: z.string().min(6).max(128).optional(),
  salon_name: z.string().trim().max(120).optional(),
  city: z.string().trim().max(80).optional(),
  region: z.string().trim().max(80).optional(),
});

/**
 * PATCH /api/admin/users/[id]
 * Updates profile/barber fields, email, or resets a user's password.
 * Existing passwords are never readable.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;
  const { admin } = auth;
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = patchUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;

  // 1. Update Auth email and/or reset password (never reads old password)
  if (d.email || d.new_password) {
    const authPayload: { email?: string; password?: string; email_confirm?: boolean } = {};
    if (d.email) {
      authPayload.email = d.email;
      authPayload.email_confirm = true;
    }
    if (d.new_password) {
      authPayload.password = d.new_password;
    }
    const { error: authErr } = await admin.auth.admin.updateUserById(id, authPayload);
    if (authErr) return NextResponse.json({ error: authErr.message }, { status: 500 });
  }

  // 2. Update profile fields
  const profilePatch: Record<string, unknown> = {};
  if (d.first_name !== undefined) profilePatch.first_name = d.first_name;
  if (d.last_name !== undefined) profilePatch.last_name = d.last_name;
  if (d.phone !== undefined) profilePatch.phone = d.phone;
  if (d.role !== undefined) profilePatch.role = d.role;
  if (d.is_active !== undefined) profilePatch.is_active = d.is_active;

  if (Object.keys(profilePatch).length > 0) {
    const { error: pErr } = await admin.from('profiles').update(profilePatch).eq('id', id);
    if (pErr) return NextResponse.json({ error: pErr.message }, { status: 500 });
  }

  // 3. Update barber fields if applicable
  const barberPatch: Record<string, unknown> = {};
  if (d.salon_name !== undefined) barberPatch.salon_name = d.salon_name;
  if (d.city !== undefined) barberPatch.city = d.city;
  if (d.region !== undefined) barberPatch.region = d.region;
  if (d.first_name !== undefined) barberPatch.first_name = d.first_name;
  if (d.last_name !== undefined) barberPatch.last_name = d.last_name;

  if (Object.keys(barberPatch).length > 0) {
    await admin.from('barbers').update(barberPatch).eq('profile_id', id);
  }

  return NextResponse.json({ ok: true });
}

/**
 * DELETE /api/admin/users/[id]
 * Deletes a user account from Supabase Auth (cascades to profile).
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;
  const { admin, callerId } = auth;
  const { id } = await context.params;

  if (id === callerId) {
    return NextResponse.json({ error: 'You cannot delete your own admin account.' }, { status: 400 });
  }

  // Clean up RESTRICT foreign keys before deleting auth user
  const { data: barberRow } = await admin
    .from('barbers')
    .select('id')
    .eq('profile_id', id)
    .maybeSingle();

  if (barberRow?.id) {
    await admin.from('appointments').delete().eq('barber_id', barberRow.id);
    const { data: products } = await admin
      .from('products')
      .select('id')
      .eq('barber_id', barberRow.id);
    if (products && products.length > 0) {
      await admin
        .from('orders')
        .delete()
        .in('product_id', products.map((p) => p.id));
    }
    await admin.from('products').delete().eq('barber_id', barberRow.id);
    await admin.from('barbers').delete().eq('id', barberRow.id);
  }
  await admin.from('salons').delete().eq('owner_id', id);
  await admin.from('clients').delete().eq('profile_id', id);
  await admin.from('profiles').delete().eq('id', id);

  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
