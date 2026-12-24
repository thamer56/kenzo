import { createServiceRoleClient } from '@/lib/supabase/server';
import { sendWhatsAppTemplate } from '@/lib/whatsapp';

interface DispatchNotificationParams {
  recipientProfileId?: string | null;
  recipientPhone?: string | null;
  barberId?: string | null;
  appointmentId?: string | null;
  type: string;
  titleAr: string;
  titleFr: string;
  bodyAr: string;
  bodyFr: string;
  whatsapp?: {
    optIn: boolean;
    templateName: string;
    languageCode?: 'ar' | 'fr';
    bodyParameters: string[];
  };
}

/**
 * Dispatches an in-app notification + optional WhatsApp Business Cloud API template.
 * Guarantees graceful fallback to in-app notification and full audit logging in notification_logs.
 */
export async function dispatchNotification(params: DispatchNotificationParams) {
  const admin = createServiceRoleClient();
  if (!admin) return { ok: false as const };

  const { data: notif } = await admin
    .from('notifications')
    .insert({
      recipient_profile_id: params.recipientProfileId ?? null,
      recipient_phone: params.recipientPhone ?? null,
      barber_id: params.barberId ?? null,
      appointment_id: params.appointmentId ?? null,
      type: params.type,
      title_ar: params.titleAr,
      title_fr: params.titleFr,
      body_ar: params.bodyAr,
      body_fr: params.bodyFr,
    })
    .select('id')
    .single();

  const notificationId = notif?.id ?? null;

  await admin.from('notification_logs').insert({
    notification_id: notificationId,
    appointment_id: params.appointmentId ?? null,
    channel: 'in_app',
    recipient: params.recipientProfileId || params.recipientPhone || 'barber',
    status: 'delivered',
  });

  if (params.whatsapp && params.recipientPhone) {
    const waResult = await sendWhatsAppTemplate({
      toPhone: params.recipientPhone,
      templateName: params.whatsapp.templateName,
      languageCode: params.whatsapp.languageCode ?? 'ar',
      bodyParameters: params.whatsapp.bodyParameters,
      optIn: params.whatsapp.optIn,
    });

    await admin.from('notification_logs').insert({
      notification_id: notificationId,
      appointment_id: params.appointmentId ?? null,
      channel: 'whatsapp',
      template_name: params.whatsapp.templateName,
      recipient: params.recipientPhone,
      status: waResult.status,
      provider_message_id: waResult.providerMessageId ?? null,
      error_message: waResult.errorMessage ?? null,
    });
  }

  return { ok: true as const, notificationId };
}
