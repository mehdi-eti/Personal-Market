import type { VaultCategory } from '@/types/vault';

export function normalizeDigits(input: string): string {
  const persian = '۰۱۲۳۴۵۶۷۸۹';
  const arabic = '٠١٢٣٤٥٦٧٨٩';
  return input
    .replace(/[۰-۹]/g, (ch) => String(persian.indexOf(ch)))
    .replace(/[٠-٩]/g, (ch) => String(arabic.indexOf(ch)));
}

export function formatCardNumberDisplay(raw: string | null): string {
  if (!raw) return '';
  const digits = normalizeDigits(raw).replace(/\D/g, '');
  if (!digits) return raw;
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

export function maskCardPreview(raw: string | null): string {
  if (!raw) return '';
  const digits = normalizeDigits(raw).replace(/\D/g, '');
  if (digits.length < 8) return raw;
  return `${digits.slice(0, 4)} •••• •••• ${digits.slice(-4)}`;
}

export function formatCountdownMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getSafeExternalHref(rawUrl: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function generateStrongPassword(length = 16): string {
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_+=';
  const all = lower + upper + digits + symbols;

  const pick = (charset: string) => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return charset[buf[0] % charset.length];
  };

  const chars: string[] = [
    pick(lower),
    pick(upper),
    pick(digits),
    pick(symbols),
  ];

  while (chars.length < length) {
    chars.push(pick(all));
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

export function evaluatePasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
} {
  if (!password) return { score: 0, label: 'وارد نشده' };
  let points = 0;
  if (password.length >= 8) points += 1;
  if (password.length >= 12) points += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1;
  if (/\d/.test(password)) points += 1;
  if (/[^a-zA-Z0-9]/.test(password)) points += 1;

  if (points <= 1) return { score: 1, label: 'ضعیف' };
  if (points === 2) return { score: 2, label: 'متوسط' };
  if (points === 3 || points === 4) return { score: 3, label: 'خوب' };
  return { score: 4, label: 'بسیار قوی' };
}

export function getVaultCategoryLabel(category: VaultCategory): string {
  switch (category) {
    case 'bank_card':
      return 'کارت بانکی';
    case 'bank_account':
      return 'حساب و اینترنت‌بانک';
    case 'social_account':
      return 'حساب اینترنتی / شبکه اجتماعی';
    case 'website':
      return 'سایت و پنل وب';
    case 'app':
      return 'اپلیکیشن و نرم‌افزار';
    case 'recovery_codes':
      return 'کدهای ریکاوری و بکاپ';
    case 'crypto_wallet':
      return 'کیف پول و صرافی';
    case 'server':
      return 'سرور و شبکه';
    case 'other':
    default:
      return 'سایر مدارک و رمزها';
  }
}
