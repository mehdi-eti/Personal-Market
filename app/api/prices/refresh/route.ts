import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  refreshAllMarketPrices,
  resetAndBackfillTgjuHistory,
} from '@/server/price-fetcher';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    let mode = 'live';
    try {
      const body = (await req.json()) as { mode?: string };
      if (body?.mode) mode = body.mode;
    } catch {
      // Empty body defaults to live refresh
    }

    const result =
      mode === 'backfill_3m'
        ? await resetAndBackfillTgjuHistory(3)
        : await refreshAllMarketPrices(false);

    return NextResponse.json(result);
  } catch (error) {
    console.error('Price refresh POST error:', error);
    return NextResponse.json(
      {
        success: false,
        updated_count: 0,
        warnings: ['خطای غیرمنتظره در دریافت قیمت‌های بازار. آخرین قیمت‌های ذخیره شده حفظ شدند.'],
      },
      { status: 200 }
    );
  }
}
