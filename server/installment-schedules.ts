import { getDb } from '@/lib/db';
import type { InstallmentScheduleMode } from '@/types/finance';

export const INSTALLMENT_SCHEDULES_KEY = 'installment_schedules';

export interface StoredInstallmentSchedule {
  schedule_mode: InstallmentScheduleMode;
  jalali_day: number;
}

export function getInstallmentSchedulesMap(): Record<string, StoredInstallmentSchedule> {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(INSTALLMENT_SCHEDULES_KEY) as { value: string } | undefined;

  if (!row) return {};

  try {
    const parsed = JSON.parse(row.value) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    const result: Record<string, StoredInstallmentSchedule> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      const raw = val as Partial<StoredInstallmentSchedule>;
      const mode: InstallmentScheduleMode =
        raw.schedule_mode === 'jalali_monthly' ? 'jalali_monthly' : 'fixed_days';
      const day = Number(raw.jalali_day);
      const safeDay =
        Number.isInteger(day) && day >= 1 && day <= 31 ? day : 1;
      result[key] = {
        schedule_mode: mode,
        jalali_day: safeDay,
      };
    }
    return result;
  } catch {
    return {};
  }
}

export function saveInstallmentSchedule(
  installmentId: number,
  schedule: StoredInstallmentSchedule
): void {
  const db = getDb();
  const map = getInstallmentSchedulesMap();
  const key = String(installmentId);

  if (schedule.schedule_mode === 'fixed_days') {
    delete map[key];
  } else {
    map[key] = {
      schedule_mode: 'jalali_monthly',
      jalali_day: Math.min(31, Math.max(1, Math.round(schedule.jalali_day))),
    };
  }

  db.prepare(
    `INSERT INTO app_settings (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(INSTALLMENT_SCHEDULES_KEY, JSON.stringify(map));
}

export function removeInstallmentSchedule(installmentId: number): void {
  const db = getDb();
  const map = getInstallmentSchedulesMap();
  const key = String(installmentId);
  if (!(key in map)) return;
  delete map[key];
  db.prepare(
    `INSERT INTO app_settings (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(INSTALLMENT_SCHEDULES_KEY, JSON.stringify(map));
}
