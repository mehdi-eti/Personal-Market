import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  deletePersonalDebt,
  isValidPersonalDebtDirection,
  updatePersonalDebt,
} from '@/server/debts-service';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { id: rawId } = await context.params;
    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: 'شناسه نامعتبر است.' }, { status: 400 });
    }

    const body = (await req.json()) as {
      direction?: unknown;
      counterparty?: unknown;
      title?: unknown;
      original_amount_irt?: unknown;
      debt_date?: unknown;
      due_date?: unknown;
      notes?: unknown;
    };

    if (
      body.direction !== undefined &&
      !isValidPersonalDebtDirection(body.direction)
    ) {
      return NextResponse.json(
        { error: 'نوع رکورد (طلب یا بدهی) نامعتبر است.' },
        { status: 400 }
      );
    }

    let counterparty: string | undefined;
    if (body.counterparty !== undefined) {
      if (typeof body.counterparty !== 'string' || !body.counterparty.trim()) {
        return NextResponse.json(
          { error: 'نام طرف حساب نمی‌تواند خالی باشد.' },
          { status: 400 }
        );
      }
      counterparty = body.counterparty.trim();
    }

    let title: string | undefined;
    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim()) {
        return NextResponse.json(
          { error: 'موضوع نمی‌تواند خالی باشد.' },
          { status: 400 }
        );
      }
      title = body.title.trim();
    }

    let originalAmount: number | undefined;
    if (body.original_amount_irt !== undefined) {
      const parsed = Number(body.original_amount_irt);
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 1_000_000_000_000) {
        return NextResponse.json(
          { error: 'مبلغ کل نامعتبر است.' },
          { status: 400 }
        );
      }
      originalAmount = parsed;
    }

    let debtDate: string | undefined;
    if (body.debt_date !== undefined) {
      if (
        typeof body.debt_date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(body.debt_date.slice(0, 10))
      ) {
        return NextResponse.json(
          { error: 'تاریخ ایجاد نامعتبر است.' },
          { status: 400 }
        );
      }
      debtDate = body.debt_date.slice(0, 10);
    }

    let dueDate: string | null | undefined;
    if (body.due_date !== undefined) {
      if (body.due_date === null || body.due_date === '') {
        dueDate = null;
      } else if (
        typeof body.due_date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(body.due_date.slice(0, 10))
      ) {
        dueDate = body.due_date.slice(0, 10);
      } else {
        return NextResponse.json(
          { error: 'تاریخ سررسید نامعتبر است.' },
          { status: 400 }
        );
      }
    }

    const result = updatePersonalDebt(id, {
      ...(body.direction !== undefined ? { direction: body.direction } : {}),
      ...(counterparty !== undefined ? { counterparty } : {}),
      ...(title !== undefined ? { title } : {}),
      ...(originalAmount !== undefined ? { original_amount_irt: originalAmount } : {}),
      ...(debtDate !== undefined ? { debt_date: debtDate } : {}),
      ...(dueDate !== undefined ? { due_date: dueDate } : {}),
      ...(body.notes !== undefined
        ? { notes: typeof body.notes === 'string' ? body.notes : null }
        : {}),
    });

    if ('error' in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }
    return NextResponse.json(result.overview);
  } catch (error) {
    console.error('Personal debt PATCH error:', error);
    return NextResponse.json(
      { error: 'خطا در ویرایش رکورد طلب یا بدهی' },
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
    const { id: rawId } = await context.params;
    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: 'شناسه نامعتبر است.' }, { status: 400 });
    }

    const result = deletePersonalDebt(id);
    if ('error' in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }
    return NextResponse.json(result.overview);
  } catch (error) {
    console.error('Personal debt DELETE error:', error);
    return NextResponse.json(
      { error: 'خطا در حذف رکورد طلب یا بدهی' },
      { status: 500 }
    );
  }
}
