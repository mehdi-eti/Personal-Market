import { getDb } from '@/lib/db';
import {
  diffDaysFromToday,
  getTehranIsoDate,
  isoDateToJalali,
  JALALI_MONTH_NAMES,
  jalaliMonthLength,
  jalaliToIsoDate,
  toPersianDigits,
} from '@/lib/jalali';
import {
  getAccountTitlesMap,
  getMonthlySalaryCreditStatus,
} from '@/server/accounts-service';
import { getInstallmentSchedulesMap } from '@/server/installment-schedules';
import type {
  InstallmentStatus,
  MonthlySalaryConfig,
  MonthlySalaryLedgerEntry,
  MonthlySalaryOverview,
  MonthlySalaryRecord,
  RecurringIncomeEntry,
  SalaryInstallmentBreakdown,
} from '@/types/finance';

export const SALARY_SETTING_KEY = 'monthly_salary_config';
export const SALARY_RECORDS_KEY = 'monthly_salary_records';

export function getDefaultEffectiveFromIso(): string {
  const todayIso = getTehranIsoDate();
  const todayJ = isoDateToJalali(todayIso);
  return jalaliToIsoDate(todayJ.jy, todayJ.jm, 1);
}

export function formatJalaliMonthKey(jy: number, jm: number): string {
  return `${jy}-${String(jm).padStart(2, '0')}`;
}

export function parseJalaliMonthKey(
  monthKey: string
): { jy: number; jm: number } | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthKey.trim());
  if (!match) return null;
  const jy = Number(match[1]);
  const jm = Number(match[2]);
  if (jy < 1350 || jy > 1500 || jm < 1 || jm > 12) return null;
  return { jy, jm };
}

export function formatJalaliMonthLabel(jy: number, jm: number): string {
  const monthName = JALALI_MONTH_NAMES[jm - 1] ?? '';
  return `${monthName} ${toPersianDigits(jy)}`;
}

function buildDefaultSalaryConfig(): MonthlySalaryConfig {
  return {
    title: 'حقوق ثابت ماهانه',
    amount_irt: 0,
    pay_day: 1,
    effective_from: getDefaultEffectiveFromIso(),
    is_active: true,
    default_account_id: null,
    notes: null,
    updated_at: null,
  };
}

export function getStoredSalaryConfig(): {
  config: MonthlySalaryConfig;
  isConfigured: boolean;
} {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(SALARY_SETTING_KEY) as { value: string } | undefined;

  if (!row) {
    return { config: buildDefaultSalaryConfig(), isConfigured: false };
  }

  try {
    const parsed = JSON.parse(row.value) as Partial<MonthlySalaryConfig>;
    const defaults = buildDefaultSalaryConfig();
    const amount = Number(parsed.amount_irt);
    const payDay = Number(parsed.pay_day);
    const effectiveFrom =
      typeof parsed.effective_from === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(parsed.effective_from)
        ? parsed.effective_from
        : defaults.effective_from;

    const defaultAccountId =
      typeof parsed.default_account_id === 'number' &&
      Number.isInteger(parsed.default_account_id) &&
      parsed.default_account_id > 0
        ? parsed.default_account_id
        : null;

    const config: MonthlySalaryConfig = {
      title:
        typeof parsed.title === 'string' && parsed.title.trim().length > 0
          ? parsed.title.trim()
          : defaults.title,
      amount_irt: Number.isFinite(amount) && amount >= 0 ? Math.round(amount) : 0,
      pay_day:
        Number.isInteger(payDay) && payDay >= 1 && payDay <= 31 ? payDay : 1,
      effective_from: effectiveFrom,
      is_active:
        typeof parsed.is_active === 'boolean' ? parsed.is_active : true,
      default_account_id: defaultAccountId,
      notes:
        typeof parsed.notes === 'string' && parsed.notes.trim().length > 0
          ? parsed.notes.trim()
          : null,
      updated_at:
        typeof parsed.updated_at === 'string' ? parsed.updated_at : null,
    };

    return {
      config,
      isConfigured: config.amount_irt > 0 || row.value.length > 0,
    };
  } catch {
    return { config: buildDefaultSalaryConfig(), isConfigured: false };
  }
}

