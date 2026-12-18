import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getTehranIsoDate } from '@/lib/jalali';
import { getBankAccountById } from '@/server/accounts-service';
import {
  type BulkExpenseCreateItem,
  createBulkExpenseRecords,
  getExpensesOverview,
  isValidExpenseCategory,
} from '@/server/expenses-service';

export const dynamic = 'force-dynamic';

const MAX_BULK_ITEMS = 300;

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      items?: unknown;
      active_month?: unknown;
    };

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: 'حداقل یک هزینه معتبر برای ثبت گروهی ارسال کنید.' },
        { status: 400 }
      );
    }

    if (body.items.length > MAX_BULK_ITEMS) {
      return NextResponse.json(
        { error: `حداکثر ${MAX_BULK_ITEMS} هزینه در هر مرحله قابل ثبت است.` },
        { status: 400 }
      );
    }

    const verifiedAccounts = new Map<number, boolean>();
    const validatedItems: BulkExpenseCreateItem[] = [];
    const fallbackDate = getTehranIsoDate();

    for (let i = 0; i < body.items.length; i += 1) {
      const raw = body.items[i];
      if (!raw || typeof raw !== 'object') {
        return NextResponse.json(
          { error: `ردیف شماره ${i + 1} ساختار معتبری ندارد.` },
          { status: 400 }
        );
      }

      const item = raw as {
        title?: unknown;
        category?: unknown;
        amount_irt?: unknown;
        expense_date?: unknown;
        account_id?: unknown;
        notes?: unknown;
      };

      const title = typeof item.title === 'string' ? item.title.trim() : '';
      if (!title || title.length > 120) {
        return NextResponse.json(
          { error: `عنوان ردیف شماره ${i + 1} نامعتبر است.` },
          { status: 400 }
        );
      }

      if (!isValidExpenseCategory(item.category)) {
        return NextResponse.json(
          { error: `دسته‌بندی ردیف شماره ${i + 1} نامعتبر است.` },
          { status: 400 }
        );
      }

      const amount = Number(item.amount_irt);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000_000) {
        return NextResponse.json(
          { error: `مبلغ ردیف شماره ${i + 1} باید بزرگ‌تر از صفر باشد.` },
          { status: 400 }
        );
      }

      const expenseDate =
        typeof item.expense_date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(item.expense_date.slice(0, 10))
          ? item.expense_date.slice(0, 10)
          : fallbackDate;

      let accountId: number | null = null;
      if (
        item.account_id !== undefined &&
        item.account_id !== null &&
        item.account_id !== ''
      ) {
        const parsedId = Number(item.account_id);
        if (!Number.isInteger(parsedId) || parsedId <= 0) {
          return NextResponse.json(
            { error: `حساب بانکی ردیف شماره ${i + 1} نامعتبر است.` },
            { status: 400 }
          );
        }
        if (!verifiedAccounts.has(parsedId)) {
          const exists = Boolean(getBankAccountById(parsedId));
          verifiedAccounts.set(parsedId, exists);
        }
        if (!verifiedAccounts.get(parsedId)) {
          return NextResponse.json(
            { error: `حساب بانکی انتخاب‌شده در ردیف ${i + 1} یافت نشد.` },
            { status: 404 }
          );
        }
        accountId = parsedId;
      }

      const notes =
        typeof item.notes === 'string' && item.notes.trim().length > 0
          ? item.notes.trim().slice(0, 400)
          : null;

      validatedItems.push({
        title,
        category: item.category,
        amount_irt: Math.round(amount),
        expense_date: expenseDate,
        account_id: accountId,
        notes,
      });
    }

    const created = createBulkExpenseRecords(validatedItems);
    const activeMonth =
      typeof body.active_month === 'string' ? body.active_month : null;
    const overview = getExpensesOverview(activeMonth);

    return NextResponse.json(
      {
        imported_count: created.length,
        overview,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Expenses bulk POST error:', error);
    return NextResponse.json(
      { error: 'خطا در ثبت گروهی هزینه‌ها' },
      { status: 500 }
    );
  }
}
