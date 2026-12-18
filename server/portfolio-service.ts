import { getDb } from '@/lib/db';
import { diffDaysFromToday, getTehranIsoDate } from '@/lib/jalali';
import {
  getTotalActiveBankBalanceIrt,
  listBankAccounts,
} from '@/server/accounts-service';
import { getInstallmentSchedulesMap } from '@/server/installment-schedules';
import {
  getDuePersonalDebtAlerts,
  getPersonalDebtTotals,
} from '@/server/debts-service';
import { getDueRecurringAlerts } from '@/server/recurring-service';
import { getMonthlySalaryOverview } from '@/server/salary-service';
import type {
  AssetCategory,
  AssetSale,
  AssetWithValuation,
  CheckItem,
  DueAlertItem,
  FinancialSummary,
  Installment,
  LatestCategoryPrice,
  PnlCompareItem,
  PnlReportResponse,
  PortfolioCompositionItem,
  PortfolioTrendPoint,
  PriceHistoryEntry,
} from '@/types/finance';

export function getLatestCategoryPrices(): LatestCategoryPrice[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
         ac.*,
         ph.price_irt AS latest_price_irt,
         ph.price_usd AS latest_price_usd,
         ph.source AS price_source,
         ph.recorded_at AS price_recorded_at
       FROM asset_categories ac
       LEFT JOIN price_history ph ON ph.id = (
         SELECT id FROM price_history
         WHERE category_id = ac.id
         ORDER BY recorded_at DESC, id DESC
         LIMIT 1
       )
       ORDER BY ac.is_default DESC, ac.market ASC, ac.id ASC`
    )
    .all() as LatestCategoryPrice[];
  return rows;
}

export function getUsdToIrtRate(): number | null {
  const prices = getLatestCategoryPrices();
  const usdCat = prices.find((p) => p.slug === 'usd_irr');
  if (usdCat?.latest_price_irt && usdCat.latest_price_irt > 0) {
    return usdCat.latest_price_irt;
  }
  const usdtCat = prices.find((p) => p.slug === 'usdt');
  if (usdtCat?.latest_price_irt && usdtCat.latest_price_irt > 0) {
    return usdtCat.latest_price_irt;
  }
  return null;
}

export function getAssetsWithValuation(): AssetWithValuation[] {
  const db = getDb();
  const usdRate = getUsdToIrtRate();

  const rawAssets = db
    .prepare(
      `SELECT
         a.*,
         ac.name AS category_name,
         ac.slug AS category_slug,
         ac.market AS market,
         ac.unit AS unit,
         ac.quote_currency AS quote_currency,
         COALESCE((SELECT SUM(s.sold_quantity) FROM asset_sales s WHERE s.asset_id = a.id), 0) AS sold_quantity,
         ph.price_irt AS current_unit_price_irt,
         ph.price_usd AS current_unit_price_usd,
         ph.recorded_at AS price_recorded_at,
         ph.source AS price_source
       FROM assets a
       JOIN asset_categories ac ON ac.id = a.category_id
       LEFT JOIN price_history ph ON ph.id = (
         SELECT id FROM price_history
         WHERE category_id = ac.id
         ORDER BY recorded_at DESC, id DESC
         LIMIT 1
       )
       ORDER BY a.buy_date DESC, a.id DESC`
    )
    .all() as Array<{
      id: number;
      category_id: number;
      category_name: string;
      category_slug: string;
      market: 'iran' | 'global' | 'crypto';
      unit: string;
      quote_currency: 'IRT' | 'USD';
      title: string;
      quantity: number;
      sold_quantity: number;
      buy_price_per_unit: number;
      buy_currency: 'IRT' | 'USD';
      buy_date: string;
      notes: string | null;
      status: 'active' | 'partial_sold' | 'sold';
      created_at: string;
      updated_at: string;
      current_unit_price_irt: number | null;
      current_unit_price_usd: number | null;
      price_recorded_at: string | null;
      price_source: string | null;
    }>;

  const salesRows = db
    .prepare('SELECT * FROM asset_sales ORDER BY sell_date DESC, id DESC')
    .all() as AssetSale[];

  const salesByAsset = new Map<number, AssetSale[]>();
  for (const s of salesRows) {
    const arr = salesByAsset.get(s.asset_id) ?? [];
    arr.push(s);
    salesByAsset.set(s.asset_id, arr);
  }

  return rawAssets.map((a) => {
    const remaining = Math.max(0, Number((a.quantity - a.sold_quantity).toFixed(8)));
    const isCash = a.category_slug === 'cash_irt';
    const effectiveUnitPriceIrt = isCash ? 1 : a.current_unit_price_irt;
    const effectivePriceSource = isCash ? 'fixed-par' : a.price_source;

    const buyUnitIrt = isCash
      ? 1
      : a.buy_currency === 'USD'
      ? usdRate
        ? a.buy_price_per_unit * usdRate
        : 0
      : a.buy_price_per_unit;

    const costBasisIrt = Math.round(remaining * buyUnitIrt);
    const currentValueIrt =
      effectiveUnitPriceIrt !== null
        ? Math.round(remaining * effectiveUnitPriceIrt)
        : null;

    const unrealizedPnlIrt =
      currentValueIrt !== null ? currentValueIrt - costBasisIrt : null;
    const unrealizedPnlPercent =
      unrealizedPnlIrt !== null && costBasisIrt > 0
        ? Number(((unrealizedPnlIrt / costBasisIrt) * 100).toFixed(2))
        : null;

    const assetSales = salesByAsset.get(a.id) ?? [];
    let realizedPnlIrt = 0;
    for (const s of assetSales) {
      const sellUnitIrt = isCash
        ? 1
        : s.sell_currency === 'USD'
        ? usdRate
          ? s.sell_price_per_unit * usdRate
          : 0
        : s.sell_price_per_unit;
      realizedPnlIrt += Math.round((sellUnitIrt - buyUnitIrt) * s.sold_quantity);
    }

    return {
      ...a,
      current_unit_price_irt: effectiveUnitPriceIrt,
      price_source: effectivePriceSource,
      remaining_quantity: remaining,
      cost_basis_irt: costBasisIrt,
      current_value_irt: currentValueIrt,
      unrealized_pnl_irt: unrealizedPnlIrt,
      unrealized_pnl_percent: unrealizedPnlPercent,
      realized_pnl_irt: realizedPnlIrt,
    };
  });
}

export function getAssetSalesHistory(): AssetSale[] {
  const db = getDb();
  const usdRate = getUsdToIrtRate();

  const rows = db
    .prepare(
      `SELECT
         s.*,
         a.title AS asset_title,
         a.buy_price_per_unit,
         a.buy_currency,
         ac.name AS category_name,
         ac.unit AS unit
       FROM asset_sales s
       JOIN assets a ON a.id = s.asset_id
       JOIN asset_categories ac ON ac.id = a.category_id
       ORDER BY s.sell_date DESC, s.id DESC`
    )
    .all() as Array<
      AssetSale & {
        buy_price_per_unit: number;
        buy_currency: 'IRT' | 'USD';
      }
    >;

  return rows.map((row) => {
    const buyIrt =
      row.buy_currency === 'USD'
        ? usdRate
          ? row.buy_price_per_unit * usdRate
          : 0
        : row.buy_price_per_unit;
    const sellIrt =
      row.sell_currency === 'USD'
        ? usdRate
          ? row.sell_price_per_unit * usdRate
          : 0
        : row.sell_price_per_unit;
    return {
      ...row,
      realized_pnl_irt: Math.round((sellIrt - buyIrt) * row.sold_quantity),
    };
  });
}

export function getInstallments(): Installment[] {
  const db = getDb();
  const schedules = getInstallmentSchedulesMap();
  const rows = db
    .prepare(
      `SELECT * FROM installments
       ORDER BY CASE WHEN status = 'active' THEN 0 ELSE 1 END, next_due_date ASC, id DESC`
    )
    .all() as Array<
      Omit<
        Installment,
        'remaining_count' | 'remaining_debt_irt' | 'days_until_due' | 'schedule_mode' | 'jalali_day'
      >
    >;

  return rows.map((r) => {
    const remainingCount = Math.max(0, r.total_count - r.paid_count);
    const sched = schedules[String(r.id)];
    return {
      ...r,
      schedule_mode: sched?.schedule_mode ?? 'fixed_days',
      jalali_day: sched?.schedule_mode === 'jalali_monthly' ? sched.jalali_day : null,
      remaining_count: remainingCount,
      remaining_debt_irt: Math.round(remainingCount * r.amount_per_installment),
      days_until_due: diffDaysFromToday(r.next_due_date),
    };
  });
}

export function getChecks(): CheckItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM checks
       ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, due_date ASC, id DESC`
    )
    .all() as Array<Omit<CheckItem, 'days_until_due'>>;

  return rows.map((r) => ({
    ...r,
    days_until_due: diffDaysFromToday(r.due_date),
  }));
}

