import { NextResponse } from 'next/server';
import { z } from 'zod';
import { computeAvailableSlots } from '@/lib/booking/availability';
import { dispatchNotification } from '@/lib/notifications';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import {
  generateReferenceCode,
  generateTrackingCode,
  hashTrackingCode,
} from '@/lib/security/tracking';
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server';
import { normalizePhone } from '@/lib/utils';

const bookingSchema = z.object({
  barberId: z.string().uuid(),
  serviceId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  mode: z.enum(['guest', 'account']).default('guest'),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  phone: z.string().trim().min(6).max(30).optional(),
  notes: z.string().trim().max(500).optional(),
  whatsappOptIn: z.boolean().default(false),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`book:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many booking attempts. Please wait and retry.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const parsed = bookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid booking data', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const admin = createServiceRoleClient();
  if (!admin) {
    return NextResponse.json(
      { error: 'Server database configuration missing (SUPABASE_SERVICE_ROLE_KEY).' },
      { status: 503 }
    );
  }

  // Determine authenticated user if mode === 'account'
  const userClient = await createServerSupabaseClient();
  const { data: authData } = userClient ? await userClient.auth.getUser() : { data: { user: null } };
  const authUser = authData?.user ?? null;

  let isGuest = true;
  let clientId: string | null = null;
  let clientProfileId: string | null = null;
  let clientName = '';
  let clientPhone = '';

  if (input.mode === 'account' && authUser) {
    const [{ data: profile }, { data: clientRow }] = await Promise.all([
      admin
        .from('profiles')
        .select('id, first_name, last_name, phone')
        .eq('id', authUser.id)
        .maybeSingle(),
      admin.from('clients').select('id, whatsapp_number').eq('profile_id', authUser.id).maybeSingle(),
    ]);

    if (clientRow && profile) {
      isGuest = false;
      clientId = clientRow.id;
      clientProfileId = profile.id;
      clientName = `${input.firstName || profile.first_name} ${input.lastName || profile.last_name}`.trim();
      clientPhone = input.phone || profile.phone || clientRow.whatsapp_number || '';
    }
  }

  if (isGuest) {
    if (!input.firstName || !input.lastName || !input.phone) {
      return NextResponse.json(
        { error: 'First name, last name, and phone are required for guest booking.' },
        { status: 400 }
      );
    }
    clientName = `${input.firstName} ${input.lastName}`.trim();
    clientPhone = input.phone;
  }

  if (!clientPhone) {
    return NextResponse.json({ error: 'Phone number is required.' }, { status: 400 });
  }

  // NEVER trust client-sent price or duration — fetch authoritative values from DB
  const [{ data: barber }, { data: service }] = await Promise.all([
    admin
      .from('barbers')
      .select('id, profile_id, salon_id, display_name, salon_name, phone, is_published, is_validated, accepts_bookings')
      .eq('id', input.barberId)
      .maybeSingle(),
    admin
      .from('services')
      .select('id, barber_id, name, name_ar, name_fr, price, duration_minutes, currency, is_active')
      .eq('id', input.serviceId)
      .maybeSingle(),
  ]);

  if (!barber || !barber.is_published || !barber.is_validated || !barber.accepts_bookings) {
    return NextResponse.json({ error: 'This barber is not currently accepting bookings.' }, { status: 400 });
  }
  if (!service || !service.is_active || service.barber_id !== barber.id) {
    return NextResponse.json({ error: 'Selected service is unavailable.' }, { status: 400 });
  }

  // Re-verify slot availability server-side (never rely on frontend!)
  const [{ data: workingHours }, { data: breaks }, { data: special }, { data: busy }] =
    await Promise.all([
      admin.from('working_hours').select('*').eq('barber_id', barber.id),
      admin.from('breaks').select('*').eq('barber_id', barber.id),
      admin
        .from('special_availability')
        .select('*')
        .eq('barber_id', barber.id)
        .eq('date', input.date)
        .maybeSingle(),
      admin
        .from('appointments')
        .select('starts_at, ends_at, status')
        .eq('barber_id', barber.id)
        .eq('appointment_date', input.date)
        .in('status', ['pending', 'confirmed']),
    ]);

  const validSlots = computeAvailableSlots({
    date: input.date,
    durationMinutes: service.duration_minutes,
    workingHours: workingHours || [],
    breaks: breaks || [],
    specialAvailability: special || null,
    existingAppointments: busy || [],
  });

  const chosen = validSlots.find((s) => s.startTime === input.startTime);
  if (!chosen) {
    return NextResponse.json(
      { error: 'Selected time slot is no longer available. Please choose another time.' },
      { status: 409 }
    );
  }

  const referenceCode = generateReferenceCode();
  const trackingCode = generateTrackingCode();
  const trackingHash = hashTrackingCode(trackingCode);
  const serviceNameSnapshot = service.name_fr || service.name || service.name_ar || 'Service';

  const { data: appointment, error: insertError } = await admin
    .from('appointments')
    .insert({
      reference_code: referenceCode,
      tracking_code_hash: trackingHash,
      salon_id: barber.salon_id,
      barber_id: barber.id,
      service_id: service.id,
      client_id: clientId,
      client_profile_id: clientProfileId,
      is_guest: isGuest,
      guest_first_name: isGuest ? input.firstName : null,
      guest_last_name: isGuest ? input.lastName : null,
      guest_phone: isGuest ? clientPhone : null,
      guest_phone_normalized: isGuest ? normalizePhone(clientPhone) : null,
      client_name_snapshot: clientName,
      client_phone_snapshot: clientPhone,
      whatsapp_opt_in: input.whatsappOptIn,
      service_name_snapshot: serviceNameSnapshot,
      price_snapshot: service.price,
      duration_snapshot: service.duration_minutes,
      currency_snapshot: service.currency || 'TND',
      appointment_date: input.date,
      start_time: chosen.startTime,
      end_time: chosen.endTime,
      starts_at: chosen.startsAtIso,
      ends_at: chosen.endsAtIso,
      time_range: `[${chosen.startsAtIso},${chosen.endsAtIso})`,
      status: 'pending',
      notes: input.notes || null,
    })
    .select('id, reference_code, appointment_date, start_time, end_time, status, price_snapshot, duration_snapshot, service_name_snapshot')
    .single();

  if (insertError) {
    // 23P01 = PostgreSQL exclusion_violation (simultaneous double booking prevented by DB!)
    if (insertError.code === '23P01') {
      return NextResponse.json(
        { error: 'This time slot was just booked by another client. Please choose another slot.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  // Update client WhatsApp opt-in preference if registered
  if (!isGuest && clientId && input.whatsappOptIn) {
    await admin
      .from('clients')
      .update({
        whatsapp_opt_in: true,
        whatsapp_opt_in_at: new Date().toISOString(),
        whatsapp_number: clientPhone,
      })
      .eq('id', clientId);
  }

  // Notify barber (in-app) and client (in-app + optional WhatsApp)
  await Promise.all([
    dispatchNotification({
      recipientProfileId: barber.profile_id,
      barberId: barber.id,
      appointmentId: appointment.id,
      type: 'new_booking',
      titleAr: 'حجز جديد',
      titleFr: 'Nouvelle réservation',
      bodyAr: `حجز جديد من ${clientName} لخدمة ${serviceNameSnapshot} يوم ${input.date} على الساعة ${chosen.startTime}.`,
      bodyFr: `Nouvelle réservation de ${clientName} pour ${serviceNameSnapshot} le ${input.date} à ${chosen.startTime}.`,
    }),
    dispatchNotification({
      recipientProfileId: clientProfileId,
      recipientPhone: clientPhone,
      appointmentId: appointment.id,
      type: 'booking_created',
      titleAr: 'تم تسجيل حجزك',
      titleFr: 'Réservation enregistrée',
      bodyAr: `رقم الحجز: ${referenceCode} — ${barber.salon_name} يوم ${input.date} على الساعة ${chosen.startTime}.`,
      bodyFr: `Référence : ${referenceCode} — ${barber.salon_name} le ${input.date} à ${chosen.startTime}.`,
      whatsapp: {
        optIn: input.whatsappOptIn,
        templateName: process.env.WHATSAPP_TEMPLATE_BOOKING_CONFIRM || 'kenzo_booking_confirmed',
        languageCode: 'ar',
        bodyParameters: [clientName, barber.salon_name, input.date, chosen.startTime, referenceCode],
      },
    }),
  ]);

  return NextResponse.json(
    {
      appointment,
      trackingCode, // Shown ONCE to user; DB only keeps HMAC hash!
    },
    { status: 201 }
  );
}
