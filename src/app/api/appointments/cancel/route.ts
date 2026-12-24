import { NextResponse } from 'next/server';
import { z } from 'zod';
import { dispatchNotification } from '@/lib/notifications';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { hashTrackingCode, timingSafeEqualHex } from '@/lib/security/tracking';
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server';
import { normalizePhone } from '@/lib/utils';

const cancelSchema = z.object({
  appointmentId: z.string().uuid().optional(),
  trackingCode: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  reason: z.string().trim().max(300).optional(),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`cancel:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = cancelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid cancellation request' }, { status: 400 });
  }

  const admin = createServiceRoleClient();
  if (!admin) {
    return NextResponse.json({ error: 'Database service not configured.' }, { status: 503 });
  }

  const userClient = await createServerSupabaseClient();
  const { data: authData } = userClient ? await userClient.auth.getUser() : { data: { user: null } };
  const authUser = authData?.user ?? null;

  let appt: {
    id: string;
    reference_code: string;
    barber_id: string;
    client_profile_id: string | null;
    client_name_snapshot: string;
    client_phone_snapshot: string;
    guest_phone_normalized: string | null;
    tracking_code_hash: string;
    whatsapp_opt_in: boolean;
    appointment_date: string;
    start_time: string;
    end_time: string;
    starts_at: string;
    status: string;
    barber?: {
      id: string;
      profile_id: string;
      salon_name: string;
      cancellation_min_hours: number;
    } | Array<{
      id: string;
      profile_id: string;
      salon_name: string;
      cancellation_min_hours: number;
    }>;
  } | null = null;

  let actorRole: 'guest' | 'client' | 'barber' | 'admin' = 'guest';

  if (parsed.data.trackingCode && parsed.data.phone) {
    const codeHash = hashTrackingCode(parsed.data.trackingCode);
    const { data } = await admin
      .from('appointments')
      .select(
        `
        id, reference_code, barber_id, client_profile_id, client_name_snapshot, client_phone_snapshot,
        guest_phone_normalized, tracking_code_hash, whatsapp_opt_in, appointment_date, start_time,
        end_time, starts_at, status,
        barber:barbers(id, profile_id, salon_name, cancellation_min_hours)
      `
      )
      .eq('tracking_code_hash', codeHash)
      .maybeSingle();

    if (
      data &&
      timingSafeEqualHex(data.tracking_code_hash, codeHash) &&
      normalizePhone(data.guest_phone_normalized || data.client_phone_snapshot) ===
        normalizePhone(parsed.data.phone)
    ) {
      appt = data;
      actorRole = 'guest';
    }
  } else if (parsed.data.appointmentId && authUser) {
    const [{ data: apptData }, { data: profile }] = await Promise.all([
      admin
        .from('appointments')
        .select(
          `
          id, reference_code, barber_id, client_profile_id, client_name_snapshot, client_phone_snapshot,
          guest_phone_normalized, tracking_code_hash, whatsapp_opt_in, appointment_date, start_time,
          end_time, starts_at, status,
          barber:barbers(id, profile_id, salon_name, cancellation_min_hours)
        `
        )
        .eq('id', parsed.data.appointmentId)
        .maybeSingle(),
      admin.from('profiles').select('role').eq('id', authUser.id).maybeSingle(),
    ]);

    if (apptData) {
      const b = Array.isArray(apptData.barber) ? apptData.barber[0] : apptData.barber;
      if (profile?.role === 'admin') {
        appt = apptData;
        actorRole = 'admin';
      } else if (b?.profile_id === authUser.id) {
        appt = apptData;
        actorRole = 'barber';
      } else if (apptData.client_profile_id === authUser.id) {
        appt = apptData;
        actorRole = 'client';
      }
    }
  }

  if (!appt) {
    return NextResponse.json({ error: 'Appointment not found or unauthorized.' }, { status: 404 });
  }

  if (appt.status !== 'pending' && appt.status !== 'confirmed') {
    return NextResponse.json({ error: 'This appointment cannot be cancelled anymore.' }, { status: 400 });
  }

  const barber = Array.isArray(appt.barber) ? appt.barber[0] : appt.barber;
  const minHours = barber?.cancellation_min_hours ?? 3;

  // Enforce minimum cancellation deadline for clients & guests (barber/admin can override)
  if (actorRole === 'guest' || actorRole === 'client') {
    const msUntil = new Date(appt.starts_at).getTime() - Date.now();
    if (msUntil < minHours * 3600_000) {
      return NextResponse.json(
        { error: `Cancellation blocked within ${minHours}h of the appointment.` },
        { status: 403 }
      );
    }
  }

  const newStatus = actorRole === 'barber' ? 'cancelled_by_barber' : 'cancelled_by_client';

  const { error: updateError } = await admin
    .from('appointments')
    .update({
      status: newStatus,
      cancellation_reason: parsed.data.reason || null,
      cancelled_at: new Date().toISOString(),
      cancelled_by: authUser?.id ?? null,
    })
    .eq('id', appt.id);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  // Notify barber & client
  await Promise.all([
    dispatchNotification({
      recipientProfileId: barber?.profile_id ?? null,
      barberId: appt.barber_id,
      appointmentId: appt.id,
      type: 'booking_cancelled',
      titleAr: 'تم إلغاء موعد',
      titleFr: 'Rendez-vous annulé',
      bodyAr: `تم إلغاء الحجز ${appt.reference_code} ليوم ${appt.appointment_date} على الساعة ${appt.start_time.slice(0, 5)} وأصبح التوقيت متاحاً.`,
      bodyFr: `Réservation ${appt.reference_code} du ${appt.appointment_date} à ${appt.start_time.slice(0, 5)} annulée. Créneau libéré.`,
    }),
    dispatchNotification({
      recipientProfileId: appt.client_profile_id,
      recipientPhone: appt.client_phone_snapshot,
      appointmentId: appt.id,
      type: 'booking_cancelled',
      titleAr: 'تأكيد إلغاء الحجز',
      titleFr: 'Confirmation d’annulation',
      bodyAr: `تم إلغاء موعدك (${appt.reference_code}) يوم ${appt.appointment_date} على الساعة ${appt.start_time.slice(0, 5)}.`,
      bodyFr: `Votre rendez-vous (${appt.reference_code}) du ${appt.appointment_date} à ${appt.start_time.slice(0, 5)} est annulé.`,
      whatsapp: {
        optIn: appt.whatsapp_opt_in,
        templateName: process.env.WHATSAPP_TEMPLATE_BOOKING_CANCEL || 'kenzo_booking_cancelled',
        languageCode: 'ar',
        bodyParameters: [appt.client_name_snapshot, appt.appointment_date, appt.start_time.slice(0, 5), appt.reference_code],
      },
    }),
  ]);

  // Identify waiting list clients for that barber & date — DO NOT auto-reserve!
  const { data: waiters } = await admin
    .from('waiting_list')
    .select('id, client_name, client_phone, whatsapp_opt_in, desired_from, desired_to, client_id')
    .eq('barber_id', appt.barber_id)
    .eq('desired_date', appt.appointment_date)
    .eq('status', 'waiting');

  const slotStart = appt.start_time.slice(0, 5);
  const matchingWaiters = (waiters || []).filter((w) => {
    if (w.desired_from && slotStart < w.desired_from.slice(0, 5)) return false;
    if (w.desired_to && slotStart > w.desired_to.slice(0, 5)) return false;
    return true;
  });

  if (matchingWaiters.length > 0) {
    await Promise.all(
      matchingWaiters.map(async (w) => {
        await dispatchNotification({
          recipientPhone: w.client_phone,
          barberId: appt.barber_id,
          type: 'waitlist_slot_open',
          titleAr: 'موعد متاح الآن!',
          titleFr: 'Place disponible !',
          bodyAr: `تحرر موعد يوم ${appt.appointment_date} على الساعة ${slotStart}. الأولوية لمن يؤكد الحجز أولاً.`,
          bodyFr: `Un créneau s’est libéré le ${appt.appointment_date} à ${slotStart}. Premier confirmé, premier servi.`,
          whatsapp: {
            optIn: w.whatsapp_opt_in,
            templateName: process.env.WHATSAPP_TEMPLATE_WAITLIST || 'kenzo_waitlist_slot_open',
            languageCode: 'ar',
            bodyParameters: [w.client_name, appt.appointment_date, slotStart],
          },
        });
        await admin
          .from('waiting_list')
          .update({ status: 'notified', notified_at: new Date().toISOString() })
          .eq('id', w.id);
      })
    );
  }

  return NextResponse.json({
    ok: true,
    status: newStatus,
    waitlistNotified: matchingWaiters.length,
  });
}