export function getDueAlerts(windowDays = 7): DueAlertItem[] {
  const installments = getInstallments();
  const checks = getChecks();
  const alerts: DueAlertItem[] = [];

  for (const inst of installments) {
    if (inst.status === 'active' && inst.remaining_count > 0 && inst.days_until_due <= windowDays) {
      alerts.push({
        kind: 'installment',
        id: inst.id,
        title: inst.title,
        amount: inst.amount_per_installment,
        due_date: inst.next_due_date,
        days_until_due: inst.days_until_due,
        subtitle: `قسط ${inst.paid_count + 1} از ${inst.total_count}`,
      });
    }
  }

  for (const chk of checks) {
    if (chk.status === 'pending' && chk.days_until_due <= windowDays) {
      alerts.push({
        kind: chk.direction === 'payable' ? 'check_payable' : 'check_receivable',
        id: chk.id,
        title: chk.direction === 'payable' ? `چک پرداختی به ${chk.counterparty}` : `چک دریافتی از ${chk.counterparty}`,
        amount: chk.amount,
        due_date: chk.due_date,
        days_until_due: chk.days_until_due,
        subtitle: chk.check_number ? `شماره چک ${chk.check_number}` : 'چک در انتظار',
      });
    }
  }

  for (const rAlert of getDueRecurringAlerts(windowDays)) {
    alerts.push(rAlert);
  }

  for (const debtAlert of getDuePersonalDebtAlerts(windowDays)) {
    alerts.push(debtAlert);
  }

  return alerts.sort((a, b) => a.days_until_due - b.days_until_due);
}

