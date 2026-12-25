/**
 * WhatsApp Business Cloud API adapter (Meta Graph API).
 * Note: WhatsApp Business API requires opt-in, approved message templates outside
 * the 24h customer service window, and is subject to Meta pricing/quotas.
 * Always falls back gracefully to in-app notifications when disabled or failing.
 */

export interface WhatsAppSendParams {
  toPhone: string;
  templateName: string;
  languageCode?: 'fr' | 'ar';
  bodyParameters: string[];
  optIn: boolean;
}

export interface WhatsAppSendResult {
  status: 'sent' | 'skipped' | 'failed';
  providerMessageId?: string;
  errorMessage?: string;
}

function normalizeWhatsAppRecipient(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  // If 8-digit Tunisian number without country code, prefix 216
  if (digits.length === 8) return `216${digits}`;
  return digits;
}

/**
 * Builds a free, zero-setup wa.me deep link with a pre-filled confirmation message.
 * Works immediately on mobile and desktop without Meta Business API registration.
 */
export function buildWhatsAppShareUrl(phone: string, message: string): string {
  const to = normalizeWhatsAppRecipient(phone);
  return `https://wa.me/${to}?text=${encodeURIComponent(message)}`;
}

export async function sendWhatsAppTemplate(params: WhatsAppSendParams): Promise<WhatsAppSendResult> {
  if (!params.optIn) {
    return { status: 'skipped', errorMessage: 'Client did not opt in to WhatsApp messages.' };
  }

  const enabled = process.env.WHATSAPP_API_ENABLED === 'true';
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const version = process.env.WHATSAPP_GRAPH_VERSION || 'v20.0';

  if (!enabled || !phoneNumberId || !accessToken) {
    return {
      status: 'skipped',
      errorMessage: 'WhatsApp Business Cloud API not configured; falling back to in-app notifications.',
    };
  }

  const to = normalizeWhatsAppRecipient(params.toPhone);
  if (!to) {
    return { status: 'failed', errorMessage: 'Invalid recipient phone number.' };
  }

  try {
    const response = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: params.templateName,
          language: { code: params.languageCode === 'ar' ? 'ar' : 'fr' },
          components: [
            {
              type: 'body',
              parameters: params.bodyParameters.map((text) => ({ type: 'text', text })),
            },
          ],
        },
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      return {
        status: 'failed',
        errorMessage: data?.error?.message || `WhatsApp API error ${response.status}`,
      };
    }

    return {
      status: 'sent',
      providerMessageId: data?.messages?.[0]?.id,
    };
  } catch (err) {
    return {
      status: 'failed',
      errorMessage: err instanceof Error ? err.message : 'Unknown WhatsApp delivery error',
    };
  }
}
