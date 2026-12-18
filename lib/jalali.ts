export interface JalaliDate {
  jy: number;
  jm: number;
  jd: number;
}

export const JALALI_MONTH_NAMES = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
] as const;

export const PERSIAN_WEEKDAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const;

function div(a: number, b: number): number {
  return ~~(a / b);
}

function mod(a: number, b: number): number {
  return a - ~~(a / b) * b;
}

const JALALI_BREAKS = [
  -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192,
  2262, 2324, 2394, 2456, 3178,
];

function jalCal(jy: number) {
  const bl = JALALI_BREAKS.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = JALALI_BREAKS[0];
  let jm = 0;
  let jump = 0;

  if (jy < jp || jy >= JALALI_BREAKS[bl - 1]) {
    throw new Error(`سال شمسی نامعتبر: ${jy}`);
  }

  for (let i = 1; i < bl; i += 1) {
    jm = JALALI_BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }

  let n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) {
    leapJ += 1;
  }

  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;

  if (jump - n < 6) {
    n = n - jump + div(jump + 4, 33) * 33;
  }
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) {
    leap = 4;
  }

  return { leap, gy, march };
}

function g2d(gy: number, gm: number, gd: number): number {
  let d =
    div((gy + div(gm - 8, 6) + 100100) * 1461, 4) +
    div(153 * mod(gm + 9, 12) + 2, 5) +
    gd -
    34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn: number): { gy: number; gm: number; gd: number } {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

function j2d(jy: number, jm: number, jd: number): number {
  const r = jalCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

function d2j(jdn: number): JalaliDate {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy);
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;
  let jm = 0;
  let jd = 0;

  if (k >= 0) {
    if (k <= 185) {
      jm = 1 + div(k, 31);
      jd = mod(k, 31) + 1;
      return { jy, jm, jd };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  jm = 7 + div(k, 30);
  jd = mod(k, 30) + 1;
  return { jy, jm, jd };
}

export function isLeapJalaliYear(jy: number): boolean {
  return jalCal(jy).leap === 0;
}

export function jalaliMonthLength(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isLeapJalaliYear(jy) ? 30 : 29;
}

export function toJalali(gy: number, gm: number, gd: number): JalaliDate {
  return d2j(g2d(gy, gm, gd));
}

export function toGregorian(jy: number, jm: number, jd: number): { gy: number; gm: number; gd: number } {
  return d2g(j2d(jy, jm, jd));
}

export function isoDateToJalali(isoDate: string): JalaliDate {
  const clean = isoDate.slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) {
    const now = getTehranIsoDate();
    return isoDateToJalali(now);
  }
  return toJalali(y, m, d);
}

export function jalaliToIsoDate(jy: number, jm: number, jd: number): string {
  const { gy, gm, gd } = toGregorian(jy, jm, jd);
  return `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
}

export function addJalaliMonths(isoDate: string, monthsToAdd: number): string {
  const j = isoDateToJalali(isoDate);
  const totalMonths = j.jy * 12 + (j.jm - 1) + monthsToAdd;
  const newJy = Math.floor(totalMonths / 12);
  const newJm = (((totalMonths % 12) + 12) % 12) + 1;
  const maxDays = jalaliMonthLength(newJy, newJm);
  const newJd = Math.min(j.jd, maxDays);
  return jalaliToIsoDate(newJy, newJm, newJd);
}

export function addJalaliMonthsFixedDay(
  isoDate: string,
  monthsToAdd: number,
  anchorDay: number
): string {
  const j = isoDateToJalali(isoDate);
  const totalMonths = j.jy * 12 + (j.jm - 1) + monthsToAdd;
  const newJy = Math.floor(totalMonths / 12);
  const newJm = (((totalMonths % 12) + 12) % 12) + 1;
  const safeAnchor = Math.min(31, Math.max(1, Math.round(anchorDay)));
  const maxDays = jalaliMonthLength(newJy, newJm);
  const newJd = Math.min(safeAnchor, maxDays);
  return jalaliToIsoDate(newJy, newJm, newJd);
}

export function addUtcDays(isoDate: string, daysToAdd: number): string {
  const clean = isoDate.slice(0, 10);
  const base = new Date(`${clean}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) {
    return getTehranIsoDate();
  }
  base.setUTCDate(base.getUTCDate() + Math.round(daysToAdd));
  return base.toISOString().slice(0, 10);
}

export function getTehranIsoDate(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getTehranTimeString(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '--:--';
  return new Intl.DateTimeFormat('fa-IR', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function getTehranHourMinute24(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '00:00';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function toPersianDigits(input: string | number): string {
  const map = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(input).replace(/\d/g, (d) => map[Number(d)]);
}

export function formatJalaliDate(isoDate: string | null | undefined, withMonthName = false): string {
  if (!isoDate) return '—';
  const j = isoDateToJalali(isoDate);
  if (withMonthName) {
    return `${toPersianDigits(j.jd)} ${JALALI_MONTH_NAMES[j.jm - 1]} ${toPersianDigits(j.jy)}`;
  }
  return toPersianDigits(
    `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`
  );
}

export function formatJalaliDateTime(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return 'ثبت نشده';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return 'نامعتبر';
  const tehranIso = getTehranIsoDate(d);
  const datePart = formatJalaliDate(tehranIso);
  const timePart = getTehranTimeString(isoTimestamp);
  return `${datePart} · ${timePart}`;
}

export function diffDaysFromToday(isoDate: string): number {
  const todayIso = getTehranIsoDate();
  const a = new Date(`${todayIso}T00:00:00Z`).getTime();
  const b = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function formatNumberFa(value: number | null | undefined, maxDecimals = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('fa-IR', {
    maximumFractionDigits: maxDecimals,
  }).format(value);
}

export function formatToman(value: number | null | undefined, showUnit = true): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const rounded = Math.round(value);
  const absFormatted = new Intl.NumberFormat('fa-IR').format(Math.abs(rounded));
  const prefix = rounded < 0 ? '−' : '';
  return showUnit ? `${prefix}${absFormatted} تومان` : `${prefix}${absFormatted}`;
}

export function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const absFormatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: value < 10 ? 2 : 0,
    maximumFractionDigits: value < 10 ? 4 : 2,
  }).format(Math.abs(value));
  const prefix = value < 0 ? '-' : '';
  return `${prefix}$${absFormatted}`;
}

export function formatPercentFa(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  const absStr = new Intl.NumberFormat('fa-IR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));
  return `${sign}${absStr}٪`;
}

export function getJalaliWeekday(jy: number, jm: number, jd: number): number {
  // Returns 0 = Shanbeh (Saturday) ... 6 = Jomeh (Friday)
  const { gy, gm, gd } = toGregorian(jy, jm, jd);
  const jsDay = new Date(Date.UTC(gy, gm - 1, gd)).getUTCDay(); // 0=Sun ... 6=Sat
  return (jsDay + 1) % 7;
}