export function getFinancialSummary(): FinancialSummary {
  const assets = getAssetsWithValuation();
  const installments = getInstallments();
  const checks = getChecks();

  let totalAssetsValue = 0;
  let totalCostBasis = 0;
  let totalRealizedPnl = 0;
  let unpricedAssetsCount = 0;

  for (const a of assets) {
    totalRealizedPnl += a.realized_pnl_irt;
    if (a.remaining_quantity > 0) {
      totalCostBasis += a.cost_basis_irt;
      if (a.current_value_irt !== null) {
        totalAssetsValue += a.current_value_irt;
      } else {
        // Fallback to cost basis when unpriced so net worth isn't artificially zeroed, and flag count
        totalAssetsValue += a.cost_basis_irt;
        unpricedAssetsCount += 1;
      }
    }
  }

  const totalBankBalance = getTotalActiveBankBalanceIrt();
  const totalUnrealizedPnl = totalAssetsValue - totalCostBasis;
  const totalUnrealizedPnlPercent =
    totalCostBasis > 0
      ? Number(((totalUnrealizedPnl / totalCostBasis) * 100).toFixed(2))
      : 0;

  const combinedAssetsValue = totalAssetsValue + totalBankBalance;
  const combinedCostBasis = totalCostBasis + totalBankBalance;

  const totalInstallmentsDebt = installments
    .filter((i) => i.status === 'active')
    .reduce((acc, i) => acc + i.remaining_debt_irt, 0);

  const totalPayableChecks = checks
    .filter((c) => c.direction === 'payable' && c.status === 'pending')
    .reduce((acc, c) => acc + c.amount, 0);

  const totalReceivableChecks = checks
    .filter((c) => c.direction === 'receivable' && c.status === 'pending')
    .reduce((acc, c) => acc + c.amount, 0);

  const { totalReceivableRemainingIrt, totalPayableRemainingIrt } =
    getPersonalDebtTotals();

  const totalLiabilities =
    totalInstallmentsDebt + totalPayableChecks + totalPayableRemainingIrt;
  const netWorth =
    combinedAssetsValue +
    totalReceivableChecks +
    totalReceivableRemainingIrt -
    totalLiabilities;

  return {
    total_assets_value_irt: Math.round(combinedAssetsValue),
    total_bank_balance_irt: Math.round(totalBankBalance),
    total_cost_basis_irt: Math.round(combinedCostBasis),
    total_unrealized_pnl_irt: Math.round(totalUnrealizedPnl),
    total_unrealized_pnl_percent: totalUnrealizedPnlPercent,
    total_realized_pnl_irt: Math.round(totalRealizedPnl),
    total_installments_debt_irt: Math.round(totalInstallmentsDebt),
    total_payable_checks_irt: Math.round(totalPayableChecks),
    total_receivable_checks_irt: Math.round(totalReceivableChecks),
    total_personal_payable_irt: Math.round(totalPayableRemainingIrt),
    total_personal_receivable_irt: Math.round(totalReceivableRemainingIrt),
    total_liabilities_irt: Math.round(totalLiabilities),
    net_worth_irt: Math.round(netWorth),
    unpriced_assets_count: unpricedAssetsCount,
  };
}

