import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import {
  addJalaliMonthsFixedDay,
  addUtcDays,
  getTehranIsoDate,
  isoDateToJalali,
} from '@/lib/jalali';
import {
  applyAccountMovement,
  getBankAccountById,
} from '@/server/accounts-service';
import {
  getInstallmentSchedulesMap,
  removeInstallmentSchedule,
  saveInstallmentSchedule,
} from '@/server/installment-schedules';
import type { InstallmentScheduleMode } from '@/types/finance';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const { id } = await context.params;
    const instId = Number(id);
    if (!Number.isInteger(instId) || instId <= 0) {
      return NextResponse.json({ error: 'شناسه نامعتبر است' }, { status: 400 });
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM installments WHERE id = ?')
      .get(instId) as
      | {
          id: number;
          title: string;
          amount_per_installment: number;
          total_count: number;
          paid_count: number;
          next_due_date: string;
          interval_days: number;
          status: string;
          notes: string | null;
        }
      | undefined;

    if (!existing) {
      return NextResponse.json({ error: 'قسط یافت نشد' }, { status: 404 });
    }

    const schedules = getInstallmentSchedulesMap();
    const existingSched = schedules[String(instId)];
    const existingMode: InstallmentScheduleMode =
      existingSched?.schedule_mode ?? 'fixed_days';
    const existingAnchorDay =
      existingSched?.jalali_day ?? isoDateToJalali(existing.next_due_date).jd;

    const body = (await req.json()) as {
      action?: 'pay_one' | 'undo_one';
      account_id?: number | null;
      title?: string;
      amount_per_installment?: number;
      total_count?: number;
      paid_count?: number;
      next_due_date?: string;
      interval_days?: number;
      schedule_mode?: InstallmentScheduleMode;
      jalali_day?: number;
      notes?: string;
    };

    if (body.action === 'pay_one') {
      if (existing.paid_count >= existing.total_count) {
        return NextResponse.json({ error: 'همه اقساط این بدهی پرداخت شده است' }, { status: 400 });
      }

      let accountId: number | null = null;
      if (body.account_id !== undefined && body.account_id !== null) {
        const parsedAcc = Number(body.account_id);
        if (!Number.isInteger(parsedAcc) || parsedAcc <= 0) {
          return NextResponse.json({ error: 'حساب بانکی انتخاب‌شده نامعتبر است' }, { status: 400 });
        }
        if (!getBankAccountById(parsedAcc)) {
          return NextResponse.json({ error: 'حساب بانکی انتخاب‌شده یافت نشد' }, { status: 404 });
        }
        accountId = parsedAcc;
      }

      const nextPaid = existing.paid_count + 1;
      const nextStatus = nextPaid >= existing.total_count ? 'completed' : 'active';
      const nextDue =
        nextStatus === 'completed'
          ? existing.next_due_date
          : existingMode === 'jalali_monthly'
          ? addJalaliMonthsFixedDay(existing.next_due_date, 1, existingAnchorDay)
          : addUtcDays(existing.next_due_date, Math.max(1, existing.interval_days || 30));

      const payTx = db.transaction(() => {
        db.prepare(
          `UPDATE installments
           SET paid_count = ?, next_due_date = ?, status = ?
           WHERE id = ?`
        ).run(nextPaid, nextDue, nextStatus, instId);

        if (accountId !== null) {
          applyAccountMovement({
            accountId,
            direction: 'debit',
            amountIrt: Math.round(existing.amount_per_installment),
            sourceType: 'installment',
            sourceRefId: `${instId}:${nextPaid}`,
            title: `پرداخت قسط: ${existing.title} (${nextPaid}/${existing.total_count})`,
            txDate: getTehranIsoDate(),
          });
        }
      });

      payTx();
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'undo_one') {
      if (existing.paid_count <= 0) {
        return NextResponse.json({ error: 'قسط پرداخت‌شده‌ای برای بازگردانی وجود ندارد' }, { status: 400 });
      }

      let explicitAccountId: number | null | undefined;
      if (body.account_id !== undefined) {
        if (body.account_id === null) {
          explicitAccountId = null;
        } else {
          const parsedAcc = Number(body.account_id);
          if (!Number.isInteger(parsedAcc) || parsedAcc <= 0) {
            return NextResponse.json({ error: 'حساب بانکی انتخاب‌شده نامعتبر است' }, { status: 400 });
          }
          if (!getBankAccountById(parsedAcc)) {
            return NextResponse.json({ error: 'حساب بانکی انتخاب‌شده یافت نشد' }, { status: 404 });
          }
          explicitAccountId = parsedAcc;
        }
      }

      const prevPaid = existing.paid_count;
      const nextPaid = prevPaid - 1;
      const nextDue =
        existing.status === 'completed'
          ? existing.next_due_date
          : existingMode === 'jalali_monthly'
          ? addJalaliMonthsFixedDay(existing.next_due_date, -1, existingAnchorDay)
          : addUtcDays(existing.next_due_date, -Math.max(1, existing.interval_days || 30));

      const undoTx = db.transaction(() => {
        db.prepare(
          `UPDATE installments
           SET paid_count = ?, next_due_date = ?, status = 'active'
           WHERE id = ?`
        ).run(nextPaid, nextDue, instId);

        let refundAccountId: number | null =
          explicitAccountId !== undefined ? explicitAccountId : null;
        if (explicitAccountId === undefined) {
          const logged = db
            .prepare(
              `SELECT account_id FROM account_transactions
               WHERE source_type = 'installment' AND source_ref_id = ?
               ORDER BY id DESC LIMIT 1`
            )
            .get(`${instId}:${prevPaid}`) as { account_id: number } | undefined;
          if (logged) {
            refundAccountId = logged.account_id;
          }
        }

        if (refundAccountId !== null) {
          applyAccountMovement({
            accountId: refundAccountId,
            direction: 'credit',
            amountIrt: Math.round(existing.amount_per_installment),
            sourceType: 'reversal',
            sourceRefId: `${instId}:${prevPaid}`,
            title: `بازگشت قسط لغوشده: ${existing.title} (${prevPaid}/${existing.total_count})`,
            txDate: getTehranIsoDate(),
            ignoreIfMissing: true,
          });
        }
      });

      undoTx();
      return NextResponse.json({ ok: true });
    }

    const title = body.title?.trim() ?? existing.title;
    const amount = Number(body.amount_per_installment ?? existing.amount_per_installment);
    const totalCount = Number(body.total_count ?? existing.total_count);
    const paidCount = Number(body.paid_count ?? existing.paid_count);
    const nextDueDate = body.next_due_date?.slice(0, 10) ?? existing.next_due_date;
    const nextMode: InstallmentScheduleMode =
      body.schedule_mode === 'jalali_monthly' || body.schedule_mode === 'fixed_days'
        ? body.schedule_mode
        : existingMode;
    const rawInterval = Number(body.interval_days ?? existing.interval_days ?? 30);
    const intervalDays =
      nextMode === 'jalali_monthly'
        ? 30
        : Number.isInteger(rawInterval) && rawInterval >= 1 && rawInterval <= 365
        ? rawInterval
        : existing.interval_days || 30;
    const notes = body.notes !== undefined ? body.notes?.trim() || null : existing.notes;

    if (!title || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'عنوان و مبلغ قسط نامعتبر است' }, { status: 400 });
    }
    if (!Number.isInteger(totalCount) || totalCount < 1 || !Number.isInteger(paidCount) || paidCount < 0 || paidCount > totalCount) {
      return NextResponse.json({ error: 'تعداد اقساط نامعتبر است' }, { status: 400 });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDueDate)) {
      return NextResponse.json({ error: 'تاریخ سررسید نامعتبر است' }, { status: 400 });
    }
    if (
      nextMode === 'fixed_days' &&
      (!Number.isInteger(rawInterval) || rawInterval < 1 || rawInterval > 365)
    ) {
      return NextResponse.json({ error: 'بازه روزانه قسط باید بین ۱ تا ۳۶۵ روز باشد' }, { status: 400 });
    }

    const defaultAnchor = isoDateToJalali(nextDueDate).jd;
    const rawJalaliDay = Number(body.jalali_day ?? existingSched?.jalali_day ?? defaultAnchor);
    const jalaliDay =
      Number.isInteger(rawJalaliDay) && rawJalaliDay >= 1 && rawJalaliDay <= 31
        ? rawJalaliDay
        : defaultAnchor;

    const status = paidCount >= totalCount ? 'completed' : 'active';
    db.prepare(
      `UPDATE installments
       SET title = ?, amount_per_installment = ?, total_count = ?, paid_count = ?,
           next_due_date = ?, interval_days = ?, status = ?, notes = ?
       WHERE id = ?`
    ).run(title, amount, totalCount, paidCount, nextDueDate, intervalDays, status, notes, instId);

    saveInstallmentSchedule(instId, {
      schedule_mode: nextMode,
      jalali_day: jalaliDay,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Installment PATCH error:', error);
    return NextResponse.json({ error: 'خطا در بروزرسانی قسط' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const { id } = await context.params;
    const instId = Number(id);
    if (!Number.isInteger(instId) || instId <= 0) {
      return NextResponse.json({ error: 'شناسه نامعتبر است' }, { status: 400 });
    }

    const db = getDb();
    const res = db.prepare('DELETE FROM installments WHERE id = ?').run(instId);
    if (res.changes === 0) {
      return NextResponse.json({ error: 'قسط یافت نشد' }, { status: 404 });
    }
    removeInstallmentSchedule(instId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Installment DELETE error:', error);
    return NextResponse.json({ error: 'خطا در حذف قسط' }, { status: 500 });
  }
}
