'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  Coins,
  Edit3,
  Layers,
  PieChart as PieChartIcon,
  Plus,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import { redirectIfUnauthorized } from '@/lib/client-api';
import { formatNumberFa, formatToman } from '@/lib/jalali';
import {
  GoalProgressDonut,
  PortfolioAllocationPieChart,
} from '@/features/assets/GoalProgressDonut';
import type {
  FinancialGoalProgress,
  FinancialGoalsOverview,
  GoalScope,
} from '@/types/finance';

const COLOR_OPTIONS = [
  { hex: '#14b8a6', label: 'فیروزه‌ای' },
  { hex: '#10b981', label: 'سبز' },
  { hex: '#3b82f6', label: 'آبی' },
  { hex: '#f59e0b', label: 'کهربایی' },
  { hex: '#8b5cf6', label: 'بنفش' },
  { hex: '#ec4899', label: 'سرخابی' },
] as const;

const GOAL_PRESETS = [
  {
    title: 'صندوق پس‌انداز اضطراری',
    category_label: 'پس‌انداز اضطراری',
    allocation_percent: '25',
    color: '#10b981',
  },
  {
    title: 'سرمایه‌گذاری بلندمدت',
    category_label: 'سرمایه‌گذاری',
    allocation_percent: '40',
    color: '#14b8a6',
  },
  {
    title: 'ذخیره خرید مسکن / خودرو',
    category_label: 'خرید دارایی',
    allocation_percent: '20',
    color: '#3b82f6',
  },
  {
    title: 'صندوق فرصت‌های بازار',
    category_label: 'معاملات و فرصت',
    allocation_percent: '15',
    color: '#f59e0b',
  },
] as const;

interface FinancialGoalsTabProps {
  refreshSignal: number;
  onGoalsCountChange?: (count: number) => void;
}