export function getStoredMonthlySalaryRecords(): MonthlySalaryRecord[] {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(SALARY_RECORDS_KEY) as { value: string } | undefined;

  if (!row) return [];

  try {
    const parsed = JSON.parse(row.value) as unknown;
    if (!Array.isArray(parsed)) return [];

    const validMap = new Map<string, MonthlySalaryRecord>();
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const raw = item as Partial<MonthlySalaryRecord>;
      if (typeof raw.month_key !== 'string') continue;
      const parsedMonth = parseJalaliMonthKey(raw.month_key);
      if (!parsedMonth) continue;

      const base = Number(raw.base_salary_irt);
      const overtime = Number(raw.overtime_bonus_irt);
      const deduction = Number(raw.deduction_irt);
      if (
        !Number.isFinite(base) ||
        base < 0 ||
        !Number.isFinite(overtime) ||
        overtime < 0 ||
        !Number.isFinite(deduction) ||
        deduction < 0
      ) {
        continue;
      }

      const canonicalKey = formatJalaliMonthKey(parsedMonth.jy, parsedMonth.jm);
      validMap.set(canonicalKey, {
        month_key: canonicalKey,
        base_salary_irt: Math.round(base),
        overtime_bonus_irt: Math.round(overtime),
        deduction_irt: Math.round(deduction),
        notes:
          typeof raw.notes === 'string' && raw.notes.trim().length > 0
            ? raw.notes.trim().slice(0, 400)
            : null,
        updated_at:
          typeof raw.updated_at === 'string'
            ? raw.updated_at
            : new Date().toISOString(),
      });
    }

    return Array.from(validMap.values()).sort((a, b) =>
      b.month_key.localeCompare(a.month_key)
    );
  } catch {
    return [];
  }
}

function writeMonthlySalaryRecords(records: MonthlySalaryRecord[]): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO app_settings (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(SALARY_RECORDS_KEY, JSON.stringify(records));
}

export function saveMonthlySalaryRecord(input: {
  month_key: string;
  base_salary_irt: number;
  overtime_bonus_irt: number;
  deduction_irt: number;
  notes: string | null;
}): MonthlySalaryRecord {
  const parsed = parseJalaliMonthKey(input.month_key);
  if (!parsed) {
    throw new Error('فرمت ماه شمسی نامعتبر است.');
  }

  const canonicalKey = formatJalaliMonthKey(parsed.jy, parsed.jm);
  const existing = getStoredMonthlySalaryRecords().filter(
    (r) => r.month_key !== canonicalKey
  );

  const nextRecord: MonthlySalaryRecord = {
    month_key: canonicalKey,
    base_salary_irt: Math.max(0, Math.round(input.base_salary_irt)),
    overtime_bonus_irt: Math.max(0, Math.round(input.overtime_bonus_irt)),
    deduction_irt: Math.max(0, Math.round(input.deduction_irt)),
    notes:
      input.notes && input.notes.trim().length > 0
        ? input.notes.trim().slice(0, 400)
        : null,
    updated_at: new Date().toISOString(),
  };

  writeMonthlySalaryRecords([nextRecord, ...existing]);
  return nextRecord;
}

export function deleteMonthlySalaryRecord(monthKey: string): boolean {
  const parsed = parseJalaliMonthKey(monthKey);
  if (!parsed) return false;
  const canonicalKey = formatJalaliMonthKey(parsed.jy, parsed.jm);
  const existing = getStoredMonthlySalaryRecords();
  const next = existing.filter((r) => r.month_key !== canonicalKey);
  if (next.length === existing.length) return false;
  writeMonthlySalaryRecords(next);
  return true;
}

