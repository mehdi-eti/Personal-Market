import { randomUUID } from 'crypto';
import { getDb } from '@/lib/db';
import { formatNumberFa } from '@/lib/jalali';
import { getAssetsWithValuation } from '@/server/portfolio-service';
import type {
  FinancialGoalConfig,
  FinancialGoalProgress,
  FinancialGoalsOverview,
  GoalAssetOption,
  GoalScope,
} from '@/types/finance';

export const FINANCIAL_GOALS_SETTING_KEY = 'asset_financial_goals';

export const GOAL_COLOR_PALETTE = [
  '#14b8a6', // teal
  '#10b981', // emerald
  '#3b82f6', // blue
  '#f59e0b', // amber
  '#8b5cf6', // violet
  '#ec4899', // pink
] as const;

export interface GoalUpsertInput {
  title: string;
  category_label?: string | null;
  scope: GoalScope;
  asset_id?: number | null;
  allocation_percent: number;
  target_amount_irt?: number;
  color?: string;
  notes?: string | null;
}

export class GoalValidationError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'GoalValidationError';
    this.statusCode = statusCode;
  }
}

function normalizeColor(color?: string): string {
  if (
    typeof color === 'string' &&
    (GOAL_COLOR_PALETTE as readonly string[]).includes(color)
  ) {
    return color;
  }
  return GOAL_COLOR_PALETTE[0];
}

function roundPercent(value: number): number {
  return Math.round(value * 100) / 100;
}

export function getStoredFinancialGoals(): FinancialGoalConfig[] {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(FINANCIAL_GOALS_SETTING_KEY) as { value: string } | undefined;

  if (!row) {
    return [];
  }

  try {
    const parsed = JSON.parse(row.value) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    const sanitized: FinancialGoalConfig[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const raw = item as Partial<FinancialGoalConfig>;
      const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
      const title =
        typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : '';
      const pct = Number(raw.allocation_percent);
      if (!id || !title || !Number.isFinite(pct) || pct <= 0 || pct > 100) {
        continue;
      }

      const scope: GoalScope =
        raw.scope === 'asset' &&
        typeof raw.asset_id === 'number' &&
        Number.isInteger(raw.asset_id) &&
        raw.asset_id > 0
          ? 'asset'
          : 'portfolio';

      const targetRaw = Number(raw.target_amount_irt);
      const targetAmount =
        Number.isFinite(targetRaw) && targetRaw >= 0 ? Math.round(targetRaw) : 0;

      sanitized.push({
        id,
        title: title.slice(0, 80),
        category_label:
          typeof raw.category_label === 'string' && raw.category_label.trim()
            ? raw.category_label.trim().slice(0, 50)
            : 'هدف مالی',
        scope,
        asset_id: scope === 'asset' ? (raw.asset_id as number) : null,
        allocation_percent: roundPercent(pct),
        target_amount_irt: targetAmount,
        color: normalizeColor(raw.color),
        notes:
          typeof raw.notes === 'string' && raw.notes.trim()
            ? raw.notes.trim().slice(0, 400)
            : null,
        created_at:
          typeof raw.created_at === 'string'
            ? raw.created_at
            : new Date().toISOString(),
        updated_at:
          typeof raw.updated_at === 'string'
            ? raw.updated_at
            : new Date().toISOString(),
      });
    }

    return sanitized;
  } catch {
    return [];
  }
}

function saveStoredFinancialGoals(goals: FinancialGoalConfig[]): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO app_settings (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(FINANCIAL_GOALS_SETTING_KEY, JSON.stringify(goals));
}

