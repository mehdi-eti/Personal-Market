import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getExpensesOverview } from '@/server/expenses-service';
import {
  getDueAlerts,
  getFinancialSummary,
  getLatestCategoryPrices,
  getPortfolioComposition,
  getPortfolioTrend,
} from '@/server/portfolio-service';
import { ensurePeriodicAutoBackup } from '@/server/backup-service';
import { getMonthlyDueCalendar } from '@/server/calendar-service';
import { ensureDailyAutoFetch, getPriceSyncMeta } from '@/server/price-fetcher';
import { processDueRecurringTransactions } from '@/server/recurring-service';
import { getMonthlySalaryOverview } from '@/server/salary-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    let autoRefreshResult = null;
    try {
      autoRefreshResult = await ensureDailyAutoFetch();
    } catch {
      // Never crash dashboard if external market source is unreachable
    }

    try {
      processDueRecurringTransactions();
    } catch {
      // Never block dashboard render on recurring processing edge case
    }

    try {
      ensurePeriodicAutoBackup();
    } catch {
      // Never block dashboard render on auto-backup check
    }

    const summary = getFinancialSummary();
    const dueAlerts = getDueAlerts(7);
    const latestPrices = getLatestCategoryPrices();
    const trend = getPortfolioTrend(30);
    const composition = getPortfolioComposition();
    const syncMeta = getPriceSyncMeta();
    const salaryOverview = getMonthlySalaryOverview();
    const expensesOverview = getExpensesOverview();
    const calendar = getMonthlyDueCalendar();

    return NextResponse.json({
      summary,
      due_alerts: dueAlerts,
      calendar,
      latest_prices: latestPrices,
      trend,
      composition,
      sync_meta: syncMeta,
      salary_overview: salaryOverview,
      expenses_summary: {
        month_key: expensesOverview.month_key,
        month_label: expensesOverview.month_label,
        total_spent_irt: expensesOverview.total_spent_irt,
        total_budget_irt: expensesOverview.total_budget_irt,
        budget_used_percent: expensesOverview.budget_used_percent,
        remaining_free_cash_irt: expensesOverview.remaining_free_cash_irt,
      },
      auto_refresh_warnings: autoRefreshResult?.warnings ?? [],
    });
  } catch (error) {
    console.error('Dashboard GET error:', error);
    return NextResponse.json(
      { error: 'خطا در بارگذاری اطلاعات داشبورد' },
      { status: 500 }
    );
  }
}
