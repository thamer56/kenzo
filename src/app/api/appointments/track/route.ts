import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { hashTrackingCode, timingSafeEqualHex } from '@/lib/security/tracking';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { normalizePhone } from '@/lib/utils';

const trackSchema = z.object({
  trackingCode: z.string().trim().min(5).max(32),
  phone: z.string().trim().min(6).max(30),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`track:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many attempts. Please try again shortly.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = trackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid tracking code or phone number.' }, { status: 400 });
  }

  const admin = createServiceRoleClient();
  if (!admin) {
    return NextResponse.json({ error: 'Database service not configured.' }, { status: 503 });
  }

  const codeHash = hashTrackingCode(parsed.data.trackingCode);
  const phoneNorm = normalizePhone(parsed.data.phone);

  const { data: appt } = await admin
    .from('appointments')
    .select(
      `
      id, reference_code, tracking_code_hash, is_guest,
      client_name_snapshot, client_phone_snapshot, guest_phone_normalized,
      service_name_snapshot, price_snapshot, duration_snapshot, currency_snapshot,
      appointment_date, start_time, end_time, starts_at, ends_at,
      status, notes, cancellation_reason, cancelled_at, created_at,
      barber:barbers(id, slug, display_name, salon_name, address, city, region, phone, cancellation_min_hours)
    `
    )
    .eq('tracking_code_hash', codeHash)
    .maybeSingle();

  if (!appt || !timingSafeEqualHex(appt.tracking_code_hash, codeHash)) {
    return NextResponse.json({ error: 'No matching appointment found.' }, { status: 404 });
  }

  const storedPhoneNorm = normalizePhone(appt.guest_phone_normalized || appt.client_phone_snapshot || '');
  if (!phoneNorm || storedPhoneNorm !== phoneNorm) {
    return NextResponse.json({ error: 'No matching appointment found.' }, { status: 404 });
  }

  const barber = Array.isArray(appt.barber) ? appt.barber[0] : appt.barber;
  const minHours = barber?.cancellation_min_hours ?? 3;
  const msUntil = new Date(appt.starts_at).getTime() - Date.now();
  const canCancelStatus = appt.status === 'pending' || appt.status === 'confirmed';
  const canCancel = canCancelStatus && msUntil >= minHours * 3600_000;

  return NextResponse.json({
    appointment: {
      id: appt.id,
      reference_code: appt.reference_code,
      client_name_snapshot: appt.client_name_snapshot,
      service_name_snapshot: appt.service_name_snapshot,
      price_snapshot: appt.price_snapshot,
      duration_snapshot: appt.duration_snapshot,
      currency_snapshot: appt.currency_snapshot,
      appointment_date: appt.appointment_date,
      start_time: appt.start_time,
      end_time: appt.end_time,
      starts_at: appt.starts_at,
      status: appt.status,
      notes: appt.notes,
      cancellation_reason: appt.cancellation_reason,
      cancelled_at: appt.cancelled_at,
      barber,
    },
    canCancel,
    cancellationMinHours: minHours,
  });
}