function validateGoalInput(
  input: GoalUpsertInput,
  existingGoals: FinancialGoalConfig[],
  excludeGoalId?: string
): {
  title: string;
  category_label: string;
  scope: GoalScope;
  asset_id: number | null;
  allocation_percent: number;
  target_amount_irt: number;
  color: string;
  notes: string | null;
} {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) {
    throw new GoalValidationError('عنوان هدف مالی الزامی است.');
  }

  const pct = roundPercent(Number(input.allocation_percent));
  if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
    throw new GoalValidationError('درصد تخصیص باید عددی بزرگ‌تر از ۰ و حداکثر ۱۰۰ باشد.');
  }

  const targetRaw =
    input.target_amount_irt === undefined || input.target_amount_irt === null
      ? 0
      : Number(input.target_amount_irt);
  if (!Number.isFinite(targetRaw) || targetRaw < 0) {
    throw new GoalValidationError('مبلغ هدف باید عددی غیرمنفی و معتبر باشد.');
  }

  const scope: GoalScope = input.scope === 'asset' ? 'asset' : 'portfolio';
  let assetId: number | null = null;

  const activeAssets = getAssetsWithValuation().filter(
    (a) => a.remaining_quantity > 0
  );

  if (scope === 'asset') {
    const parsedId = Number(input.asset_id);
    if (!Number.isInteger(parsedId) || parsedId <= 0) {
      throw new GoalValidationError('لطفاً یک دارایی معتبر برای تخصیص انتخاب کنید.');
    }
    const matchingAsset = activeAssets.find((a) => a.id === parsedId);
    if (!matchingAsset) {
      throw new GoalValidationError('دارایی انتخاب‌شده در میان دارایی‌های فعال یافت نشد.');
    }
    assetId = parsedId;
  }

  const peerGoals = existingGoals.filter((g) => {
    if (excludeGoalId && g.id === excludeGoalId) return false;
    if (scope === 'portfolio') return g.scope === 'portfolio';
    return g.scope === 'asset' && g.asset_id === assetId;
  });

  const usedPercent = roundPercent(
    peerGoals.reduce((sum, g) => sum + g.allocation_percent, 0)
  );
  const remainingPercent = roundPercent(Math.max(0, 100 - usedPercent));

  if (usedPercent + pct > 100.001) {
    const targetName =
      scope === 'portfolio'
        ? 'کل پرتفوی'
        : activeAssets.find((a) => a.id === assetId)?.title ?? 'این دارایی';
    throw new GoalValidationError(
      `مجموع درصد تخصیص برای «${targetName}» نمی‌تواند از ۱۰۰٪ بیشتر شود. سهم باقی‌مانده قابل تخصیص: ${formatNumberFa(remainingPercent, 2)}٪`
    );
  }

  return {
    title: title.slice(0, 80),
    category_label:
      typeof input.category_label === 'string' && input.category_label.trim()
        ? input.category_label.trim().slice(0, 50)
        : 'هدف مالی',
    scope,
    asset_id: assetId,
    allocation_percent: pct,
    target_amount_irt: Math.round(targetRaw),
    color: normalizeColor(input.color),
    notes:
      typeof input.notes === 'string' && input.notes.trim()
        ? input.notes.trim().slice(0, 400)
        : null,
  };
}

