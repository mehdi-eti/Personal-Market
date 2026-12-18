import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getTehranIsoDate, isoDateToJalali } from '@/lib/jalali';
import { saveInstallmentSchedule } from '@/server/installment-schedules';
import { getInstallments } from '@/server/portfolio-service';
import type { InstallmentScheduleMode } from '@/types/finance';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const installments = getInstallments();
    return NextResponse.json({ installments });
  } catch (error) {
    console.error('Installments GET error:', error);
    return NextResponse.json({ error: 'خطا در دریافت لیست اقساط' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const body = (await req.json()) as {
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

    const title = body.title?.trim();
    const amount = Number(body.amount_per_installment);
    const totalCount = Number(body.total_count);
    const paidCount = Math.max(0, Number(body.paid_count ?? 0));
    const nextDueDate = body.next_due_date?.slice(0, 10) || getTehranIsoDate();
    const scheduleMode: InstallmentScheduleMode =
      body.schedule_mode === 'jalali_monthly' ? 'jalali_monthly' : 'fixed_days';
    const rawInterval = Number(body.interval_days ?? 30);
    const intervalDays =
      scheduleMode === 'jalali_monthly'
        ? 30
        : Number.isInteger(rawInterval) && rawInterval >= 1 && rawInterval <= 365
        ? rawInterval
        : 30;
    const notes = body.notes?.trim() || null;

    if (!title) {
      return NextResponse.json({ error: 'عنوان قسط را وارد کنید' }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'مبلغ هر قسط باید بزرگ‌تر از صفر باشد' }, { status: 400 });
    }
    if (!Number.isInteger(totalCount) || totalCount < 1) {
      return NextResponse.json({ error: 'تعداد کل اقساط نامعتبر است' }, { status: 400 });
    }
    if (!Number.isInteger(paidCount) || paidCount > totalCount) {
      return NextResponse.json({ error: 'تعداد اقساط پرداخت‌شده نامعتبر است' }, { status: 400 });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDueDate)) {
      return NextResponse.json({ error: 'تاریخ سررسید نامعتبر است' }, { status: 400 });
    }
    if (
      scheduleMode === 'fixed_days' &&
      (!Number.isInteger(rawInterval) || rawInterval < 1 || rawInterval > 365)
    ) {
      return NextResponse.json({ error: 'بازه روزانه قسط باید بین ۱ تا ۳۶۵ روز باشد' }, { status: 400 });
    }

    const defaultJalaliDay = isoDateToJalali(nextDueDate).jd;
    const rawJalaliDay = Number(body.jalali_day ?? defaultJalaliDay);
    const jalaliDay =
      Number.isInteger(rawJalaliDay) && rawJalaliDay >= 1 && rawJalaliDay <= 31
        ? rawJalaliDay
        : defaultJalaliDay;

    const status = paidCount >= totalCount ? 'completed' : 'active';
    const db = getDb();

    const info = db
      .prepare(
        `INSERT INTO installments
           (title, amount_per_installment, total_count, paid_count, next_due_date, interval_days, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(title, amount, totalCount, paidCount, nextDueDate, intervalDays, status, notes);

    const newId = Number(info.lastInsertRowid);
    if (scheduleMode === 'jalali_monthly') {
      saveInstallmentSchedule(newId, {
        schedule_mode: 'jalali_monthly',
        jalali_day: jalaliDay,
      });
    }

    return NextResponse.json({ id: newId }, { status: 201 });
  } catch (error) {
    console.error('Installments POST error:', error);
    return NextResponse.json({ error: 'خطا در ثبت قسط' }, { status: 500 });
  }
}
