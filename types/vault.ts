export type VaultCategory =
  | 'bank_card'
  | 'bank_account'
  | 'social_account'
  | 'website'
  | 'app'
  | 'recovery_codes'
  | 'crypto_wallet'
  | 'server'
  | 'other';

export interface VaultCustomField {
  id: string;
  label: string;
  value: string;
  is_secret: boolean;
}

export interface VaultEntry {
  id: number;
  title: string;
  category: VaultCategory;
  service_name: string | null;
  url: string | null;
  username: string | null;
  secret_password: string | null;
  pin_code: string | null;
  card_number: string | null;
  iban: string | null;
  account_number: string | null;
  cvv2: string | null;
  expiry_date: string | null;
  recovery_codes: string | null;
  backup_contact: string | null;
  custom_fields: VaultCustomField[];
  notes: string | null;
  is_favorite: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface VaultEntryInput {
  title: string;
  category: VaultCategory;
  service_name?: string | null;
  url?: string | null;
  username?: string | null;
  secret_password?: string | null;
  pin_code?: string | null;
  card_number?: string | null;
  iban?: string | null;
  account_number?: string | null;
  cvv2?: string | null;
  expiry_date?: string | null;
  recovery_codes?: string | null;
  backup_contact?: string | null;
  custom_fields?: VaultCustomField[];
  notes?: string | null;
  is_favorite?: boolean;
}

export interface VaultStatusResponse {
  unlocked: boolean;
  expires_at: number | null;
  remaining_seconds: number;
  totp_enabled: boolean;
}

export const VAULT_CATEGORIES: ReadonlyArray<{
  value: VaultCategory;
  label: string;
  hint: string;
}> = [
  {
    value: 'bank_card',
    label: 'کارت بانکی',
    hint: 'شماره کارت، CVV2، انقضا، رمز کارت، شماره حساب و شبا',
  },
  {
    value: 'bank_account',
    label: 'حساب و اینترنت‌بانک',
    hint: 'شماره حساب، شبا، نام کاربری، رمز اینترنت‌بانک و پین',
  },
  {
    value: 'social_account',
    label: 'حساب اینترنتی و شبکه اجتماعی',
    hint: 'فیس‌بوک، اینستاگرام، جیمیل و اکانت‌های کاربری همراه با ریکاوری',
  },
  {
    value: 'website',
    label: 'سایت و پنل وب',
    hint: 'آدرس سایت، نام کاربری، رمز عبور و ایمیل بازیابی',
  },
  {
    value: 'app',
    label: 'اپلیکیشن و نرم‌افزار',
    hint: 'نام برنامه، شناسه ورود، رمز عبور و پین قفل برنامه',
  },
  {
    value: 'recovery_codes',
    label: 'کدهای ریکاوری و بکاپ',
    hint: 'کدهای یک‌بارمصرف بازیابی 2FA و کلیدهای پشتیبان',
  },
  {
    value: 'crypto_wallet',
    label: 'کیف پول رمزارز و صرافی',
    hint: 'عبارات بازیابی (Seed)، رمز عبور و آدرس کیف پول',
  },
  {
    value: 'server',
    label: 'سرور و شبکه',
    hint: 'آدرس سرور/IP، نام کاربری، رمز عبور و کلید پشتیبان',
  },
  {
    value: 'other',
    label: 'سایر مدارک و رمزها',
    hint: 'قالب ساده و قابل گسترش با فیلدهای سفارشی دلخواه',
  },
];
