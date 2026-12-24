import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server';
import { normalizePhone } from '@/lib/utils';

const waitlistSchema = z.object({
  barberId: z.string().uuid(),
  serviceId: z.string().uuid().optional().nullable(),
  clientName: z.string().trim().min(2).max(120),
  clientPhone: z.string().trim().min(6).max(30),
  desiredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  desiredFrom: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
  desiredTo: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
  whatsappOptIn: z.boolean().default(false),
});

export async function POST(request: Request) {
  const rl = checkRateLimit(`waitlist:${getClientIp(request)}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = waitlistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid waitlist entry' }, { status: 400 });
  }

  const admin = createServiceRoleClient();
  if (!admin) {
    return NextResponse.json({ error: 'Database service not configured.' }, { status: 503 });
  }

  let clientId: string | null = null;
  const userClient = await createServerSupabaseClient();
  if (userClient) {
    const { data: auth } = await userClient.auth.getUser();
    if (auth?.user) {
      const { data: client } = await admin
        .from('clients')
        .select('id')
        .eq('profile_id', auth.user.id)
        .maybeSingle();
      clientId = client?.id ?? null;
    }
  }

  const { data, error } = await admin
    .from('waiting_list')
    .insert({
      barber_id: parsed.data.barberId,
      service_id: parsed.data.serviceId ?? null,
      client_id: clientId,
      client_name: parsed.data.clientName,
      client_phone: parsed.data.clientPhone,
      client_phone_normalized: normalizePhone(parsed.data.clientPhone),
      whatsapp_opt_in: parsed.data.whatsappOptIn,
      desired_date: parsed.data.desiredDate,
      desired_from: parsed.data.desiredFrom ?? null,
      desired_to: parsed.data.desiredTo ?? null,
      status: 'waiting',
    })
    .select('id, desired_date, status')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ entry: data }, { status: 201 });
}