export default function FinancialGoalsTab({
  refreshSignal,
  onGoalsCountChange,
}: FinancialGoalsTabProps) {
  const router = useRouter();
  const [overview, setOverview] = useState<FinancialGoalsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<FinancialGoalProgress | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    title: '',
    category_label: 'پس‌انداز اضطراری',
    scope: 'portfolio' as GoalScope,
    asset_id: '',
    allocation_percent: '25',
    target_amount_irt: '',
    color: '#14b8a6',
    notes: '',
  });

  const loadGoals = useCallback(async () => {
    try {
      const res = await fetch('/api/goals', { cache: 'no-store' });
      if (redirectIfUnauthorized(res, router)) return;
      if (!res.ok) {
        throw new Error('خطا در دریافت اهداف مالی');
      }
      const json = (await res.json()) as FinancialGoalsOverview;
      setOverview(json);
      setError(null);
      onGoalsCountChange?.(json.goals.length);
    } catch {
      setError('بارگذاری اهداف مالی با خطا مواجه شد.');
    } finally {
      setLoading(false);
    }
  }, [onGoalsCountChange, router]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/goals', { cache: 'no-store' })
      .then(async (res) => {
        if (redirectIfUnauthorized(res, router)) return null;
        if (!res.ok) throw new Error('Failed');
        return (await res.json()) as FinancialGoalsOverview;
      })
      .then((json) => {
        if (!cancelled && json) {
          setOverview(json);
          setError(null);
          onGoalsCountChange?.(json.goals.length);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('بارگذاری اهداف مالی با خطا مواجه شد.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [refreshSignal, onGoalsCountChange, router]);

  const openAddGoal = (preset?: (typeof GOAL_PRESETS)[number]) => {
    const remainingPortfolioPct =
      overview?.unallocated_portfolio_percent ?? 100;
    const defaultPct = preset
      ? String(
          Math.min(
            Number(preset.allocation_percent),
            remainingPortfolioPct > 0 ? remainingPortfolioPct : 10
          )
        )
      : remainingPortfolioPct > 0
      ? String(Math.min(25, remainingPortfolioPct))
      : '10';

    const firstAsset = overview?.assets_options[0];
    setEditingGoal(null);
    setFormError(null);
    setForm({
      title: preset?.title ?? '',
      category_label: preset?.category_label ?? 'پس‌انداز اضطراری',
      scope: 'portfolio',
      asset_id: firstAsset ? String(firstAsset.id) : '',
      allocation_percent: defaultPct,
      target_amount_irt: '',
      color: preset?.color ?? '#14b8a6',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditGoal = (goal: FinancialGoalProgress) => {
    const firstAsset = overview?.assets_options[0];
    setEditingGoal(goal);
    setFormError(null);
    setForm({
      title: goal.title,
      category_label: goal.category_label,
      scope: goal.scope,
      asset_id:
        goal.asset_id !== null
          ? String(goal.asset_id)
          : firstAsset
          ? String(firstAsset.id)
          : '',
      allocation_percent: String(goal.allocation_percent),
      target_amount_irt:
        goal.target_amount_irt > 0 ? String(goal.target_amount_irt) : '',
      color: goal.color,
      notes: goal.notes ?? '',
    });
    setModalOpen(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);

    try {
      const url = editingGoal ? `/api/goals/${editingGoal.id}` : '/api/goals';
      const method = editingGoal ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: form.title.trim(),
          category_label: form.category_label.trim() || 'هدف مالی',
          scope: form.scope,
          asset_id: form.scope === 'asset' ? Number(form.asset_id) : null,
          allocation_percent: Number(form.allocation_percent),
          target_amount_irt: form.target_amount_irt
            ? Number(form.target_amount_irt)
            : 0,
          color: form.color,
          notes: form.notes.trim() || null,
        }),
      });

      if (redirectIfUnauthorized(res, router)) return;

      const json = (await res.json()) as FinancialGoalsOverview & { error?: string };
      if (!res.ok) {
        setFormError(json.error || 'خطا در ذخیره‌سازی هدف مالی');
        return;
      }

      setOverview(json);
      onGoalsCountChange?.(json.goals.length);
      setModalOpen(false);
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteGoal = async (id: string) => {
    try {
      const res = await fetch(`/api/goals/${id}`, { method: 'DELETE' });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as FinancialGoalsOverview & { error?: string };
      if (!res.ok) {
        setError(json.error || 'خطا در حذف هدف مالی');
        return;
      }
      setConfirmDeleteId(null);
      setOverview(json);
      onGoalsCountChange?.(json.goals.length);
    } catch {
      setError('خطا در حذف هدف مالی');
    }
  };

  const assetsOptions = overview?.assets_options ?? [];
  const goals = overview?.goals ?? [];

  // Calculate remaining allocatable percentage for currently selected scope inside modal
  const selectedAssetOption = assetsOptions.find(
    (a) => String(a.id) === form.asset_id
  );
  const currentEditingSameTarget =
    editingGoal &&
    editingGoal.scope === form.scope &&
    (form.scope === 'portfolio' || String(editingGoal.asset_id) === form.asset_id);

  const maxAllowedPercent = (() => {
    if (!overview) return 100;
    const baseRemaining =
      form.scope === 'portfolio'
        ? overview.unallocated_portfolio_percent
        : selectedAssetOption?.remaining_allocatable_percent ?? 100;
    const addBack = currentEditingSameTarget ? editingGoal.allocation_percent : 0;
    return Math.min(100, Number((baseRemaining + addBack).toFixed(2)));
  })();

  const liveBaseValueForModal =
    form.scope === 'portfolio'
      ? overview?.total_portfolio_value_irt ?? 0
      : selectedAssetOption?.current_value_irt ?? 0;

  const parsedModalPct = Number(form.allocation_percent);
  const previewAllocatedAmount =
    Number.isFinite(parsedModalPct) && parsedModalPct > 0
      ? Math.round(liveBaseValueForModal * (parsedModalPct / 100))
      : 0;

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-44 rounded-2xl border border-slate-800 bg-slate-900 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="h-64 rounded-2xl border border-slate-800 bg-slate-900 animate-pulse" />
          <div className="h-64 rounded-2xl border border-slate-800 bg-slate-900 animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-3.5 text-xs sm:text-sm text-rose-200 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadGoals()}
            className="text-xs font-medium text-rose-100 underline cursor-pointer"
          >
            تلاش مجدد
          </button>
        </div>
      )}

      {/* Summary + Portfolio Allocation Donut Section */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-900/90 p-3.5 sm:p-5 shadow-lg shadow-slate-950/40 space-y-4 sm:space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 sm:pb-4 border-b border-slate-800/80">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
              <Target className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-100">
                تخصیص دارایی‌ها به اهداف مالی
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                درصد مشخصی از کل پرتفوی یا یک دارایی خاص را به اهدافی مثل پس‌انداز اضطراری و سرمایه‌گذاری اختصاص دهید.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openAddGoal()}
            className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-teal-500 whitespace-nowrap cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>هدف مالی جدید</span>
          </button>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Coins className="w-3.5 h-3.5 text-teal-400 shrink-0" />
              <span>ارزش کل دارایی‌های فعال</span>
            </div>
            <div className="text-base sm:text-lg font-bold text-slate-50 tabular-nums mt-1.5">
              {formatToman(overview?.total_portfolio_value_irt ?? 0)}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <PieChartIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>سهم تخصیص‌یافته از پرتفوی</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-1.5 tabular-nums">
              <span className="text-base sm:text-lg font-bold text-emerald-400">
                {formatNumberFa(overview?.total_portfolio_allocated_percent ?? 0, 1)}٪
              </span>
              <span className="text-xs text-slate-400">
                ({formatToman(overview?.total_portfolio_allocated_irt ?? 0)})
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>درصد آزاد (تخصیص‌نیافته)</span>
            </div>
            <div className="text-base sm:text-lg font-bold text-slate-100 tabular-nums mt-1.5">
              {formatNumberFa(overview?.unallocated_portfolio_percent ?? 100, 1)}٪
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <CheckCircle2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>اهداف ثبت‌شده / تکمیل‌شده</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-1.5 text-base sm:text-lg font-bold text-slate-100 tabular-nums mt-1.5">
              <span>{formatNumberFa(goals.length)} هدف</span>
              <span className="text-xs font-normal text-slate-400">
                ({formatNumberFa(overview?.completed_goals_count ?? 0)} تکمیل‌شده)
              </span>
            </div>
          </div>
        </div>

        {/* Portfolio Allocation Distribution Chart */}
        {overview && (
          <div className="pt-2 border-t border-slate-800/80">
            <PortfolioAllocationPieChart
              goals={goals}
              totalPortfolioValueIrt={overview.total_portfolio_value_irt}
              totalPortfolioAllocatedPercent={overview.total_portfolio_allocated_percent}
              unallocatedPortfolioPercent={overview.unallocated_portfolio_percent}
            />
          </div>
        )}
      </section>

      {/* Goals Grid or Empty Onboarding */}
      {goals.length === 0 ? (
        <section className="rounded-2xl border border-slate-800/90 bg-slate-900/90 p-8 text-center space-y-5 shadow-lg shadow-slate-950/40">
          <div className="w-12 h-12 rounded-2xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 mx-auto">
            <Sparkles className="w-6 h-6" />
          </div>
          <div className="max-w-lg mx-auto space-y-1.5">
            <h3 className="text-base font-bold text-slate-100">
              هنوز هیچ هدف مالی تعریف نکرده‌اید
            </h3>
            <p className="text-xs sm:text-sm text-slate-400">
              با انتخاب یکی از الگوهای آماده زیر یا ثبت هدف دلخواه، درصد مشخصی از دارایی‌هایتان را به هر هدف اختصاص دهید و پیشرفت آن را روی نمودار دایره‌ای دنبال کنید.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {GOAL_PRESETS.map((preset) => (
              <button
                key={preset.title}
                type="button"
                onClick={() => openAddGoal(preset)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-teal-500/50 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: preset.color }}
                />
                <span>{preset.title}</span>
                <span className="text-slate-400 tabular-nums">
                  ({formatNumberFa(Number(preset.allocation_percent))}٪)
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {goals.map((goal) => (
            <article
              key={goal.id}
              className="rounded-2xl border border-slate-800/90 bg-slate-900/90 p-5 shadow-lg shadow-slate-950/40 flex flex-col justify-between gap-4"
            >
              {/* Card Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: goal.color }}
                    />
                    <h3 className="text-sm font-bold text-slate-100 truncate">
                      {goal.title}
                    </h3>
                  </div>
                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>{goal.category_label}</span>
                    <span>·</span>
                    <span className="text-slate-300 font-medium">
                      {goal.scope === 'portfolio'
                        ? 'از کل پرتفوی'
                        : `از دارایی: ${goal.asset_title}`}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditGoal(goal)}
                    className="p-1.5 rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                    title="ویرایش هدف"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  {confirmDeleteId === goal.id ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleDeleteGoal(goal.id)}
                        className="px-2 py-1 rounded-md bg-rose-600 text-[11px] font-medium text-white hover:bg-rose-500 cursor-pointer"
                      >
                        تایید حذف
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 rounded-md border border-slate-700 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                      >
                        لغو
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(goal.id)}
                      className="p-1.5 rounded-md border border-slate-700 text-rose-400 hover:bg-rose-950/60 cursor-pointer"
                      title="حذف هدف"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {goal.asset_missing && (
                <div className="rounded-lg border border-amber-800/60 bg-amber-950/40 px-3 py-2 text-[11px] text-amber-200 flex items-center gap-2">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                  <span>
                    دارایی متصل به این هدف فروخته یا حذف شده است؛ می‌توانید هدف را ویرایش و به دارایی دیگری متصل کنید.
                  </span>
                </div>
              )}

              {/* Circular Progress Chart (Recharts PieChart Donut) */}
              <div className="py-1">
                <GoalProgressDonut goal={goal} />
              </div>

              {/* Financial Breakdown */}
              <div className="space-y-2 border-t border-slate-800/80 pt-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">درصد تخصیص از مبنا</span>
                  <span className="font-bold text-slate-100 tabular-nums">
                    {formatNumberFa(goal.allocation_percent, 2)}٪
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">مبلغ فعلی تخصیص‌یافته</span>
                  <span className="font-bold text-teal-300 tabular-nums">
                    {formatToman(goal.allocated_amount_irt)}
                  </span>
                </div>

                {goal.has_target ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">مبلغ هدف</span>
                      <span className="font-semibold text-slate-200 tabular-nums">
                        {formatToman(goal.target_amount_irt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">
                        {goal.is_completed ? 'وضعیت هدف' : 'مانده تا تحقق هدف'}
                      </span>
                      {goal.is_completed ? (
                        <span className="font-semibold text-emerald-400 inline-flex items-center gap-1">
                          <TrendingUp className="w-3.5 h-3.5" />
                          <span>محقق شده</span>
                        </span>
                      ) : (
                        <span className="font-medium text-amber-300 tabular-nums">
                          {formatToman(goal.remaining_to_target_irt)}
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">مقدار کل مبنای محاسبه</span>
                    <span className="text-slate-300 tabular-nums">
                      {formatToman(goal.base_value_irt)}
                    </span>
                  </div>
                )}

                {goal.notes && (
                  <p className="text-[11px] text-slate-400 pt-1.5 border-t border-slate-800/60 line-clamp-2">
                    {goal.notes}
                  </p>
                )}
              </div>
            </article>
          ))}
        </section>
      )}

      {/* Add / Edit Financial Goal Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-slate-100">
                {editingGoal ? 'ویرایش هدف مالی' : 'ثبت هدف مالی جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!editingGoal && (
              <div className="mb-4 space-y-1.5">
                <div className="text-[11px] text-slate-400">
                  انتخاب سریع الگوهای متداول:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {GOAL_PRESETS.map((preset) => (
                    <button
                      key={preset.title}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          title: preset.title,
                          category_label: preset.category_label,
                          allocation_percent: String(
                            Math.min(
                              Number(preset.allocation_percent),
                              maxAllowedPercent > 0 ? maxAllowedPercent : 10
                            )
                          ),
                          color: preset.color,
                        }))
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-200 hover:border-teal-500/60 cursor-pointer"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: preset.color }}
                      />
                      <span>{preset.category_label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {formError && (
              <div className="mb-3 rounded-lg border border-rose-800/70 bg-rose-950/50 p-2.5 text-xs text-rose-200">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveGoal} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    عنوان هدف مالی
                  </label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="مثال: صندوق پس‌انداز اضطراری"
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    نوع هدف
                  </label>
                  <select
                    value={form.category_label}
                    onChange={(e) =>
                      setForm({ ...form, category_label: e.target.value })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="پس‌انداز اضطراری">پس‌انداز اضطراری</option>
                    <option value="سرمایه‌گذاری">سرمایه‌گذاری</option>
                    <option value="خرید دارایی">خرید دارایی (خانه / خودرو)</option>
                    <option value="بازنشستگی و آینده">بازنشستگی و آینده</option>
                    <option value="سفر و آموزش">سفر و آموزش</option>
                    <option value="هدف مالی">سایر اهداف</option>
                  </select>
                </div>
              </div>

              {/* Allocation Scope */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  تخصیص از کدام منبع؟
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, scope: 'portfolio' })}
                    className={`rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                      form.scope === 'portfolio'
                        ? 'border-teal-500 bg-teal-500/10 text-teal-300'
                        : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    کل پرتفوی دارایی‌ها
                  </button>
                  <button
                    type="button"
                    disabled={assetsOptions.length === 0}
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        scope: 'asset',
                        asset_id:
                          prev.asset_id ||
                          (assetsOptions[0] ? String(assetsOptions[0].id) : ''),
                      }))
                    }
                    className={`rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      form.scope === 'asset'
                        ? 'border-teal-500 bg-teal-500/10 text-teal-300'
                        : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    یک دارایی مشخص
                  </button>
                </div>
              </div>

              {form.scope === 'asset' && assetsOptions.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    انتخاب دارایی مبنا
                  </label>
                  <select
                    value={form.asset_id}
                    onChange={(e) =>
                      setForm({ ...form, asset_id: e.target.value })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                    required
                  >
                    {assetsOptions.map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.title} ({formatToman(asset.current_value_irt)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-300">
                      درصد تخصیص (%)
                    </label>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      ظرفیت آزاد: {formatNumberFa(maxAllowedPercent, 2)}٪
                    </span>
                  </div>
                  <FormattedNumberInput
                    value={form.allocation_percent}
                    onChange={(val) =>
                      setForm({ ...form, allocation_percent: val })
                    }
                    allowDecimal={true}
                    placeholder="مثال: 25"
                    required
                  />
                  <div className="text-[11px] text-teal-300 tabular-nums mt-1">
                    معادل فعلی: {formatToman(previewAllocatedAmount)}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    مبلغ هدف به تومان (اختیاری)
                  </label>
                  <FormattedNumberInput
                    value={form.target_amount_irt}
                    onChange={(val) =>
                      setForm({ ...form, target_amount_irt: val })
                    }
                    allowDecimal={false}
                    showTomanWords={true}
                    placeholder="مثال: 200,000,000"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    در صورت وارد کردن مبلغ هدف، نمودار میزان تکمیل تا هدف را نشان می‌دهد.
                  </p>
                </div>
              </div>

              {/* Color Selector */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  رنگ نمودار هدف
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {COLOR_OPTIONS.map((c) => {
                    const selected = form.color === c.hex;
                    return (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setForm({ ...form, color: c.hex })}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                          selected
                            ? 'border-slate-300 bg-slate-800 text-slate-50'
                            : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: c.hex }}
                        />
                        <span>{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  توضیحات (اختیاری)
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="یادداشت درباره نحوه نگهداری یا زمان رسیدن به این هدف..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
                >
                  {submitting
                    ? 'در حال ذخیره...'
                    : editingGoal
                    ? 'ذخیره تغییرات'
                    : 'ثبت هدف مالی'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
