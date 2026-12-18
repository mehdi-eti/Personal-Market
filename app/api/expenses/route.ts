import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getTehranIsoDate, isoDateToJalali } from '@/lib/jalali';
import { getBankAccountById } from '@/server/accounts-service';
import {
  createExpenseRecord,
  EXPENSE_CATEGORIES,
  getExpensesOverview,
  isValidExpenseCategory,
  saveExpenseBudgetConfig,
} from '@/server/expenses-service';
import {
  createRecurringRuleFromExistingExpense,
  isValidRecurringMode,
  processDueRecurringTransactions,
} from '@/server/recurring-service';
import type { ExpenseCategoryKey } from '@/types/finance';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    processDueRecurringTransactions();
    const month = req.nextUrl.searchParams.get('month');
    const overview = getExpensesOverview(month);
    return NextResponse.json(overview);
  } catch (error) {
    console.error('Expenses GET error:', error);
    return NextResponse.json(
      { error: 'خطا در دریافت اطلاعات هزینه‌ها و بودجه ماهانه' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      title?: unknown;
      category?: unknown;
      amount_irt?: unknown;
      expense_date?: unknown;
      account_id?: unknown;
      notes?: unknown;
      active_month?: unknown;
      recurring?: {
        enabled?: unknown;
        mode?: unknown;
        jalali_day?: unknown;
      };
    };

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const amount = Number(body.amount_irt);
    const expenseDate =
      typeof body.expense_date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(body.expense_date.slice(0, 10))
        ? body.expense_date.slice(0, 10)
        : getTehranIsoDate();
    const notes = typeof body.notes === 'string' ? body.notes : null;

    if (!title || title.length > 120) {
      return NextResponse.json(
        { error: 'عنوان هزینه را به‌صورت معتبر (حداکثر ۱۲۰ کاراکتر) وارد کنید.' },
        { status: 400 }
      );
    }
    if (!isValidExpenseCategory(body.category)) {
      return NextResponse.json(
        { error: 'دسته‌بندی هزینه نامعتبر است.' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000_000) {
      return NextResponse.json(
        { error: 'مبلغ هزینه باید بزرگ‌تر از صفر باشد.' },
        { status: 400 }
      );
    }

    const wantsRecurring = body.recurring?.enabled === true;
    const recurringMode =
      wantsRecurring && isValidRecurringMode(body.recurring?.mode)
        ? body.recurring.mode
        : 'reminder';
    const defaultDay = isoDateToJalali(expenseDate).jd;
    const recurringDayRaw =
      body.recurring?.jalali_day !== undefined
        ? Number(body.recurring.jalali_day)
        : defaultDay;
    const recurringDay =
      Number.isInteger(recurringDayRaw) &&
      recurringDayRaw >= 1 &&
      recurringDayRaw <= 31
        ? recurringDayRaw
        : defaultDay;

    let accountId: number | null = null;
    if (body.account_id !== undefined && body.account_id !== null && body.account_id !== '') {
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
      accountId = parsedAccountId;
    }

    const createdExpense = createExpenseRecord({
      title,
      category: body.category,
      amount_irt: amount,
      expense_date: expenseDate,
      account_id: accountId,
      notes,
    });

    if (wantsRecurring) {
      createRecurringRuleFromExistingExpense({
        expense_id: createdExpense.id,
        title,
        category: body.category,
        amount_irt: amount,
        expense_date: expenseDate,
        mode: recurringMode,
        jalali_day: recurringDay,
        account_id: accountId,
        notes,
      });
    }

    const activeMonth =
      typeof body.active_month === 'string' ? body.active_month : null;
    const overview = getExpensesOverview(activeMonth);
    return NextResponse.json(overview, { status: 201 });
  } catch (error) {
    console.error('Expenses POST error:', error);
    return NextResponse.json(
      { error: 'خطا در ثبت هزینه جدید' },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      overall_monthly_budget_irt?: unknown;
      category_budgets?: Record<string, unknown>;
      active_month?: unknown;
    };

    const overall = Number(body.overall_monthly_budget_irt ?? 0);
    if (!Number.isFinite(overall) || overall < 0 || overall > 1_000_000_000_000) {
      return NextResponse.json(
        { error: 'سقف بودجه ماهانه نامعتبر است.' },
        { status: 400 }
      );
    }

    const catBudgets: Partial<Record<ExpenseCategoryKey, number>> = {};
    if (body.category_budgets && typeof body.category_budgets === 'object') {
      for (const cat of EXPENSE_CATEGORIES) {
        const val = Number(body.category_budgets[cat.key] ?? 0);
        if (!Number.isFinite(val) || val < 0 || val > 1_000_000_000_000) {
          return NextResponse.json(
            { error: `مبلغ بودجه دسته «${cat.label}» نامعتبر است.` },
            { status: 400 }
          );
        }
        catBudgets[cat.key] = val;
      }
    }

    saveExpenseBudgetConfig({
      overall_monthly_budget_irt: overall,
      category_budgets: catBudgets,
    });

    const activeMonth =
      typeof body.active_month === 'string' ? body.active_month : null;
    const overview = getExpensesOverview(activeMonth);
    return NextResponse.json(overview);
  } catch (error) {
    console.error('Expenses budget PUT error:', error);
    return NextResponse.json(
      { error: 'خطا در ذخیره‌سازی بودجه ماهانه' },
      { status: 500 }
    );
  }
}