export function getFinancialGoalsOverview(): FinancialGoalsOverview {
  const storedGoals = getStoredFinancialGoals();
  const allAssets = getAssetsWithValuation();
  const activeAssets = allAssets.filter((a) => a.remaining_quantity > 0);

  const assetValueMap = new Map<number, { title: string; value: number }>();
  for (const asset of activeAssets) {
    const val = Math.max(0, asset.current_value_irt ?? asset.cost_basis_irt);
    assetValueMap.set(asset.id, { title: asset.title, value: val });
  }

  const allAssetNameMap = new Map<number, string>();
  for (const asset of allAssets) {
    allAssetNameMap.set(asset.id, asset.title);
  }

  const totalPortfolioValueIrt = activeAssets.reduce(
    (sum, asset) => sum + Math.max(0, asset.current_value_irt ?? asset.cost_basis_irt),
    0
  );

  const goalsWithProgress: FinancialGoalProgress[] = storedGoals.map((goal) => {
    const isAssetScope = goal.scope === 'asset' && goal.asset_id !== null;
    const activeAssetEntry =
      isAssetScope && goal.asset_id !== null
        ? assetValueMap.get(goal.asset_id)
        : undefined;

    const baseValueIrt = isAssetScope
      ? activeAssetEntry?.value ?? 0
      : totalPortfolioValueIrt;

    const allocatedAmountIrt = Math.round(
      baseValueIrt * (goal.allocation_percent / 100)
    );
    const hasTarget = goal.target_amount_irt > 0;

    const rawProgressPercent = hasTarget
      ? roundPercent((allocatedAmountIrt / goal.target_amount_irt) * 100)
      : goal.allocation_percent;

    const progressPercent = Math.min(100, Math.max(0, rawProgressPercent));
    const remainingToTargetIrt = hasTarget
      ? Math.max(0, goal.target_amount_irt - allocatedAmountIrt)
      : 0;
    const isCompleted = hasTarget ? allocatedAmountIrt >= goal.target_amount_irt : false;

    const assetTitle =
      isAssetScope && goal.asset_id !== null
        ? activeAssetEntry?.title ?? allAssetNameMap.get(goal.asset_id) ?? 'دارایی حذف‌شده'
        : null;

    return {
      ...goal,
      asset_title: assetTitle,
      asset_missing: isAssetScope && !activeAssetEntry,
      base_value_irt: baseValueIrt,
      allocated_amount_irt: allocatedAmountIrt,
      has_target: hasTarget,
      progress_percent: progressPercent,
      raw_progress_percent: rawProgressPercent,
      remaining_to_target_irt: remainingToTargetIrt,
      is_completed: isCompleted,
    };
  });

  const portfolioAllocatedPercent = roundPercent(
    goalsWithProgress
      .filter((g) => g.scope === 'portfolio')
      .reduce((sum, g) => sum + g.allocation_percent, 0)
  );
  const clampedPortfolioAllocatedPercent = Math.min(100, portfolioAllocatedPercent);
  const unallocatedPortfolioPercent = roundPercent(
    Math.max(0, 100 - clampedPortfolioAllocatedPercent)
  );

  const totalPortfolioAllocatedIrt = goalsWithProgress
    .filter((g) => g.scope === 'portfolio')
    .reduce((sum, g) => sum + g.allocated_amount_irt, 0);

  const totalAllocatedAcrossAllGoalsIrt = goalsWithProgress.reduce(
    (sum, g) => sum + g.allocated_amount_irt,
    0
  );

  const assetAllocatedPctMap = new Map<number, number>();
  for (const goal of storedGoals) {
    if (goal.scope === 'asset' && goal.asset_id !== null) {
      assetAllocatedPctMap.set(
        goal.asset_id,
        roundPercent((assetAllocatedPctMap.get(goal.asset_id) ?? 0) + goal.allocation_percent)
      );
    }
  }

  const assetsOptions: GoalAssetOption[] = activeAssets.map((asset) => {
    const allocatedPct = assetAllocatedPctMap.get(asset.id) ?? 0;
    return {
      id: asset.id,
      title: asset.title,
      category_name: asset.category_name,
      current_value_irt: Math.max(0, asset.current_value_irt ?? asset.cost_basis_irt),
      allocated_percent: allocatedPct,
      remaining_allocatable_percent: roundPercent(Math.max(0, 100 - allocatedPct)),
    };
  });

  return {
    total_portfolio_value_irt: totalPortfolioValueIrt,
    total_portfolio_allocated_percent: clampedPortfolioAllocatedPercent,
    unallocated_portfolio_percent: unallocatedPortfolioPercent,
    total_portfolio_allocated_irt: totalPortfolioAllocatedIrt,
    total_allocated_across_all_goals_irt: totalAllocatedAcrossAllGoalsIrt,
    completed_goals_count: goalsWithProgress.filter((g) => g.is_completed).length,
    goals: goalsWithProgress,
    assets_options: assetsOptions,
  };
}

export function createFinancialGoal(
  input: GoalUpsertInput
): FinancialGoalsOverview {
  const existing = getStoredFinancialGoals();
  const validated = validateGoalInput(input, existing);
  const now = new Date().toISOString();

  const nextGoal: FinancialGoalConfig = {
    id: randomUUID(),
    ...validated,
    created_at: now,
    updated_at: now,
  };

  saveStoredFinancialGoals([nextGoal, ...existing]);
  return getFinancialGoalsOverview();
}

export function updateFinancialGoal(
  id: string,
  input: GoalUpsertInput
): FinancialGoalsOverview {
  const existing = getStoredFinancialGoals();
  const idx = existing.findIndex((g) => g.id === id);
  if (idx === -1) {
    throw new GoalValidationError('هدف مالی مورد نظر یافت نشد.', 404);
  }

  const validated = validateGoalInput(input, existing, id);
  const updatedGoal: FinancialGoalConfig = {
    ...existing[idx],
    ...validated,
    updated_at: new Date().toISOString(),
  };

  const nextGoals = [...existing];
  nextGoals[idx] = updatedGoal;
  saveStoredFinancialGoals(nextGoals);
  return getFinancialGoalsOverview();
}

export function deleteFinancialGoal(id: string): FinancialGoalsOverview {
  const existing = getStoredFinancialGoals();
  const nextGoals = existing.filter((g) => g.id !== id);
  if (nextGoals.length === existing.length) {
    throw new GoalValidationError('هدف مالی مورد نظر یافت نشد.', 404);
  }

  saveStoredFinancialGoals(nextGoals);
  return getFinancialGoalsOverview();
}
