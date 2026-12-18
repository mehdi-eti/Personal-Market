import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getPnlReport } from '@/server/portfolio-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const compareDateParam = req.nextUrl.searchParams.get('compareDate');
    const compareDate =
      compareDateParam && /^\d{4}-\d{2}-\d{2}$/.test(compareDateParam)
        ? compareDateParam
        : null;

    const report = getPnlReport(compareDate);
    return NextResponse.json(report);
  } catch (error) {
    console.error('Pnl report GET error:', error);
    return NextResponse.json(
      { error: 'خطا در تهیه گزارش سود و زیان' },
      { status: 500 }
    );
  }
}
