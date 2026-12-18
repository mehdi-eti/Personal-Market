import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getBankAccountById } from '@/server/accounts-service';
import {
  deleteRecurringTransaction,
  getRecurringTransactionsOverview,
  isValidRecurringKind,
  isValidRecurringMode,
  updateRecurringTransaction,
} from '@/server/recurring-service';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return NextResponse.json({ error: 'شناسه نامعتبر است.' }, { status: 400 });
    }

    const body = (await req.json()) as {
      title?: unknown;
      category?: unknown;
      amount_irt?: unknown;
      mode?: unknown;
      jalali_day?: unknown;
      next_due_date?: unknown;
      is_active?: unknown;
      account_id?: unknown;
      notes?: unknown;
      scope?: unknown;
    };

    const updates: Parameters<typeof updateRecurringTransaction>[1] = {};

    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120) {
        return NextResponse.json({ error: 'عنوان نامعتبر است.' }, { status: 400 });
      }
      updates.title = body.title.trim();
    }

    if (body.category !== undefined) {
      if (typeof body.category !== 'string' || !body.category.trim()) {
        return NextResponse.json({ error: 'دسته‌بندی نامعتبر است.' }, { status: 400 });
      }
      updates.category = body.category.trim();
    }

    if (body.amount_irt !== undefined) {
      const amount = Number(body.amount_irt);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000_000) {
        return NextResponse.json({ error: 'مبلغ باید بزرگ‌تر از صفر باشد.' }, { status: 400 });
      }
      updates.amount_irt = Math.round(amount);
    }

    if (body.mode !== undefined) {
      if (!isValidRecurringMode(body.mode)) {
        return NextResponse.json({ error: 'روش اجرا نامعتبر است.' }, { status: 400 });
      }
      updates.mode = body.mode;
    }

    if (body.jalali_day !== undefined) {
      const day = Number(body.jalali_day);
      if (!Number.isInteger(day) || day < 1 || day > 31) {
        return NextResponse.json({ error: 'روز ماه باید بین ۱ تا ۳۱ باشد.' }, { status: 400 });
      }
      updates.jalali_day = day;
    }

    if (body.next_due_date !== undefined) {
      if (
        typeof body.next_due_date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(body.next_due_date.slice(0, 10))
      ) {
        return NextResponse.json({ error: 'تاریخ سررسید بعدی نامعتبر است.' }, { status: 400 });
      }
      updates.next_due_date = body.next_due_date.slice(0, 10);
    }

    if (body.is_active !== undefined) {
      if (typeof body.is_active !== 'boolean') {
        return NextResponse.json({ error: 'وضعیت فعال بودن نامعتبر است.' }, { status: 400 });
      }
      updates.is_active = body.is_active;
    }

    if (body.account_id !== undefined) {
      if (body.account_id === null || body.account_id === '') {
        updates.account_id = null;
      } else {
        const parsedAccountId = Number(body.account_id);
        if (!Number.isInteger(parsedAccountId) || parsedAccountId <= 0) {
          return NextResponse.json(
            { error: 'حساب بانکی انتخاب‌شده نامعتبر است.' },
            { status: 400 }
          );
        }
        if (!getBankAccountById(parsedAccountId)) {
          return NextResponse.json(
            { error: 'حساب بانکی انتخاب‌شده یافت نشد.' },
            { status: 404 }
          );
        }
        updates.account_id = parsedAccountId;
      }
    }

    if (body.notes !== undefined) {
      updates.notes = typeof body.notes === 'string' ? body.notes : null;
    }

    const result = updateRecurringTransaction(numericId, updates);
    if (!result.updated) {
      return NextResponse.json(
        { error: result.error || 'آیتم تکرارشونده یافت نشد.' },
        { status: 404 }
      );
    }

    const scopeKind = isValidRecurringKind(body.scope) ? body.scope : null;
    const overview = getRecurringTransactionsOverview(
      scopeKind,
      scopeKind
        ? result.autoRecordedNow.filter((item) => item.kind === scopeKind)
        : result.autoRecordedNow
    );

    return NextResponse.json({ overview });
  } catch (error) {
    console.error('Recurring PATCH error:', error);
    return NextResponse.json(
      { error: 'خطا در بروزرسانی مورد تکرارشونده' },
      { status: 500 }
    );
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
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return NextResponse.json({ error: 'شناسه نامعتبر است.' }, { status: 400 });
    }

    const deleted = deleteRecurringTransaction(numericId);
    if (!deleted) {
      return NextResponse.json({ error: 'آیتم مورد نظر یافت نشد.' }, { status: 404 });
    }

    const rawKind = req.nextUrl.searchParams.get('kind');
    const scopeKind = isValidRecurringKind(rawKind) ? rawKind : null;
    return NextResponse.json({
      overview: getRecurringTransactionsOverview(scopeKind),
    });
  } catch (error) {
    console.error('Recurring DELETE error:', error);
    return NextResponse.json(
      { error: 'خطا در حذف مورد تکرارشونده' },
      { status: 500 }
    );
  }
}
