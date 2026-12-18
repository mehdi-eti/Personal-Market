import type { VaultCategory } from '@/types/vault';

export type VaultStandardFieldKey =
  | 'card_number'
  | 'cvv2'
  | 'expiry_date'
  | 'account_number'
  | 'iban'
  | 'username'
  | 'secret_password'
  | 'pin_code'
  | 'backup_contact'
  | 'url'
  | 'recovery_codes'
  | 'notes';

export interface VaultModelSpec {
  fields: VaultStandardFieldKey[];
  titlePlaceholder: string;
  serviceLabel: string;
  servicePlaceholder: string;
  fieldLabels?: Partial<Record<VaultStandardFieldKey, string>>;
  fieldPlaceholders?: Partial<Record<VaultStandardFieldKey, string>>;
}

export const DEFAULT_FIELD_LABELS: Record<VaultStandardFieldKey, string> = {
  card_number: 'شماره کارت ۱۶ رقمی',
  cvv2: 'CVV2',
  expiry_date: 'تاریخ انقضا',
  account_number: 'شماره حساب',
  iban: 'شماره شبا (IBAN)',
  username: 'نام کاربری / ایمیل',
  secret_password: 'رمز عبور اصلی',
  pin_code: 'پین‌کد / رمز فرعی',
  backup_contact: 'ایمیل یا شماره بازیابی',
  url: 'آدرس ورود (URL)',
  recovery_codes: 'کدهای ریکاوری و بکاپ',
  notes: 'توضیحات و یادداشت',
};

export const DEFAULT_FIELD_PLACEHOLDERS: Record<VaultStandardFieldKey, string> = {
  card_number: '6037 9974 ...',
  cvv2: '123',
  expiry_date: '1408/06',
  account_number: 'شماره حساب',
  iban: 'IR...',
  username: 'username یا email',
  secret_password: 'رمز عبور',
  pin_code: '1234',
  backup_contact: 'backup@email.com',
  url: 'https://example.com',
  recovery_codes: 'هر کد ریکاوری را در یک خط وارد کنید',
  notes: 'توضیحات تکمیلی...',
};

export const VAULT_MODEL_SPECS: Record<VaultCategory, VaultModelSpec> = {
  bank_card: {
    fields: [
      'card_number',
      'cvv2',
      'expiry_date',
      'pin_code',
      'account_number',
      'iban',
      'notes',
    ],
    titlePlaceholder: 'کارت حقوق بانک ملت',
    serviceLabel: 'نام بانک',
    servicePlaceholder: 'بانک ملت',
    fieldLabels: {
      pin_code: 'رمز اول / رمز دوم ثابت',
    },
    fieldPlaceholders: {
      pin_code: 'رمز ۴ رقمی یا رمز دوم',
      notes: 'شماره شعبه یا توضیحات کارت...',
    },
  },
  bank_account: {
    fields: [
      'account_number',
      'iban',
      'username',
      'secret_password',
      'pin_code',
      'url',
      'notes',
    ],
    titlePlaceholder: 'حساب جاری بانک ملی',
    serviceLabel: 'نام بانک',
    servicePlaceholder: 'بانک ملی',
    fieldLabels: {
      username: 'نام کاربری / شماره مشتری',
      secret_password: 'رمز ورود اینترنت‌بانک',
      pin_code: 'پین‌کد / رمز دوم ثابت',
      url: 'آدرس اینترنت‌بانک',
    },
    fieldPlaceholders: {
      username: 'شناسه ورود اینترنت‌بانک',
      secret_password: 'رمز اینترنت‌بانک',
      url: 'https://ebank...',
    },
  },
  social_account: {
    fields: [
      'username',
      'secret_password',
      'backup_contact',
      'url',
      'recovery_codes',
      'notes',
    ],
    titlePlaceholder: 'حساب فیس‌بوک شخصی',
    serviceLabel: 'نام شبکه / سرویس',
    servicePlaceholder: 'Facebook / Instagram / Google',
    fieldLabels: {
      username: 'ایمیل / نام کاربری / موبایل',
      secret_password: 'رمز عبور حساب',
      recovery_codes: 'کدهای ریکاوری 2FA (اختیاری)',
    },
    fieldPlaceholders: {
      username: 'user@gmail.com یا @username',
      url: 'https://www.facebook.com',
    },
  },
  website: {
    fields: ['url', 'username', 'secret_password', 'backup_contact', 'notes'],
    titlePlaceholder: 'پنل کاربری مالیات',
    serviceLabel: 'نام سایت یا سرویس',
    servicePlaceholder: 'نام سرویس وب',
    fieldLabels: {
      url: 'آدرس وب‌سایت',
    },
  },
  app: {
    fields: ['username', 'secret_password', 'pin_code', 'notes'],
    titlePlaceholder: 'همراه بانک / اپلیکیشن',
    serviceLabel: 'نام اپلیکیشن',
    servicePlaceholder: 'نام برنامه',
    fieldLabels: {
      username: 'نام کاربری / موبایل / ایمیل',
      pin_code: 'پین قفل برنامه (اختیاری)',
    },
    fieldPlaceholders: {
      username: '0912... یا email',
    },
  },
  recovery_codes: {
    fields: ['username', 'backup_contact', 'recovery_codes', 'notes'],
    titlePlaceholder: 'کدهای ریکاوری جیمیل',
    serviceLabel: 'سرویس یا حساب مرتبط',
    servicePlaceholder: 'Google / GitHub / Apple',
    fieldLabels: {
      username: 'حساب مرتبط (ایمیل / شناسه)',
      recovery_codes: 'کدهای ریکاوری و بکاپ (هر کد در یک خط)',
    },
  },
  crypto_wallet: {
    fields: ['username', 'secret_password', 'pin_code', 'recovery_codes', 'notes'],
    titlePlaceholder: 'کیف پول تراست‌ولت',
    serviceLabel: 'نام کیف پول / صرافی',
    servicePlaceholder: 'Trust Wallet / Nobitex',
    fieldLabels: {
      username: 'آدرس کیف پول / ایمیل صرافی',
      secret_password: 'رمز عبور / Passphrase',
      recovery_codes: 'کلمات بازیابی (Seed Phrase)',
    },
    fieldPlaceholders: {
      username: '0x... یا ایمیل',
      recovery_codes: '۱۲ یا ۲۴ کلمه بازیابی را وارد کنید',
    },
  },
  server: {
    fields: ['url', 'username', 'secret_password', 'recovery_codes', 'notes'],
    titlePlaceholder: 'سرور ابری تولید',
    serviceLabel: 'نام سرور / ارائه‌دهنده',
    servicePlaceholder: 'Hetzner / Arvan',
    fieldLabels: {
      url: 'آدرس IP / هاست / پورت',
      username: 'نام کاربری (SSH / پنل)',
      secret_password: 'رمز عبور / Passphrase',
      recovery_codes: 'کلید ریکاوری / SSH پشتیبان',
    },
    fieldPlaceholders: {
      url: '192.168.1.1 یا https://...',
      username: 'root',
    },
  },
  other: {
    fields: ['username', 'secret_password', 'notes'],
    titlePlaceholder: 'عنوان مدرک یا رمز',
    serviceLabel: 'نام سرویس یا مرجع',
    servicePlaceholder: 'نام مرجع',
    fieldLabels: {
      username: 'شناسه / نام کاربری',
      secret_password: 'رمز یا کلید اصلی',
    },
  },
};
