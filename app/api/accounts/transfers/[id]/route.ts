import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  deleteBankTransfer,
  getBankAccountsOverview,
} from '@/server/accounts-service';

export const dynamic = 'force-dynamic';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const transferId = Number(id);
    if (!Number.isInteger(transferId) || transferId <= 0) {
      return NextResponse.json({ error: 'شناسه انتقال نامعتبر است.' }, { status: 400 });
    }

    const deleted = deleteBankTransfer(transferId);
    if (!deleted) {
      return NextResponse.json({ error: 'رکورد انتقال یافت نشد.' }, { status: 404 });
    }

    return NextResponse.json({ overview: getBankAccountsOverview() });
  } catch (error) {
    console.error('Bank transfer DELETE error:', error);
    return NextResponse.json(
      { error: 'خطا در لغو و بازگردانی انتقال' },
      { status: 500 }
    );
  }
}