export function getPnlReport(compareDate: string | null): PnlReportResponse {
  const db = getDb();
  const summary = getFinancialSummary();
  const assets = getAssetsWithValuation();

  const compareItems: PnlCompareItem[] = [];
  let compareTotalIrt = 0;
  let currentTotalComparedIrt = 0;
  let hasAnyComparison = false;

  const getHistoricalPriceStmt = db.prepare(`
    SELECT price_irt, recorded_at
    FROM price_history
    WHERE category_id = ? AND recorded_date <= ?
    ORDER BY recorded_date DESC, recorded_at DESC, id DESC
    LIMIT 1
  `);

  for (const a of assets) {
    if (a.remaining_quantity <= 0) continue;

    let compareUnitPrice: number | null = null;
    let compareRecordedAt: string | null = null;
    let compareValueIrt: number | null = null;
    let diffVsCompare: number | null = null;
    let diffVsComparePct: number | null = null;

    if (compareDate) {
      if (a.category_slug === 'cash_irt') {
        compareUnitPrice = 1;
        compareValueIrt = Math.round(a.remaining_quantity);
        if (a.current_value_irt !== null) {
          hasAnyComparison = true;
          currentTotalComparedIrt += a.current_value_irt;
          compareTotalIrt += compareValueIrt;
          diffVsCompare = a.current_value_irt - compareValueIrt;
          diffVsComparePct = 0;
        }
      } else {
        const row = getHistoricalPriceStmt.get(a.category_id, compareDate) as
          | { price_irt: number; recorded_at: string }
          | undefined;
        if (row) {
          compareUnitPrice = row.price_irt;
          compareRecordedAt = row.recorded_at;
          compareValueIrt = Math.round(a.remaining_quantity * row.price_irt);
          if (a.current_value_irt !== null) {
            hasAnyComparison = true;
            currentTotalComparedIrt += a.current_value_irt;
            compareTotalIrt += compareValueIrt;
            diffVsCompare = a.current_value_irt - compareValueIrt;
            diffVsComparePct =
              compareValueIrt > 0
                ? Number(((diffVsCompare / compareValueIrt) * 100).toFixed(2))
                : null;
          }
        }
      }
    }

    compareItems.push({
      asset_id: a.id,
      title: a.title,
      category_name: a.category_name,
      unit: a.unit,
      remaining_quantity: a.remaining_quantity,
      cost_basis_irt: a.cost_basis_irt,
      current_value_irt: a.current_value_irt,
      compare_unit_price_irt: compareUnitPrice,
      compare_price_recorded_at: compareRecordedAt,
      compare_value_irt: compareValueIrt,
      diff_vs_compare_irt: diffVsCompare,
      diff_vs_compare_percent: diffVsComparePct,
      unrealized_pnl_irt: a.unrealized_pnl_irt,
      unrealized_pnl_percent: a.unrealized_pnl_percent,
    });
  }

  const compareTotals =
    compareDate && hasAnyComparison
      ? {
          current_total_irt: Math.round(currentTotalComparedIrt),
          compare_total_irt: Math.round(compareTotalIrt),
          diff_irt: Math.round(currentTotalComparedIrt - compareTotalIrt),
          diff_percent:
            compareTotalIrt > 0
              ? Number(
                  (
                    ((currentTotalComparedIrt - compareTotalIrt) / compareTotalIrt) *
                    100
                  ).toFixed(2)
                )
              : 0,
        }
      : null;

  const salaryOverview = getMonthlySalaryOverview();
  const todayIso = getTehranIsoDate();
  let comparePeriodDays: number | null = null;
  let comparePeriodSalaryIrt: number | null = null;

  if (compareDate) {
    const startMs = new Date(`${compareDate}T00:00:00Z`).getTime();
    const endMs = new Date(`${todayIso}T00:00:00Z`).getTime();
    comparePeriodDays = Math.max(0, Math.round((endMs - startMs) / 86_400_000));
    comparePeriodSalaryIrt =
      salaryOverview.active_salary_irt > 0 && comparePeriodDays > 0
        ? Math.round((salaryOverview.active_salary_irt / 30) * comparePeriodDays)
        : 0;
  }

  const portfolioTotalPnlIrt = Math.round(
    summary.total_unrealized_pnl_irt + summary.total_realized_pnl_irt
  );

  return {
    summary,
    assets,
    compare_date: compareDate,
    compare_items: compareItems,
    compare_totals: compareTotals,
    salary_impact: {
      is_configured: salaryOverview.is_configured,
      is_active: salaryOverview.config.is_active,
      title: salaryOverview.config.title,
      monthly_salary_irt: salaryOverview.active_salary_irt,
      pay_day: salaryOverview.config.pay_day,
      effective_from: salaryOverview.config.effective_from,
      monthly_installments_irt: salaryOverview.monthly_installments_irt,
      monthly_net_after_installments_irt: salaryOverview.monthly_surplus_irt,
      elapsed_months: salaryOverview.elapsed_months,
      accrued_salary_since_start_irt: salaryOverview.total_accrued_salary_irt,
      compare_period_days: comparePeriodDays,
      compare_period_salary_irt: comparePeriodSalaryIrt,
      portfolio_total_pnl_irt: portfolioTotalPnlIrt,
      combined_pnl_with_accrued_salary_irt:
        portfolioTotalPnlIrt + salaryOverview.total_accrued_salary_irt,
      combined_pnl_with_monthly_net_irt:
        portfolioTotalPnlIrt + salaryOverview.monthly_surplus_irt,
    },
  };
}

