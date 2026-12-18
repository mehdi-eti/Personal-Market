import {
  JALALI_MONTH_NAMES,
  addJalaliMonthsFixedDay,
  addUtcDays,
  diffDaysFromToday,
  getJalaliWeekday,
  getTehranIsoDate,
  isoDateToJalali,
  jalaliMonthLength,
  jalaliToIsoDate,
  toPersianDigits,
} from '@/lib/jalali';
import { getPersonalDebtsOverview } from '@/server/debts-service';
import { getChecks, getInstallments } from '@/server/portfolio-service';
import type { CalendarDueEvent, MonthlyDueCalendarResponse } from '@/types/finance';

export function getMonthlyDueCalendar(
  requestedJy?: number,
  requestedJm?: number
): MonthlyDueCalendarResponse {
  const todayIso = getTehranIsoDate();
  const todayJalali = isoDateToJalali(todayIso);

  const jy =
    requestedJy !== undefined &&
    Number.isInteger(requestedJy) &&
    requestedJy >= 1350 &&
    requestedJy <= 1500
      ? requestedJy
      : todayJalali.jy;

  const jm =
    requestedJm !== undefined &&
    Number.isInteger(requestedJm) &&
    requestedJm >= 1 &&
    requestedJm <= 12
      ? requestedJm
      : todayJalali.jm;

  const monthLength = jalaliMonthLength(jy, jm);
  const firstWeekday = getJalaliWeekday(jy, jm, 1);
  const monthStartIso = jalaliToIsoDate(jy, jm, 1);
  const monthEndIso = jalaliToIsoDate(jy, jm, monthLength);

  const installments = getInstallments();
  const checks = getChecks();
  const debtsOverview = getPersonalDebtsOverview();

  const events: CalendarDueEvent[] = [];
  const overduePriorEvents: CalendarDueEvent[] = [];

  // 1. Installments (current + projected occurrences within requested month)
  for (const inst of installments) {
    if (inst.status !== 'active' || inst.remaining_count <= 0) continue;

    const anchorDay =
      inst.jalali_day ?? isoDateToJalali(inst.next_due_date).jd;
    const maxOccurrences = Math.min(inst.remaining_count, 120);

    for (let k = 0; k < maxOccurrences; k += 1) {
      const occDate =
        k === 0
          ? inst.next_due_date
          : inst.schedule_mode === 'jalali_monthly'
          ? addJalaliMonthsFixedDay(inst.next_due_date, k, anchorDay)
          : addUtcDays(inst.next_due_date, k * Math.max(1, inst.interval_days));

      if (occDate > monthEndIso) {
        break;
      }

      const instNumber = inst.paid_count + k + 1;
      const daysUntil = diffDaysFromToday(occDate);
      const jDate = isoDateToJalali(occDate);
      const isOverdue = k === 0 && daysUntil < 0;

      const eventItem: CalendarDueEvent = {
        uid: `inst-${inst.id}-${k}-${occDate}`,
        kind: 'installment',
        source_id: inst.id,
        title: inst.title,
        subtitle:
          k === 0
            ? `قسط ${toPersianDigits(instNumber)} از ${toPersianDigits(inst.total_count)}`
            : `قسط ${toPersianDigits(instNumber)} از ${toPersianDigits(inst.total_count)} · برنامه آتی`,
        amount_irt: Math.round(inst.amount_per_installment),
        due_date: occDate,
        jalali_year: jDate.jy,
        jalali_month: jDate.jm,
        jalali_day: jDate.jd,
        days_until_due: daysUntil,
        is_overdue: isOverdue,
        is_settled: false,
        is_projected: k > 0,
        target_tab: 'installments',
      };

      if (jDate.jy === jy && jDate.jm === jm) {
        events.push(eventItem);
      } else if (k === 0 && occDate < monthStartIso && daysUntil < 0) {
        overduePriorEvents.push(eventItem);
      }
    }
  }

  // 2. Checks (payable & receivable)
  for (const chk of checks) {
    const jDate = isoDateToJalali(chk.due_date);
    const isSettled = chk.status === 'cleared';
    const isOverdue =
      (chk.status === 'pending' && chk.days_until_due < 0) ||
      chk.status === 'bounced';

    const subtitle =
      chk.status === 'cleared'
        ? `${chk.check_number ? `شماره ${toPersianDigits(chk.check_number)} · ` : ''}وصول‌شده`
        : chk.status === 'bounced'
        ? `${chk.check_number ? `شماره ${toPersianDigits(chk.check_number)} · ` : ''}برگشتی`
        : chk.check_number
        ? `شماره ${toPersianDigits(chk.check_number)}`
        : 'چک در انتظار';

    const eventItem: CalendarDueEvent = {
      uid: `check-${chk.id}-${chk.due_date}`,
      kind: chk.direction === 'payable' ? 'check_payable' : 'check_receivable',
      source_id: chk.id,
      title:
        chk.direction === 'payable'
          ? `چک پرداختی به ${chk.counterparty}`
          : `چک دریافتی از ${chk.counterparty}`,
      subtitle,
      amount_irt: Math.round(chk.amount),
      due_date: chk.due_date,
      jalali_year: jDate.jy,
      jalali_month: jDate.jm,
      jalali_day: jDate.jd,
      days_until_due: chk.days_until_due,
      is_overdue: isOverdue,
      is_settled: isSettled,
      is_projected: false,
      target_tab: 'checks',
    };

    if (jDate.jy === jy && jDate.jm === jm) {
      events.push(eventItem);
    } else if (
      chk.status === 'pending' &&
      chk.due_date < monthStartIso &&
      chk.days_until_due < 0
    ) {
      overduePriorEvents.push(eventItem);
    }
  }

  // 3. Personal debts & receivables with a settlement due_date
  for (const debt of debtsOverview.items) {
    if (!debt.due_date) continue;

    const jDate = isoDateToJalali(debt.due_date);
    const isSettled = debt.status === 'settled';
    const daysUntil = debt.days_until_due ?? diffDaysFromToday(debt.due_date);
    const isOverdue = !isSettled && daysUntil < 0;
    const amountIrt = isSettled
      ? Math.round(debt.original_amount_irt)
      : Math.round(debt.remaining_amount_irt);

    const subtitle = isSettled
      ? `${debt.title} · تسویه کامل`
      : debt.paid_amount_irt > 0
      ? `${debt.title} · مانده پس از پرداخت جزئی`
      : debt.title;

    const eventItem: CalendarDueEvent = {
      uid: `debt-${debt.id}-${debt.due_date}`,
      kind: debt.direction === 'payable' ? 'debt_payable' : 'debt_receivable',
      source_id: debt.id,
      title:
        debt.direction === 'payable'
          ? `بدهی شخصی به ${debt.counterparty}`
          : `طلب شخصی از ${debt.counterparty}`,
      subtitle,
      amount_irt: amountIrt,
      due_date: debt.due_date,
      jalali_year: jDate.jy,
      jalali_month: jDate.jm,
      jalali_day: jDate.jd,
      days_until_due: daysUntil,
      is_overdue: isOverdue,
      is_settled: isSettled,
      is_projected: false,
      target_tab: 'debts',
    };

    if (jDate.jy === jy && jDate.jm === jm) {
      events.push(eventItem);
    } else if (!isSettled && debt.due_date < monthStartIso && daysUntil < 0) {
      overduePriorEvents.push(eventItem);
    }
  }

  events.sort((a, b) => {
    if (a.jalali_day !== b.jalali_day) return a.jalali_day - b.jalali_day;
    if (a.is_settled !== b.is_settled) return a.is_settled ? 1 : -1;
    if (a.is_overdue !== b.is_overdue) return a.is_overdue ? -1 : 1;
    return b.amount_irt - a.amount_irt;
  });

  overduePriorEvents.sort((a, b) => a.days_until_due - b.days_until_due);

  let installmentsTotal = 0;
  let checksPayableTotal = 0;
  let checksReceivableTotal = 0;
  let debtsPayableTotal = 0;
  let debtsReceivableTotal = 0;
  let overdueInMonthCount = 0;

  for (const e of events) {
    if (e.is_overdue && !e.is_settled) {
      overdueInMonthCount += 1;
    }
    if (e.is_settled) continue;

    switch (e.kind) {
      case 'installment':
        installmentsTotal += e.amount_irt;
        break;
      case 'check_payable':
        checksPayableTotal += e.amount_irt;
        break;
      case 'check_receivable':
        checksReceivableTotal += e.amount_irt;
        break;
      case 'debt_payable':
        debtsPayableTotal += e.amount_irt;
        break;
      case 'debt_receivable':
        debtsReceivableTotal += e.amount_irt;
        break;
    }
  }

  const totalOutflow =
    installmentsTotal + checksPayableTotal + debtsPayableTotal;
  const totalInflow = checksReceivableTotal + debtsReceivableTotal;

  return {
    jalali_year: jy,
    jalali_month: jm,
    month_name: JALALI_MONTH_NAMES[jm - 1],
    month_length: monthLength,
    first_weekday: firstWeekday,
    today_iso: todayIso,
    today_jalali: todayJalali,
    events,
    overdue_prior_events: overduePriorEvents,
    summary: {
      total_events_count: events.length,
      installments_total_irt: installmentsTotal,
      checks_payable_total_irt: checksPayableTotal,
      checks_receivable_total_irt: checksReceivableTotal,
      debts_payable_total_irt: debtsPayableTotal,
      debts_receivable_total_irt: debtsReceivableTotal,
      total_outflow_irt: totalOutflow,
      total_inflow_irt: totalInflow,
      overdue_in_month_count: overdueInMonthCount,
      overdue_prior_count: overduePriorEvents.length,
    },
  };
}
