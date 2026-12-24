import crypto from 'crypto';

function getSecret(): string {
  return process.env.TRACKING_CODE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'kenzo-life-dev-only-secret';
}

/**
 * Generates an unpredictable reference code (human-friendly) + high-entropy tracking code.
 * Only the HMAC-SHA256 hash of the tracking code is persisted in the database.
 */
export function generateReferenceCode(): string {
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `KL-${datePart}-${rand}`;
}

export function generateTrackingCode(): string {
  // 10 uppercase alphanumeric chars (~50 bits entropy) excluding ambiguous O/0/I/1
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(10);
  let code = '';
  for (let i = 0; i < 10; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

export function normalizeTrackingCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashTrackingCode(code: string): string {
  const normalized = normalizeTrackingCode(code);
  return crypto.createHmac('sha256', getSecret()).update(normalized).digest('hex');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}
