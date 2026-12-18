import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { ensurePeriodicAutoBackup } from '@/server/backup-service';
import { getDueAlerts } from '@/server/portfolio-service';
import { processDueRecurringTransactions } from '@/server/recurring-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    processDueRecurringTransactions();
    try {
      ensurePeriodicAutoBackup();
    } catch {
      // Never fail notifications check on backup hook
    }

    const rawDays = Number(req.nextUrl.searchParams.get('windowDays') ?? '3');
    const windowDays =
      Number.isInteger(rawDays) && rawDays >= 1 && rawDays <= 14 ? rawDays : 3;

    const items = getDueAlerts(windowDays);

    return NextResponse.json({
      window_days: windowDays,
      window_hours: windowDays * 24,
      total_count: items.length,
      items,
    });
  } catch (error) {
    console.error('Due notifications GET error:', error);
    return NextResponse.json(
      { error: 'خطا در بررسی سررسیدهای ۷۲ ساعت آینده' },
      { status: 500 }
    );
  }
}
