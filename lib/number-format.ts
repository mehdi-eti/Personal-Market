const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'] as const;

export function normalizeNumericInput(
  input: string,
  allowDecimal = true
): string {
  // Convert Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII (0-9)
  let normalized = input
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));

  // Normalize Persian decimal separator '٫' or '/' if decimal allowed, strip thousands separators
  normalized = normalized.replace(/[٬,\s_]/g, '');
  if (allowDecimal) {
    normalized = normalized.replace(/٫/g, '.');
  }

  let result = '';
  let seenDot = false;
  for (const ch of normalized) {
    if (ch >= '0' && ch <= '9') {
      result += ch;
    } else if (allowDecimal && ch === '.' && !seenDot) {
      if (result === '') {
        result = '0.';
      } else {
        result += '.';
      }
      seenDot = true;
    }
  }

  return result;
}

export function formatGroupedNumericString(
  rawValue: string,
  allowDecimal = true
): string {
  const clean = normalizeNumericInput(rawValue, allowDecimal);
  if (!clean) return '';

  const dotIdx = clean.indexOf('.');
  if (dotIdx === -1) {
    return clean.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  const intPart = clean.slice(0, dotIdx);
  const decPart = clean.slice(dotIdx + 1);
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${groupedInt}.${decPart}`;
}

function toPersianDigitsLocal(value: number | string): string {
  return String(value).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

const TOMAN_SCALES = ['', 'هزار', 'میلیون', 'میلیارد', 'تریلیون'] as const;

export function formatTomanInWords(rawValue: string | number): string {
  const num =
    typeof rawValue === 'number'
      ? rawValue
      : Number(normalizeNumericInput(String(rawValue), true));

  if (!Number.isFinite(num) || num <= 0) return '';

  const integerPart = Math.floor(num);
  if (integerPart === 0) return '';

  const groups: number[] = [];
  let remaining = integerPart;
  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const groupVal = groups[i];
    if (groupVal === 0) continue;
    const scale = TOMAN_SCALES[i] ?? '';
    const digitsFa = toPersianDigitsLocal(groupVal);
    parts.push(scale ? `${digitsFa} ${scale}` : digitsFa);
  }

  if (parts.length === 0) return '';
  return `${parts.join(' و ')} تومان`;
}
