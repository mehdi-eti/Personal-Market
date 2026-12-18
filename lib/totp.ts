import crypto from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function normalizeOtpCode(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';

  return String(raw)
    .replace(/[۰-۹]/g, (ch) => String(persianDigits.indexOf(ch)))
    .replace(/[٠-٩]/g, (ch) => String(arabicDigits.indexOf(ch)))
    .replace(/[\s-]+/g, '')
    .trim();
}

export function encodeBase32(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buffer.length; i += 1) {
    value = (value << 8) | buffer[i];
    bits += 8;

    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

export function decodeBase32(base32: string): Buffer {
  const cleaned = base32.toUpperCase().replace(/=+$/g, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < cleaned.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) {
      throw new Error('Invalid Base32 character');
    }
    value = (value << 5) | idx;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

export function generateTotpSecret(numBytes = 20): string {
  return encodeBase32(crypto.randomBytes(numBytes));
}

export function generateHotp(secretBase32: string, counter: number): string {
  const key = decodeBase32(secretBase32);
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 1_000_000;
  return String(otp).padStart(6, '0');
}

export function verifyTotpCode(
  secretBase32: string,
  rawCode: unknown,
  options?: {
    window?: number;
    minValidStep?: number;
    nowMs?: number;
  }
): { valid: boolean; matchedStep: number | null } {
  const normalized = normalizeOtpCode(rawCode);
  if (!/^\d{6}$/.test(normalized)) {
    return { valid: false, matchedStep: null };
  }

  const nowMs = options?.nowMs ?? Date.now();
  const currentStep = Math.floor(nowMs / 30_000);
  const window = options?.window ?? 1;
  const minValidStep = options?.minValidStep ?? -1;
  const inputBuf = Buffer.from(normalized, 'utf8');

  try {
    for (let offset = -window; offset <= window; offset += 1) {
      const candidateStep = currentStep + offset;
      if (candidateStep < 0 || candidateStep <= minValidStep) {
        continue;
      }
      const expected = generateHotp(secretBase32, candidateStep);
      const expectedBuf = Buffer.from(expected, 'utf8');
      if (
        expectedBuf.length === inputBuf.length &&
        crypto.timingSafeEqual(expectedBuf, inputBuf)
      ) {
        return { valid: true, matchedStep: candidateStep };
      }
    }
  } catch {
    return { valid: false, matchedStep: null };
  }

  return { valid: false, matchedStep: null };
}

export function buildOtpAuthUri(params: {
  secret: string;
  accountLabel?: string;
  issuer?: string;
}): string {
  const issuer = (params.issuer ?? 'Hesabyar').trim() || 'Hesabyar';
  const account = (params.accountLabel ?? 'Personal Account').trim() || 'Personal Account';
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const query = new URLSearchParams({
    secret: params.secret,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}
