import { NextResponse } from 'next/server';
import { dispatchNotification } from '@/lib/notifications';
import { createServiceRoleClient } from '@/lib/supabase/server';

/**
 * Scheduled reminder runner (protected by CRON_SECRET).
 * Triggers 24h and 2h client reminders for confirmed/pending appointments.
 * Uses reminder_24h_sent_at / reminder_2h_sent_at timestamps so reminders are never duplicated.
 */
export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization');
  const secret = process.env.CRON_SECRET;
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createServiceRoleClient();
  if (!admin) {
    return NextResponse.json({ error: 'Database service not configured.' }, { status: 503 });
  }

  const now = Date.now();
  const in25h = new Date(now + 25 * 3600_000).toISOString();
  const nowIso = new Date(now).toISOString();

  const { data: upcoming, error } = await admin
    .from('appointments')
    .select(
      `
      id, reference_code, client_profile_id, client_name_snapshot, client_phone_snapshot,
      whatsapp_opt_in, appointment_date, start_time, starts_at,
      reminder_24h_sent_at, reminder_2h_sent_at,
      barber:barbers(salon_name)
    `
    )
    .in('status', ['pending', 'confirmed'])
    .gte('starts_at', nowIso)
    .lte('starts_at', in25h);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let sent24h = 0;
  let sent2h = 0;

  for (const appt of upcoming || []) {
    const hoursLeft = (new Date(appt.starts_at).getTime() - now) / 3600_000;
    const barber = Array.isArray(appt.barber) ? appt.barber[0] : appt.barber;
    const salonName = barber?.salon_name || 'KENZO Life';

    if (hoursLeft <= 24 && hoursLeft > 2 && !appt.reminder_24h_sent_at) {
      await dispatchNotification({
        recipientProfileId: appt.client_profile_id,
        recipientPhone: appt.client_phone_snapshot,
        appointmentId: appt.id,
        type: 'reminder_24h',
        titleAr: 'تذكير بالموعد (خلال 24 ساعة)',
        titleFr: 'Rappel de rendez-vous (24h)',
        bodyAr: `تذكير بموعدك غداً في ${salonName} على الساعة ${appt.start_time.slice(0, 5)} (${appt.reference_code}).`,
        bodyFr: `Rappel : rendez-vous chez ${salonName} demain à ${appt.start_time.slice(0, 5)} (${appt.reference_code}).`,
        whatsapp: {
          optIn: appt.whatsapp_opt_in,
          templateName: process.env.WHATSAPP_TEMPLATE_REMINDER || 'kenzo_booking_reminder',
          languageCode: 'ar',
          bodyParameters: [appt.client_name_snapshot, salonName, appt.appointment_date, appt.start_time.slice(0, 5)],
        },
      });
      await admin
        .from('appointments')
        .update({ reminder_24h_sent_at: new Date().toISOString() })
        .eq('id', appt.id);
      sent24h++;
    } else if (hoursLeft <= 2 && hoursLeft > 0 && !appt.reminder_2h_sent_at) {
      await dispatchNotification({
        recipientProfileId: appt.client_profile_id,
        recipientPhone: appt.client_phone_snapshot,
        appointmentId: appt.id,
        type: 'reminder_2h',
        titleAr: 'تذكير: موعدك خلال ساعتين',
        titleFr: 'Rappel : rendez-vous dans 2h',
        bodyAr: `موعدك اليوم في ${salonName} على الساعة ${appt.start_time.slice(0, 5)} (${appt.reference_code}).`,
        bodyFr: `Votre rendez-vous chez ${salonName} est à ${appt.start_time.slice(0, 5)} (${appt.reference_code}).`,
        whatsapp: {
          optIn: appt.whatsapp_opt_in,
          templateName: process.env.WHATSAPP_TEMPLATE_REMINDER || 'kenzo_booking_reminder',
          languageCode: 'ar',
          bodyParameters: [appt.client_name_snapshot, salonName, appt.appointment_date, appt.start_time.slice(0, 5)],
        },
      });
      await admin
        .from('appointments')
        .update({ reminder_2h_sent_at: new Date().toISOString() })
        .eq('id', appt.id);
      sent2h++;
    }
  }

  return NextResponse.json({ ok: true, checked: (upcoming || []).length, sent24h, sent2h });
}