export function getPriceHistory(filters: {
  categoryId?: number;
  dateFrom?: string;
  dateTo?: string;
  hourFrom?: number;
  hourTo?: number;
  limit?: number;
}): PriceHistoryEntry[] {
  const db = getDb();
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (filters.categoryId) {
    clauses.push('ph.category_id = ?');
    params.push(filters.categoryId);
  }
  if (filters.dateFrom) {
    clauses.push('ph.recorded_date >= ?');
    params.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    clauses.push('ph.recorded_date <= ?');
    params.push(filters.dateTo);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limit = filters.limit ?? 200;

  const rows = db
    .prepare(
      `SELECT
         ph.*,
         ac.name AS category_name,
         ac.slug AS category_slug,
         ac.market AS market,
         ac.unit AS unit
       FROM price_history ph
       JOIN asset_categories ac ON ac.id = ph.category_id
       ${whereSql}
       ORDER BY ph.recorded_at DESC, ph.id DESC
       LIMIT ?`
    )
    .all(...params, limit) as PriceHistoryEntry[];

  // Optional Tehran hour filtering (0..23)
  if (filters.hourFrom !== undefined || filters.hourTo !== undefined) {
    const hFrom = filters.hourFrom ?? 0;
    const hTo = filters.hourTo ?? 23;
    return rows.filter((r) => {
      const d = new Date(r.recorded_at);
      if (Number.isNaN(d.getTime())) return true;
      const hourStr = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Tehran',
        hour: '2-digit',
        hour12: false,
      }).format(d);
      const hr = Number(hourStr);
      return hr >= hFrom && hr <= hTo;
    });
  }

  return rows;
}

export function getPortfolioTrend(days = 30): PortfolioTrendPoint[] {
  const db = getDb();
  const assets = getAssetsWithValuation().filter((a) => a.remaining_quantity > 0);
  const totalBankBalance = getTotalActiveBankBalanceIrt();
  if (assets.length === 0 && totalBankBalance === 0) return [];

  const dates = db
    .prepare(
      `SELECT DISTINCT recorded_date
       FROM price_history
       ORDER BY recorded_date DESC
       LIMIT ?`
    )
    .all(days) as Array<{ recorded_date: string }>;

  if (dates.length === 0 || assets.length === 0) {
    const today = getTehranIsoDate();
    const total = assets.reduce(
      (sum, a) => sum + (a.current_value_irt ?? a.cost_basis_irt),
      0
    );
    return [{ date: today, total_value_irt: Math.round(total + totalBankBalance) }];
  }

  const orderedDates = dates.map((d) => d.recorded_date).reverse();
  const priceStmt = db.prepare(`
    SELECT price_irt
    FROM price_history
    WHERE category_id = ? AND recorded_date <= ?
    ORDER BY recorded_date DESC, recorded_at DESC, id DESC
    LIMIT 1
  `);

  return orderedDates.map((date) => {
    let dayTotal = 0;
    for (const a of assets) {
      if (a.buy_date > date) continue;
      if (a.category_slug === 'cash_irt') {
        dayTotal += a.remaining_quantity;
        continue;
      }
      const p = priceStmt.get(a.category_id, date) as { price_irt: number } | undefined;
      if (p) {
        dayTotal += a.remaining_quantity * p.price_irt;
      } else {
        dayTotal += a.cost_basis_irt;
      }
    }
    return {
      date,
      total_value_irt: Math.round(dayTotal + totalBankBalance),
    };
  });
}

