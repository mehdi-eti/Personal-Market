import {
  addJalaliMonths,
  addJalaliMonthsFixedDay,
  addUtcDays,
  getTehranIsoDate,
  isoDateToJalali,
} from '@/lib/jalali';
import type { TodoRecurrence } from '@/types/finance';

export const ALLOWED_RECURRENCES = new Set<TodoRecurrence>([
  'none',
  'daily',
  'weekly',
  'monthly',
]);

export const RECURRENCE_LABELS: Record<TodoRecurrence, string> = {
  none: 'بدون تکرار',
  daily: 'روزانه',
  weekly: 'هفتگی',
  monthly: 'ماهانه',
};

export function isValidRecurrence(raw: unknown): raw is TodoRecurrence {
  return (
    typeof raw === 'string' && ALLOWED_RECURRENCES.has(raw as TodoRecurrence)
  );
}

/**
 * Computes the next ISO due date (YYYY-MM-DD) for a recurring task.
 * - Uses Tehran date when no due_date is provided.
 * - Preserves weekday for weekly tasks and Jalali day-of-month for monthly tasks.
 * - If the completed task was overdue, advances cleanly past today instead of generating an already-overdue instance.
 */
export function computeNextRecurringDueDate(
  currentDueDate: string | null | undefined,
  recurrence: TodoRecurrence,
  todayOverride?: string
): string | null {
  if (recurrence === 'none') return null;

  const todayIso = todayOverride ?? getTehranIsoDate();
  const base =
    typeof currentDueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(currentDueDate)
      ? currentDueDate
      : todayIso;

  if (recurrence === 'daily') {
    return base < todayIso ? addUtcDays(todayIso, 1) : addUtcDays(base, 1);
  }

  if (recurrence === 'weekly') {
    if (base >= todayIso) {
      return addUtcDays(base, 7);
    }
    let candidate = base;
    for (let i = 0; i < 520; i += 1) {
      candidate = addUtcDays(candidate, 7);
      if (candidate > todayIso) {
        return candidate;
      }
    }
    return addUtcDays(todayIso, 7);
  }

  // Monthly (Jalali calendar aware)
  const anchorDay = isoDateToJalali(base).jd;
  if (base >= todayIso) {
    return addJalaliMonthsFixedDay(base, 1, anchorDay);
  }
  for (let step = 1; step <= 120; step += 1) {
    const candidate = addJalaliMonthsFixedDay(base, step, anchorDay);
    if (candidate > todayIso) {
      return candidate;
    }
  }
  return addJalaliMonths(todayIso, 1);
}
