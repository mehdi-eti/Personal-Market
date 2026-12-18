import type {
  AccountTransactionSourceType,
  BankAccountType,
} from '@/types/finance';

export const BANK_ACCOUNT_TYPE_LABELS: Record<BankAccountType, string> = {
  checking: 'حساب جاری / کارت بانکی',
  savings: 'حساب پس‌انداز / سپرده',
  cash: 'پول نقد / صندوق',
  wallet: 'کیف پول الکترونیکی',
};

export const BANK_ACCOUNT_COLORS = [
  '#14b8a6',
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#06b6d4',
  '#ec4899',
  '#64748b',
] as const;

export const ACCOUNT_TX_SOURCE_LABELS: Record<AccountTransactionSourceType, string> = {
  opening: 'موجودی افتتاحیه',
  manual_adjust: 'اصلاح دستی موجودی',
  expense: 'ثبت هزینه',
  income: 'واریز درآمد',
  salary_monthly: 'واریز حقوق ماهانه',
  transfer_out: 'انتقال خروجی',
  transfer_in: 'انتقال ورودی',
  transfer_fee: 'کارمزد انتقال',
  installment: 'پرداخت قسط',
  check_cleared: 'وصول / پاس چک',
  personal_debt: 'طلب و بدهی شخصی',
  reversal: 'برگشت / لغو تراکنش',
};
