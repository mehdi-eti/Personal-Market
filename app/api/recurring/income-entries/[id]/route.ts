import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { deleteRecurringIncomeEntry } from '@/server/recurring-service';
import { getMonthlySalaryOverview } from '@/server/salary-service';

export const dynamic = 'force-dynamic';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    if (!id || id.length > 80) {
      return NextResponse.json({ error: 'شناسه درآمد نامعتبر است.' }, { status: 400 });
    }

    const deleted = deleteRecurringIncomeEntry(id);
    if (!deleted) {
      return NextResponse.json({ error: 'رکورد درآمد یافت نشد.' }, { status: 404 });
    }

    return NextResponse.json(getMonthlySalaryOverview());
  } catch (error) {
    console.error('Recurring income entry DELETE error:', error);
    return NextResponse.json(
      { error: 'خطا در حذف رکورد درآمد تکرارشونده' },
      { status: 500 }
    );
  }
}