export function getPriceSeriesByCategory(limitPerCategory = 250): Record<number, PriceHistoryEntry[]> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
         ph.*,
         ac.name AS category_name,
         ac.slug AS category_slug,
         ac.market AS market,
         ac.unit AS unit
       FROM price_history ph
       JOIN asset_categories ac ON ac.id = ph.category_id
       WHERE ac.slug != 'cash_irt'
       ORDER BY ph.recorded_at ASC, ph.id ASC`
    )
    .all() as PriceHistoryEntry[];

  const grouped: Record<number, PriceHistoryEntry[]> = {};
  for (const row of rows) {
    if (!grouped[row.category_id]) {
      grouped[row.category_id] = [];
    }
    grouped[row.category_id].push(row);
  }

  for (const key of Object.keys(grouped)) {
    const cid = Number(key);
    if (grouped[cid].length > limitPerCategory) {
      grouped[cid] = grouped[cid].slice(-limitPerCategory);
    }
  }

  return grouped;
}

export function getCategories(): AssetCategory[] {
  const db = getDb();
  return db
    .prepare('SELECT * FROM asset_categories ORDER BY is_default DESC, market ASC, id ASC')
    .all() as AssetCategory[];
}

const COMPOSITION_COLORS = [
  '#14b8a6',
  '#f59e0b',
  '#3b82f6',
  '#10b981',
  '#8b5cf6',
  '#06b6d4',
  '#ec4899',
  '#f97316',
  '#6366f1',
  '#64748b',
];

export function getPortfolioComposition(): PortfolioCompositionItem[] {
  const assets = getAssetsWithValuation().filter((a) => a.remaining_quantity > 0);
  const activeAccounts = listBankAccounts(true);
  const totalBankBalance = activeAccounts.reduce((s, a) => s + a.balance_irt, 0);

  if (assets.length === 0 && totalBankBalance <= 0) return [];

  const grouped = new Map<
    number,
    {
      category_id: number;
      category_name: string;
      category_slug: string;
      market: 'iran' | 'global' | 'crypto';
      value_irt: number;
      cost_basis_irt: number;
      assets_count: number;
    }
  >();

  for (const a of assets) {
    const effectiveVal = a.current_value_irt ?? a.cost_basis_irt;
    const prev = grouped.get(a.category_id);
    if (prev) {
      prev.value_irt += effectiveVal;
      prev.cost_basis_irt += a.cost_basis_irt;
      prev.assets_count += 1;
    } else {
      grouped.set(a.category_id, {
        category_id: a.category_id,
        category_name: a.category_name,
        category_slug: a.category_slug,
        market: a.market,
        value_irt: effectiveVal,
        cost_basis_irt: a.cost_basis_irt,
        assets_count: 1,
      });
    }
  }

  if (totalBankBalance > 0) {
    grouped.set(-1, {
      category_id: -1,
      category_name: 'حساب‌های بانکی متصل',
      category_slug: 'bank_accounts',
      market: 'iran',
      value_irt: totalBankBalance,
      cost_basis_irt: totalBankBalance,
      assets_count: activeAccounts.length,
    });
  }

  const items = Array.from(grouped.values()).sort(
    (a, b) => b.value_irt - a.value_irt
  );
  const grandTotal = items.reduce((sum, item) => sum + Math.max(0, item.value_irt), 0);

  return items.map((item, idx) => ({
    ...item,
    value_irt: Math.round(item.value_irt),
    cost_basis_irt: Math.round(item.cost_basis_irt),
    percent:
      grandTotal > 0
        ? Number(((Math.max(0, item.value_irt) / grandTotal) * 100).toFixed(1))
        : 0,
    color: COMPOSITION_COLORS[idx % COMPOSITION_COLORS.length],
  }));
}
