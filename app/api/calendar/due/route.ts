import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getMonthlyDueCalendar } from '@/server/calendar-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const jyParam = req.nextUrl.searchParams.get('jy');
    const jmParam = req.nextUrl.searchParams.get('jm');

    const jy = jyParam !== null ? Number(jyParam) : undefined;
    const jm = jmParam !== null ? Number(jmParam) : undefined;

    if (
      jy !== undefined &&
      (!Number.isInteger(jy) || jy < 1350 || jy > 1500)
    ) {
      return NextResponse.json(
        { error: 'سال شمسی نامعتبر است.' },
        { status: 400 }
      );
    }

    if (jm !== undefined && (!Number.isInteger(jm) || jm < 1 || jm > 12)) {
      return NextResponse.json(
        { error: 'ماه شمسی باید بین ۱ تا ۱۲ باشد.' },
        { status: 400 }
      );
    }

    const calendar = getMonthlyDueCalendar(jy, jm);
    return NextResponse.json(calendar);
  } catch (error) {
    console.error('Calendar due GET error:', error);
    return NextResponse.json(
      { error: 'خطا در دریافت تقویم سررسیدهای ماهانه' },
      { status: 500 }
    );
  }
}