export function saveMonthlySalaryConfig(input: {
  title: string;
  amount_irt: number;
  pay_day: number;
  effective_from: string;
  is_active: boolean;
  default_account_id?: number | null;
  notes: string | null;
}): MonthlySalaryConfig {
  const db = getDb();
  const defaultAccountId =
    typeof input.default_account_id === 'number' &&
    Number.isInteger(input.default_account_id) &&
    input.default_account_id > 0
      ? input.default_account_id
      : null;
  const nextConfig: MonthlySalaryConfig = {
    title: input.title.trim() || 'حقوق ثابت ماهانه',
    amount_irt: Math.round(input.amount_irt),
    pay_day: Math.min(31, Math.max(1, Math.round(input.pay_day))),
    effective_from: input.effective_from,
    is_active: input.is_active,
    default_account_id: defaultAccountId,
    notes: input.notes && input.notes.trim().length > 0 ? input.notes.trim() : null,
    updated_at: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO app_settings (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(SALARY_SETTING_KEY, JSON.stringify(nextConfig));

  return nextConfig;
}

export function clearMonthlySalaryConfig(): void {
  const db = getDb();
  db.prepare('DELETE FROM app_settings WHERE key = ?').run(SALARY_SETTING_KEY);
}

export function countElapsedJalaliPayPeriods(
  effectiveFromIso: string,
  payDay: number,
  todayIso: string
): number {
  if (!effectiveFromIso || todayIso < effectiveFromIso) {
    return 0;
  }

  const startJ = isoDateToJalali(effectiveFromIso);
  const endJ = isoDateToJalali(todayIso);

  let jy = startJ.jy;
  let jm = startJ.jm;
  let count = 0;
  let iterations = 0;

  while (
    (jy < endJ.jy || (jy === endJ.jy && jm <= endJ.jm)) &&
    iterations < 1200
  ) {
    const day = Math.min(payDay, jalaliMonthLength(jy, jm));
    const payIso = jalaliToIsoDate(jy, jm, day);
    if (payIso >= effectiveFromIso && payIso <= todayIso) {
      count += 1;
    }

    if (jm === 12) {
      jm = 1;
      jy += 1;
    } else {
      jm += 1;
    }
    iterations += 1;
  }

  return count;
}

export function getNextPayDateIso(
  payDay: number,
  effectiveFromIso: string,
  todayIso: string
): string | null {
  const baseIso = todayIso >= effectiveFromIso ? todayIso : effectiveFromIso;
  const baseJ = isoDateToJalali(baseIso);
  let jy = baseJ.jy;
  let jm = baseJ.jm;

  for (let i = 0; i < 24; i += 1) {
    const day = Math.min(payDay, jalaliMonthLength(jy, jm));
    const payIso = jalaliToIsoDate(jy, jm, day);
    if (payIso >= todayIso && payIso >= effectiveFromIso) {
      return payIso;
    }
    if (jm === 12) {
      jm = 1;
      jy += 1;
    } else {
      jm += 1;
    }
  }

  return null;
}

interface RawInstallmentRow {
  id: number;
  title: string;
  amount_per_installment: number;
  total_count: number;
  paid_count: number;
  next_due_date: string;
  interval_days: number;
  status: InstallmentStatus;
}

export function getMonthlySalaryOverview(): MonthlySalaryOverview {
  const db = getDb();
  const { config, isConfigured } = getStoredSalaryConfig();
  const storedRecords = getStoredMonthlySalaryRecords();
  const recordsByMonth = new Map(storedRecords.map((r) => [r.month_key, r]));
  const todayIso = getTehranIsoDate();
  const todayJ = isoDateToJalali(todayIso);
  const currentMonthKey = formatJalaliMonthKey(todayJ.jy, todayJ.jm);

  const installmentRows = db
    .prepare(
      `SELECT id, title, amount_per_installment, total_count, paid_count, next_due_date, interval_days, status
       FROM installments
       WHERE status = 'active'
       ORDER BY next_due_date ASC, id DESC`
    )
    .all() as RawInstallmentRow[];

  const activeSalaryIrt = config.is_active ? config.amount_irt : 0;

  const schedules = getInstallmentSchedulesMap();
  const activeInstallments = installmentRows
    .map((row) => {
      const remainingCount = Math.max(0, row.total_count - row.paid_count);
      const sched = schedules[String(row.id)];
      const scheduleMode = sched?.schedule_mode ?? 'fixed_days';
      const intervalDays = Math.max(1, row.interval_days || 30);
      const monthlyEquivalentIrt =
        scheduleMode === 'jalali_monthly'
          ? Math.round(row.amount_per_installment)
          : Math.round(row.amount_per_installment * (30 / intervalDays));
      return {
        row,
        scheduleMode,
        remainingCount,
        monthlyEquivalentIrt,
      };
    })
    .filter((item) => item.remainingCount > 0);

  const monthlyInstallmentsIrt = activeInstallments.reduce(
    (sum, item) => sum + item.monthlyEquivalentIrt,
    0
  );

  const breakdown: SalaryInstallmentBreakdown[] = activeInstallments.map(
    ({ row, scheduleMode, remainingCount, monthlyEquivalentIrt }) => ({
      id: row.id,
      title: row.title,
      amount_per_installment: Math.round(row.amount_per_installment),
      monthly_equivalent_irt: monthlyEquivalentIrt,
      interval_days: row.interval_days || 30,
      schedule_mode: scheduleMode,
      remaining_count: remainingCount,
      remaining_debt_irt: Math.round(remainingCount * row.amount_per_installment),
      next_due_date: row.next_due_date,
      days_until_due: diffDaysFromToday(row.next_due_date),
      share_of_salary_percent:
        activeSalaryIrt > 0
          ? Number(((monthlyEquivalentIrt / activeSalaryIrt) * 100).toFixed(1))
          : null,
    })
  );

  const accountTitlesMap = getAccountTitlesMap();
  const rawIncomeEntries = db
    .prepare(
      `SELECT id, recurring_id, title, category, amount_irt, income_date, month_key, account_id, notes, created_at
       FROM recurring_income_entries
       ORDER BY income_date DESC, created_at DESC`
    )
    .all() as RecurringIncomeEntry[];

  const recurringIncomeEntries: RecurringIncomeEntry[] = rawIncomeEntries.map(
    (entry) => ({
      ...entry,
      account_id: entry.account_id ?? null,
      account_title: entry.account_id
        ? (accountTitlesMap.get(entry.account_id) ?? null)
        : null,
    })
  );

  const recurringIncomeByMonth = new Map<string, number>();
  for (const inc of recurringIncomeEntries) {
    recurringIncomeByMonth.set(
      inc.month_key,
      (recurringIncomeByMonth.get(inc.month_key) ?? 0) + Math.round(inc.amount_irt)
    );
  }

  // Build monthly salary ledger from effective_from (and any custom/recurring months) up to current Jalali month
  const monthKeySet = new Set<string>();
  monthKeySet.add(currentMonthKey);

  for (const rec of storedRecords) {
    monthKeySet.add(rec.month_key);
  }
  for (const mk of recurringIncomeByMonth.keys()) {
    monthKeySet.add(mk);
  }

  if (config.effective_from) {
    const startJ = isoDateToJalali(config.effective_from);
    let jy = startJ.jy;
    let jm = startJ.jm;
    let guard = 0;

    while (
      (jy < todayJ.jy || (jy === todayJ.jy && jm <= todayJ.jm)) &&
      guard < 120
    ) {
      const day = Math.min(config.pay_day, jalaliMonthLength(jy, jm));
      const payIso = jalaliToIsoDate(jy, jm, day);
      if (payIso >= config.effective_from || formatJalaliMonthKey(jy, jm) === currentMonthKey) {
        monthKeySet.add(formatJalaliMonthKey(jy, jm));
      }
      if (jm === 12) {
        jm = 1;
        jy += 1;
      } else {
        jm += 1;
      }
      guard += 1;
    }
  }

  const defaultBaseForUnedited = config.is_active ? config.amount_irt : 0;

  const monthlyLedger: MonthlySalaryLedgerEntry[] = Array.from(monthKeySet)
    .map((key) => {
      const parsed = parseJalaliMonthKey(key);
      if (!parsed) return null;
      const { jy, jm } = parsed;
      const day = Math.min(config.pay_day, jalaliMonthLength(jy, jm));
      const payDateIso = jalaliToIsoDate(jy, jm, day);
      const isCurrentMonth = key === currentMonthKey;
      const isPaidPeriod =
        payDateIso <= todayIso &&
        (payDateIso >= config.effective_from ||
          recordsByMonth.has(key) ||
          recurringIncomeByMonth.has(key));

      const record = recordsByMonth.get(key);
      const baseSalaryIrt = record ? record.base_salary_irt : defaultBaseForUnedited;
      const overtimeBonusIrt = record ? record.overtime_bonus_irt : 0;
      const recurringIncomeIrt = Math.round(recurringIncomeByMonth.get(key) ?? 0);
      const deductionIrt = record ? record.deduction_irt : 0;
      const netIncomeIrt = Math.max(
        0,
        baseSalaryIrt + overtimeBonusIrt + recurringIncomeIrt - deductionIrt
      );

      return {
        month_key: key,
        jy,
        jm,
        month_label: formatJalaliMonthLabel(jy, jm),
        base_salary_irt: baseSalaryIrt,
        overtime_bonus_irt: overtimeBonusIrt,
        recurring_income_irt: recurringIncomeIrt,
        deduction_irt: deductionIrt,
        net_income_irt: netIncomeIrt,
        notes: record?.notes ?? null,
        pay_date_iso: payDateIso,
        is_current_month: isCurrentMonth,
        is_paid_period: isPaidPeriod,
        is_customized: Boolean(record),
        updated_at: record?.updated_at ?? null,
      } satisfies MonthlySalaryLedgerEntry;
    })
    .filter((entry): entry is MonthlySalaryLedgerEntry => entry !== null)
    .sort((a, b) => b.month_key.localeCompare(a.month_key));

  const currentMonthEntry =
    monthlyLedger.find((m) => m.is_current_month) ?? null;
  const currentMonthRecurringIncomeIrt = Math.round(
    recurringIncomeByMonth.get(currentMonthKey) ?? 0
  );
  const currentMonthIncomeIrt =
    currentMonthEntry?.net_income_irt ??
    activeSalaryIrt + currentMonthRecurringIncomeIrt;
  const currentMonthSurplusIrt = currentMonthIncomeIrt - monthlyInstallmentsIrt;

  const realizedEntries = monthlyLedger.filter(
    (m) =>
      (m.is_paid_period || m.is_customized || m.recurring_income_irt > 0) &&
      m.month_key <= currentMonthKey
  );

  const realizedActiveIncomeSum = realizedEntries.reduce(
    (sum, m) =>
      sum + (config.is_active ? m.net_income_irt : m.recurring_income_irt),
    0
  );

  const elapsedMonths = realizedEntries.filter((m) =>
    config.is_active ? m.net_income_irt > 0 : m.recurring_income_irt > 0
  ).length;

  const totalOvertimeIrt = monthlyLedger.reduce(
    (sum, m) => sum + m.overtime_bonus_irt,
    0
  );
  const totalRecurringIncomeIrt = monthlyLedger.reduce(
    (sum, m) => sum + m.recurring_income_irt,
    0
  );
  const totalDeductionsIrt = monthlyLedger.reduce(
    (sum, m) => sum + m.deduction_irt,
    0
  );

  const incomePositiveMonths = monthlyLedger.filter((m) => m.net_income_irt > 0);
  const averageMonthlyIncomeIrt =
    incomePositiveMonths.length > 0
      ? Math.round(
          incomePositiveMonths.reduce((sum, m) => sum + m.net_income_irt, 0) /
            incomePositiveMonths.length
        )
      : activeSalaryIrt;

  const monthlySurplusIrt = activeSalaryIrt - monthlyInstallmentsIrt;
  const installmentToSalaryPercent =
    activeSalaryIrt > 0
      ? Number(((monthlyInstallmentsIrt / activeSalaryIrt) * 100).toFixed(1))
      : null;

  const annualSalaryIrt = activeSalaryIrt * 12;

  const nextPayDate =
    activeSalaryIrt > 0
      ? getNextPayDateIso(config.pay_day, config.effective_from, todayIso)
      : null;
  const daysUntilPayday = nextPayDate ? diffDaysFromToday(nextPayDate) : null;

  const salaryCreditStatus = getMonthlySalaryCreditStatus(currentMonthKey);

  return {
    config,
    is_configured: isConfigured || totalRecurringIncomeIrt > 0,
    active_salary_irt: activeSalaryIrt,
    current_month_key: currentMonthKey,
    current_month_label: formatJalaliMonthLabel(todayJ.jy, todayJ.jm),
    current_month_income_irt: currentMonthIncomeIrt,
    current_month_recurring_income_irt: currentMonthRecurringIncomeIrt,
    current_month_surplus_irt: currentMonthSurplusIrt,
    current_month_salary_credited: salaryCreditStatus.credited,
    current_month_salary_credited_amount_irt: salaryCreditStatus.amount_irt,
    current_month_salary_credited_account_title: salaryCreditStatus.account_title,
    monthly_installments_irt: monthlyInstallmentsIrt,
    active_installments_count: breakdown.length,
    monthly_surplus_irt: monthlySurplusIrt,
    installment_to_salary_percent: installmentToSalaryPercent,
    elapsed_months: elapsedMonths,
    total_accrued_salary_irt: realizedActiveIncomeSum,
    total_overtime_irt: totalOvertimeIrt,
    total_recurring_income_irt: totalRecurringIncomeIrt,
    total_deductions_irt: totalDeductionsIrt,
    average_monthly_income_irt: averageMonthlyIncomeIrt,
    annual_salary_irt: annualSalaryIrt,
    next_pay_date: nextPayDate,
    days_until_payday: daysUntilPayday,
    installments_breakdown: breakdown,
    monthly_ledger: monthlyLedger,
    recurring_income_entries: recurringIncomeEntries,
  };
}
