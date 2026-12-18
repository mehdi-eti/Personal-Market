import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getTehranIsoDate } from '@/lib/jalali';
import { getChecks } from '@/server/portfolio-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const checks = getChecks();
    return NextResponse.json({ checks });
  } catch (error) {
    console.error('Checks GET error:', error);
    return NextResponse.json({ error: 'خطا در دریافت لیست چک‌ها' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const body = (await req.json()) as {
      direction?: string;
      amount?: number;
      due_date?: string;
      counterparty?: string;
      check_number?: string;
      status?: string;
      notes?: string;
    };

    const direction = body.direction === 'receivable' ? 'receivable' : body.direction === 'payable' ? 'payable' : null;
    const amount = Number(body.amount);
    const dueDate = body.due_date?.slice(0, 10) || getTehranIsoDate();
    const counterparty = body.counterparty?.trim();
    const checkNumber = body.check_number?.trim() || null;
    const status =
      body.status === 'cleared' || body.status === 'bounced' || body.status === 'pending'
        ? body.status
        : 'pending';
    const notes = body.notes?.trim() || null;

    if (!direction) {
      return NextResponse.json({ error: 'نوع چک (دریافتی یا پرداختی) را مشخص کنید' }, { status: 400 });
    }
    if (!counterparty) {
      return NextResponse.json({ error: 'نام طرف حساب را وارد کنید' }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'مبلغ چک باید بزرگ‌تر از صفر باشد' }, { status: 400 });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      return NextResponse.json({ error: 'تاریخ سررسید نامعتبر است' }, { status: 400 });
    }

    const db = getDb();
    const info = db
      .prepare(
        `INSERT INTO checks
           (direction, amount, due_date, counterparty, check_number, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(direction, amount, dueDate, counterparty, checkNumber, status, notes);

    return NextResponse.json({ id: Number(info.lastInsertRowid) }, { status: 201 });
  } catch (error) {
    console.error('Checks POST error:', error);
    return NextResponse.json({ error: 'خطا در ثبت چک' }, { status: 500 });
  }
}
