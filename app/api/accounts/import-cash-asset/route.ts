import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  convertCashAssetToBankAccount,
  getBankAccountsOverview,
} from '@/server/accounts-service';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      asset_id?: unknown;
    };

    const assetId = Number(body.asset_id);
    if (!Number.isInteger(assetId) || assetId <= 0) {
      return NextResponse.json(
        { error: 'شناسه دارایی نقدی نامعتبر است.' },
        { status: 400 }
      );
    }

    const account = convertCashAssetToBankAccount(assetId);
    return NextResponse.json(
      {
        account,
        accounts_overview: getBankAccountsOverview(),
      },
      { status: 201 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'خطا در تبدیل دارایی نقدی به حساب بانکی';
    const isClientError =
      message.includes('یافت نشد') || message.includes('فقط دارایی‌های نقدی');
    if (!isClientError) {
      console.error('Import cash asset POST error:', error);
    }
    return NextResponse.json(
      { error: isClientError ? message : 'خطا در تبدیل دارایی نقدی به حساب بانکی' },
      { status: isClientError ? 400 : 500 }
    );
  }
}
