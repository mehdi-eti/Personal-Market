import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getTehranIsoDate } from '@/lib/jalali';
import {
  applyAccountMovement,
  getBankAccountById,
} from '@/server/accounts-service';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const { id } = await context.params;
    const checkId = Number(id);
    if (!Number.isInteger(checkId) || checkId <= 0) {
      return NextResponse.json({ error: 'شناسه نامعتبر است' }, { status: 400 });
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM checks WHERE id = ?')
      .get(checkId) as
      | {
          id: number;
          direction: 'receivable' | 'payable';
          amount: number;
          due_date: string;
          counterparty: string;
          check_number: string | null;
          status: 'pending' | 'cleared' | 'bounced';
          notes: string | null;
        }
      | undefined;

    if (!existing) {
      return NextResponse.json({ error: 'چک یافت نشد' }, { status: 404 });
    }

    const body = (await req.json()) as {
      direction?: string;
      amount?: number;
      due_date?: string;
      counterparty?: string;
      check_number?: string;
      status?: string;
      account_id?: number | null;
      notes?: string;
    };

    const direction =
      body.direction === 'receivable' || body.direction === 'payable'
        ? body.direction
        : existing.direction;
    const amount = Number(body.amount ?? existing.amount);
    const dueDate = body.due_date?.slice(0, 10) ?? existing.due_date;
    const counterparty = body.counterparty?.trim() ?? existing.counterparty;
    const checkNumber =
      body.check_number !== undefined ? body.check_number?.trim() || null : existing.check_number;
    const status =
      body.status === 'pending' || body.status === 'cleared' || body.status === 'bounced'
        ? body.status
        : existing.status;
    const notes = body.notes !== undefined ? body.notes?.trim() || null : existing.notes;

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

    if (!counterparty || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'طرف حساب یا مبلغ چک نامعتبر است' }, { status: 400 });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      return NextResponse.json({ error: 'تاریخ سررسید نامعتبر است' }, { status: 400 });
    }

    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE checks
         SET direction = ?, amount = ?, due_date = ?, counterparty = ?,
             check_number = ?, status = ?, notes = ?
         WHERE id = ?`
      ).run(direction, amount, dueDate, counterparty, checkNumber, status, notes, checkId);

      if (
        existing.status !== 'cleared' &&
        status === 'cleared' &&
        explicitAccountId !== undefined &&
        explicitAccountId !== null
      ) {
        applyAccountMovement({
          accountId: explicitAccountId,
          direction: direction === 'receivable' ? 'credit' : 'debit',
          amountIrt: Math.round(amount),
          sourceType: 'check_cleared',
          sourceRefId: String(checkId),
          title:
            direction === 'receivable'
              ? `وصول چک دریافتی: ${counterparty}`
              : `پاس شدن چک پرداختی: ${counterparty}`,
          txDate: getTehranIsoDate(),
        });
      } else if (existing.status === 'cleared' && status !== 'cleared') {
        const logged =
          explicitAccountId !== undefined
            ? explicitAccountId !== null
              ? {
                  account_id: explicitAccountId,
                  direction:
                    existing.direction === 'receivable'
                      ? ('credit' as const)
                      : ('debit' as const),
                  amount_irt: existing.amount,
                }
              : null
            : (db
                .prepare(
                  `SELECT account_id, direction, amount_irt
                   FROM account_transactions
                   WHERE source_type = 'check_cleared' AND source_ref_id = ?
                   ORDER BY id DESC LIMIT 1`
                )
                .get(String(checkId)) as
                | {
                    account_id: number;
                    direction: 'credit' | 'debit';
                    amount_irt: number;
                  }
                | undefined);

        if (logged) {
          applyAccountMovement({
            accountId: logged.account_id,
            direction: logged.direction === 'credit' ? 'debit' : 'credit',
            amountIrt: Math.round(logged.amount_irt),
            sourceType: 'reversal',
            sourceRefId: String(checkId),
            title: `بازگشت وضعیت چک: ${counterparty}`,
            txDate: getTehranIsoDate(),
            ignoreIfMissing: true,
          });
        }
      }
    });

    tx();

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Check PATCH error:', error);
    return NextResponse.json({ error: 'خطا در بروزرسانی چک' }, { status: 500 });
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
    const checkId = Number(id);
    if (!Number.isInteger(checkId) || checkId <= 0) {
      return NextResponse.json({ error: 'شناسه نامعتبر است' }, { status: 400 });
    }

    const db = getDb();
    const res = db.prepare('DELETE FROM checks WHERE id = ?').run(checkId);
    if (res.changes === 0) {
      return NextResponse.json({ error: 'چک یافت نشد' }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Check DELETE error:', error);
    return NextResponse.json({ error: 'خطا در حذف چک' }, { status: 500 });
  }
}
