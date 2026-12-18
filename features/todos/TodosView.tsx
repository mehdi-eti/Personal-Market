'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlignRight,
  ArrowDown,
  ArrowUp,
  Calendar,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  Download,
  Edit3,
  Flag,
  FolderPlus,
  GripVertical,
  Inbox,
  ListTodo,
  ListTree,
  Plus,
  Repeat,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useAppShellPage } from '@/components/layout/AppShell';
import JalaliDatePicker from '@/components/ui/JalaliDatePicker';
import TaskDetailPanel from '@/features/todos/TaskDetailPanel';
import {
  TodoMiniCalendar,
  TodoMonthCalendar,
} from '@/features/todos/TodoCalendar';
import { redirectIfUnauthorized } from '@/lib/client-api';
import { downloadCsv } from '@/lib/csv-export';
import {
  addUtcDays,
  formatJalaliDate,
  formatNumberFa,
  getTehranIsoDate,
  toPersianDigits,
} from '@/lib/jalali';
import { RECURRENCE_LABELS } from '@/lib/todo-recurrence';
import type {
  TodoList,
  TodoPriority,
  TodoRecurrence,
  TodosOverview,
  TodoTask,
} from '@/types/finance';

type ActiveViewFilter =
  | { type: 'all' }
  | { type: 'today' }
  | { type: 'starred' }
  | { type: 'list'; listId: number };

type SortMode = 'manual' | 'due_date' | 'priority' | 'newest';

const LIST_COLOR_OPTIONS = [
  { hex: '#14b8a6', label: 'سبزآبی' },
  { hex: '#3b82f6', label: 'آبی' },
  { hex: '#10b981', label: 'زمردی' },
  { hex: '#f59e0b', label: 'کهربایی' },
  { hex: '#8b5cf6', label: 'بنفش' },
  { hex: '#ec4899', label: 'صورتی' },
  { hex: '#64748b', label: 'خاکستری' },
] as const;

const PRIORITY_RANK: Record<TodoPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

const PRIORITY_LABELS: Record<TodoPriority, string> = {
  high: 'بالا',
  medium: 'متوسط',
  low: 'کم',
};

const PRIORITY_META: Record<
  TodoPriority,
  { label: string; shortLabel: string; badgeClass: string; activeBtnClass: string }
> = {
  high: {
    label: 'اولویت بالا',
    shortLabel: 'بالا',
    badgeClass: 'border-rose-500/35 bg-rose-500/15 text-rose-300',
    activeBtnClass: 'border-rose-500/40 bg-rose-500/20 text-rose-300',
  },
  medium: {
    label: 'اولویت متوسط',
    shortLabel: 'متوسط',
    badgeClass: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
    activeBtnClass: 'border-amber-500/40 bg-amber-500/20 text-amber-300',
  },
  low: {
    label: 'اولویت کم',
    shortLabel: 'کم',
    badgeClass: 'border-sky-500/30 bg-sky-500/12 text-sky-300',
    activeBtnClass: 'border-sky-500/40 bg-sky-500/20 text-sky-300',
  },
};

export default function TodosView() {
  const router = useRouter();
  const quickInputRef = useRef<HTMLInputElement | null>(null);

  const [data, setData] = useState<TodosOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ActiveViewFilter>({ type: 'all' });
  const [displayMode, setDisplayMode] = useState<'list' | 'calendar'>('list');
  const [selectedDateFilter, setSelectedDateFilter] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortMode>('manual');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TodoPriority>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [completedExpanded, setCompletedExpanded] = useState(false);

  // Selected task for detail inspector
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);

  // Quick Add Composer
  const [quickTitle, setQuickTitle] = useState('');
  const [quickExpanded, setQuickExpanded] = useState(false);
  const [quickNotes, setQuickNotes] = useState('');
  const [quickDueDate, setQuickDueDate] = useState('');
  const [quickDueTime, setQuickDueTime] = useState('');
  const [quickPriority, setQuickPriority] = useState<TodoPriority>('medium');
  const [quickRecurrence, setQuickRecurrence] = useState<TodoRecurrence>('none');
  const [quickStarred, setQuickStarred] = useState(false);
  const [quickListIdOverride, setQuickListIdOverride] = useState<number | null>(null);
  const [recurrenceNotice, setRecurrenceNotice] = useState<string | null>(null);

  // Inline Subtask Quick-Add
  const [inlineSubtaskParentId, setInlineSubtaskParentId] = useState<number | null>(
    null
  );
  const [inlineSubtaskText, setInlineSubtaskText] = useState('');

  // List Create / Edit Modal
  const [listModalOpen, setListModalOpen] = useState(false);
  const [editingList, setEditingList] = useState<TodoList | null>(null);
  const [listFormTitle, setListFormTitle] = useState('');
  const [listFormColor, setListFormColor] = useState('#14b8a6');
  const [listFormError, setListFormError] = useState<string | null>(null);

  // Confirmations (no window.confirm)
  const [confirmClearCompleted, setConfirmClearCompleted] = useState(false);
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<number | null>(null);

  // Drag state
  const [draggedTaskId, setDraggedTaskId] = useState<number | null>(null);

  const todayIso = getTehranIsoDate();
  const tomorrowIso = addUtcDays(todayIso, 1);

  const loadTodos = useCallback(async () => {
    try {
      const res = await fetch('/api/todos', { cache: 'no-store' });
      if (redirectIfUnauthorized(res, router)) return;
      if (!res.ok) throw new Error('Failed');
      const json = (await res.json()) as TodosOverview;
      setError(null);
      setData(json);
    } catch {
      setError('خطا در بارگذاری لیست کارها');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/todos', { cache: 'no-store' })
      .then(async (res) => {
        if (redirectIfUnauthorized(res, router)) return null;
        if (!res.ok) throw new Error('Failed');
        return (await res.json()) as TodosOverview;
      })
      .then((json) => {
        if (!cancelled && json) {
          setError(null);
          setData(json);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('خطا در بارگذاری لیست کارها');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

  useAppShellPage({
    title: 'کارهای من (To-Do)',
    subtitle: 'مدیریت لیست کارها، زیرکارها، زمان‌بندی سررسید و اولویت‌بندی روزانه',
    onRefreshComplete: () => void loadTodos(),
  });

  const lists = useMemo(() => data?.lists ?? [], [data?.lists]);
  const allTasks = useMemo(() => data?.tasks ?? [], [data?.tasks]);

  const activeCustomList = useMemo(() => {
    if (activeView.type !== 'list') return null;
    return lists.find((l) => l.id === activeView.listId) ?? null;
  }, [activeView, lists]);

  const defaultListId = useMemo(() => {
    return (
      lists.find((l) => l.is_default)?.id ??
      lists[0]?.id ??
      null
    );
  }, [lists]);

  const effectiveQuickListId = useMemo(() => {
    if (
      quickListIdOverride !== null &&
      lists.some((l) => l.id === quickListIdOverride)
    ) {
      return quickListIdOverride;
    }
    if (activeCustomList) return activeCustomList.id;
    return defaultListId;
  }, [activeCustomList, defaultListId, lists, quickListIdOverride]);

  const calendarScopedTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return allTasks.filter((task) => {
      if (activeView.type === 'starred') {
        if (!task.is_starred) return false;
      } else if (activeView.type === 'list') {
        if (task.list_id !== activeView.listId) return false;
      }

      if (priorityFilter !== 'all' && task.priority !== priorityFilter) {
        return false;
      }

      if (!q) return true;
      const inTitle = task.title.toLowerCase().includes(q);
      const inNotes = (task.notes ?? '').toLowerCase().includes(q);
      const inSubs = task.subtasks.some((s) => s.title.toLowerCase().includes(q));
      return inTitle || inNotes || inSubs;
    });
  }, [activeView, allTasks, priorityFilter, searchQuery]);

  const filteredTasks = useMemo(() => {
    return calendarScopedTasks.filter((task) => {
      if (activeView.type === 'today' && !selectedDateFilter) {
        if (!task.due_date || task.due_date > todayIso) return false;
      }
      if (selectedDateFilter) {
        if (!task.due_date || task.due_date.slice(0, 10) !== selectedDateFilter) {
          return false;
        }
      }
      return true;
    });
  }, [activeView.type, calendarScopedTasks, selectedDateFilter, todayIso]);

  const activeTasks = useMemo(() => {
    const items = filteredTasks.filter((t) => !t.is_completed);

    if (sortBy === 'manual') {
      return [...items].sort((a, b) => a.sort_order - b.sort_order || b.id - a.id);
    }
    if (sortBy === 'due_date') {
      return [...items].sort((a, b) => {
        if (a.due_date && b.due_date) {
          if (a.due_date !== b.due_date) return a.due_date.localeCompare(b.due_date);
          return (a.due_time ?? '').localeCompare(b.due_time ?? '');
        }
        if (a.due_date) return -1;
        if (b.due_date) return 1;
        return a.sort_order - b.sort_order;
      });
    }
    if (sortBy === 'priority') {
      return [...items].sort((a, b) => {
        const diff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (diff !== 0) return diff;
        if (a.is_starred !== b.is_starred) return a.is_starred ? -1 : 1;
        return a.sort_order - b.sort_order;
      });
    }
    return [...items].sort((a, b) => b.id - a.id);
  }, [filteredTasks, sortBy]);

  const completedTasks = useMemo(() => {
    return filteredTasks
      .filter((t) => t.is_completed)
      .sort((a, b) =>
        (b.completed_at ?? b.updated_at).localeCompare(a.completed_at ?? a.updated_at)
      );
  }, [filteredTasks]);

  const selectedTask = useMemo(() => {
    if (selectedTaskId === null) return null;
    return allTasks.find((t) => t.id === selectedTaskId) ?? null;
  }, [allTasks, selectedTaskId]);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = quickTitle.trim();
    if (!cleanTitle || saving) return;

    setSaving(true);
    setError(null);
    try {
      const dueDateToSend =
        quickDueDate ||
        (activeView.type === 'today' || quickRecurrence !== 'none'
          ? todayIso
          : null);
      const isStarredToSend =
        quickStarred || activeView.type === 'starred';

      const res = await fetch('/api/todos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          list_id: effectiveQuickListId,
          title: cleanTitle,
          notes: quickNotes.trim() || null,
          due_date: dueDateToSend,
          due_time: dueDateToSend && quickDueTime ? quickDueTime : null,
          is_starred: isStarredToSend,
          priority: quickPriority,
          recurrence: quickRecurrence,
        }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as {
        overview?: TodosOverview;
        error?: string;
      };
      if (!res.ok || !json.overview) {
        setError(json.error || 'خطا در ثبت کار جدید');
        return;
      }

      setData(json.overview);
      setQuickTitle('');
      setQuickNotes('');
      setQuickDueDate('');
      setQuickDueTime('');
      setQuickPriority('medium');
      setQuickRecurrence('none');
      setQuickStarred(false);
    } catch {
      setError('خطا در ارتباط با سرور هنگام ثبت کار');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateTask = async (
    taskId: number,
    updates: {
      list_id?: number;
      title?: string;
      notes?: string | null;
      due_date?: string | null;
      due_time?: string | null;
      is_starred?: boolean;
      is_completed?: boolean;
      priority?: TodoPriority;
      recurrence?: TodoRecurrence;
    }
  ) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/todos/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as {
        overview?: TodosOverview;
        next_due_instance?: {
          id: number;
          due_date: string;
          recurrence: TodoRecurrence;
        } | null;
        error?: string;
      };
      if (!res.ok || !json.overview) {
        setError(json.error || 'خطا در بروزرسانی کار');
        return;
      }
      setData(json.overview);
      if (json.next_due_instance) {
        setRecurrenceNotice(
          `کار تکمیل شد و نوبت بعدی (${RECURRENCE_LABELS[json.next_due_instance.recurrence]}) برای ${formatJalaliDate(json.next_due_instance.due_date)} ایجاد شد.`
        );
      }
    } catch {
      setError('خطا در ارتباط با سرور');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTask = async (taskId: number) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/todos/${taskId}`, { method: 'DELETE' });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as {
        overview?: TodosOverview;
        error?: string;
      };
      if (!res.ok || !json.overview) {
        setError(json.error || 'خطا در حذف کار');
        return;
      }
      if (selectedTaskId === taskId) {
        setSelectedTaskId(null);
      }
      setData(json.overview);
    } catch {
      setError('خطا در ارتباط با سرور');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSubtask = async (parentId: number, title: string) => {
    const clean = title.trim();
    if (!clean || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/todos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          parent_id: parentId,
          title: clean,
        }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as {
        overview?: TodosOverview;
        error?: string;
      };
      if (!res.ok || !json.overview) {
        setError(json.error || 'خطا در ثبت زیرکار');
        return;
      }
      setData(json.overview);
      setInlineSubtaskParentId(null);
      setInlineSubtaskText('');
    } catch {
      setError('خطا در ارتباط با سرور');
    } finally {
      setSaving(false);
    }
  };

  const handleReorderIds = async (nextOrderedIds: number[]) => {
    setSaving(true);
    try {
      const res = await fetch('/api/todos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ordered_ids: nextOrderedIds }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as { overview?: TodosOverview };
      if (res.ok && json.overview) {
        setData(json.overview);
      }
    } catch {
      setError('خطا در ذخیره ترتیب کارها');
    } finally {
      setSaving(false);
    }
  };

  const handleMoveStep = (taskId: number, direction: 'up' | 'down') => {
    const idx = activeTasks.findIndex((t) => t.id === taskId);
    if (idx === -1) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= activeTasks.length) return;

    const ids = activeTasks.map((t) => t.id);
    const temp = ids[idx];
    ids[idx] = ids[swapIdx];
    ids[swapIdx] = temp;
    void handleReorderIds(ids);
  };

  const handleDropOnTask = (targetId: number) => {
    if (draggedTaskId === null || draggedTaskId === targetId) {
      setDraggedTaskId(null);
      return;
    }
    const ids = activeTasks.map((t) => t.id);
    const fromIdx = ids.indexOf(draggedTaskId);
    const toIdx = ids.indexOf(targetId);
    setDraggedTaskId(null);
    if (fromIdx === -1 || toIdx === -1) return;

    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    void handleReorderIds(ids);
  };

  const handleClearCompleted = async () => {
    if (!confirmClearCompleted) {
      setConfirmClearCompleted(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const qs =
        activeView.type === 'list' ? `?listId=${activeView.listId}` : '';
      const res = await fetch(`/api/todos${qs}`, { method: 'DELETE' });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as {
        overview?: TodosOverview;
        error?: string;
      };
      if (!res.ok || !json.overview) {
        setError(json.error || 'خطا در پاکسازی کارهای تکمیل‌شده');
        return;
      }
      setData(json.overview);
      setConfirmClearCompleted(false);
    } catch {
      setError('خطا در ارتباط با سرور');
    } finally {
      setSaving(false);
    }
  };

  const openCreateListModal = () => {
    setEditingList(null);
    setListFormTitle('');
    setListFormColor('#14b8a6');
    setListFormError(null);
    setListModalOpen(true);
  };

  const openEditListModal = (list: TodoList) => {
    setEditingList(list);
    setListFormTitle(list.title);
    setListFormColor(list.color);
    setListFormError(null);
    setListModalOpen(true);
  };

  const handleSaveList = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = listFormTitle.trim();
    if (!clean) {
      setListFormError('نام لیست را وارد کنید.');
      return;
    }

    setSaving(true);
    setListFormError(null);
    try {
      const url = editingList
        ? `/api/todos/lists/${editingList.id}`
        : '/api/todos/lists';
      const method = editingList ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: clean, color: listFormColor }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as {
        overview?: TodosOverview;
        list?: TodoList;
        error?: string;
      };
      if (!res.ok || !json.overview) {
        setListFormError(json.error || 'خطا در ذخیره لیست');
        return;
      }
      setData(json.overview);
      if (!editingList && json.list) {
        setActiveView({ type: 'list', listId: json.list.id });
      }
      setListModalOpen(false);
    } catch {
      setListFormError('خطا در ارتباط با سرور');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteList = async (listId: number) => {
    if (confirmDeleteListId !== listId) {
      setConfirmDeleteListId(listId);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/todos/lists/${listId}`, {
        method: 'DELETE',
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as {
        overview?: TodosOverview;
        error?: string;
      };
      if (!res.ok || !json.overview) {
        setError(json.error || 'خطا در حذف لیست');
        return;
      }
      setData(json.overview);
      setConfirmDeleteListId(null);
      if (activeView.type === 'list' && activeView.listId === listId) {
        setActiveView({ type: 'all' });
      }
    } catch {
      setError('خطا در ارتباط با سرور');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    if (filteredTasks.length === 0) return;
    const headers = [
      'لیست',
      'عنوان کار',
      'وضعیت',
      'اولویت',
      'تکرار',
      'ستاره‌دار',
      'تاریخ سررسید',
      'ساعت',
      'زیرکارها',
      'یادداشت',
    ];
    const rows = filteredTasks.map((t) => [
      t.list_title,
      t.title,
      t.is_completed ? 'تکمیل شده' : 'در جریان',
      PRIORITY_LABELS[t.priority],
      RECURRENCE_LABELS[t.recurrence ?? 'none'],
      t.is_starred ? 'بله' : 'خیر',
      t.due_date ? formatJalaliDate(t.due_date) : '',
      t.due_time ?? '',
      t.subtasks
        .map((s) => `${s.is_completed ? '[✓]' : '[ ]'} ${s.title}`)
        .join(' | '),
      t.notes ?? '',
    ]);
    downloadCsv(`hesabyar-todos-${todayIso}`, headers, rows);
  };

  const activeHeading =
    activeView.type === 'all'
      ? 'همه کارها'
      : activeView.type === 'today'
      ? 'امروز و سررسیدهای گذشته'
      : activeView.type === 'starred'
      ? 'کارهای ستاره‌دار'
      : activeCustomList?.title ?? 'لیست کارها';

  const canManualReorder = sortBy === 'manual' && !searchQuery.trim();

  const renderDueBadgeText = (task: TodoTask) => {
    if (!task.due_date) return null;
    const isOverdue = !task.is_completed && task.due_date < todayIso;
    const isToday = task.due_date === todayIso;
    const isTomorrow = task.due_date === tomorrowIso;

    const label = isToday
      ? 'امروز'
      : isTomorrow
      ? 'فردا'
      : formatJalaliDate(task.due_date);

    return (
      <span
        className={`inline-flex items-center gap-1 tabular-nums ${
          isOverdue
            ? 'text-rose-400 font-semibold'
            : isToday
            ? 'text-teal-300 font-semibold'
            : isTomorrow
            ? 'text-amber-300'
            : 'text-slate-400'
        }`}
      >
        <Calendar className="w-3 h-3 shrink-0" />
        <span>
          {isOverdue ? `معوق (${label})` : label}
          {task.due_time ? ` · ${toPersianDigits(task.due_time)}` : ''}
        </span>
      </span>
    );
  };

  return (
    <>
      {error && (
        <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-4 text-sm text-rose-200 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs underline shrink-0 cursor-pointer"
          >
            بستن
          </button>
        </div>
      )}

      {recurrenceNotice && (
        <div className="rounded-xl border border-teal-700/60 bg-teal-950/50 px-4 py-3 text-xs sm:text-sm text-teal-200 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <Repeat className="w-4 h-4 text-teal-400 shrink-0" />
            <span>{recurrenceNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setRecurrenceNotice(null)}
            className="text-xs underline shrink-0 cursor-pointer"
          >
            بستن
          </button>
        </div>
      )}

      {/* Mobile & Tablet Horizontal List Switcher */}
      <section className="lg:hidden rounded-xl border border-slate-800 bg-slate-900 p-2.5 space-y-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setActiveView({ type: 'all' })}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeView.type === 'all'
                ? 'bg-teal-600 text-white'
                : 'bg-slate-950 text-slate-300 border border-slate-800'
            }`}
          >
            همه ({formatNumberFa(data?.stats.total_active ?? 0)})
          </button>
          <button
            type="button"
            onClick={() => setActiveView({ type: 'today' })}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeView.type === 'today'
                ? 'bg-teal-600 text-white'
                : 'bg-slate-950 text-slate-300 border border-slate-800'
            }`}
          >
            امروز ({formatNumberFa(data?.stats.due_today_or_overdue ?? 0)})
          </button>
          <button
            type="button"
            onClick={() => setActiveView({ type: 'starred' })}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeView.type === 'starred'
                ? 'bg-teal-600 text-white'
                : 'bg-slate-950 text-slate-300 border border-slate-800'
            }`}
          >
            ستاره‌دار ({formatNumberFa(data?.stats.starred_count ?? 0)})
          </button>

          {lists.map((list) => {
            const active =
              activeView.type === 'list' && activeView.listId === list.id;
            return (
              <button
                key={list.id}
                type="button"
                onClick={() => setActiveView({ type: 'list', listId: list.id })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-teal-600 text-white'
                    : 'bg-slate-950 text-slate-300 border border-slate-800'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: list.color }}
                />
                <span>{list.title}</span>
                <span className="tabular-nums opacity-80">
                  ({formatNumberFa(list.active_count)})
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={openCreateListModal}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-dashed border-slate-700 text-xs text-teal-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>لیست جدید</span>
          </button>
        </div>
      </section>

      {/* Main Google Tasks Workspace Grid */}
      <div
        className={`grid grid-cols-1 gap-5 items-start ${
          selectedTask
            ? 'lg:grid-cols-[264px_minmax(0,1fr)] xl:grid-cols-[264px_minmax(0,1fr)_348px]'
            : 'lg:grid-cols-[264px_minmax(0,1fr)]'
        }`}
      >
        {/* Left/Right Task Lists Panel (Desktop) */}
        <aside className="hidden lg:block rounded-2xl border border-slate-800/90 bg-slate-900/95 p-3 space-y-4 sticky top-20">
          <button
            type="button"
            onClick={() => quickInputRef.current?.focus()}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 hover:bg-teal-500 px-3 py-2 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ایجاد کار جدید</span>
          </button>

          {/* Smart Views */}
          <div className="space-y-1">
            <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-500">
              نمای هوشمند
            </div>
            <button
              type="button"
              onClick={() => setActiveView({ type: 'all' })}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                activeView.type === 'all'
                  ? 'bg-teal-500/12 text-teal-200 ring-1 ring-inset ring-teal-500/25'
                  : 'text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Inbox className="w-4 h-4 text-teal-400 shrink-0" />
                <span>همه کارها</span>
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                {formatNumberFa(data?.stats.total_active ?? 0)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView({ type: 'today' })}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                activeView.type === 'today'
                  ? 'bg-teal-500/12 text-teal-200 ring-1 ring-inset ring-teal-500/25'
                  : 'text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <CalendarClock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>امروز و معوق</span>
              </span>
              <span
                className={`text-xs tabular-nums ${
                  (data?.stats.due_today_or_overdue ?? 0) > 0
                    ? 'text-amber-300 font-semibold'
                    : 'text-slate-400'
                }`}
              >
                {formatNumberFa(data?.stats.due_today_or_overdue ?? 0)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView({ type: 'starred' })}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                activeView.type === 'starred'
                  ? 'bg-teal-500/12 text-teal-200 ring-1 ring-inset ring-teal-500/25'
                  : 'text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Star className="w-4 h-4 text-amber-400 shrink-0" />
                <span>ستاره‌دار</span>
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                {formatNumberFa(data?.stats.starred_count ?? 0)}
              </span>
            </button>
          </div>

          {/* Custom Lists */}
          <div className="pt-3 border-t border-slate-800/80 space-y-1">
            <div className="px-2.5 pb-1 flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500">
                لیست‌های من
              </span>
              <button
                type="button"
                onClick={openCreateListModal}
                title="ساخت لیست جدید"
                aria-label="ساخت لیست جدید"
                className="p-1 rounded-md text-slate-400 hover:text-teal-300 hover:bg-slate-800 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </div>

            {lists.map((list) => {
              const active =
                activeView.type === 'list' && activeView.listId === list.id;
              return (
                <div
                  key={list.id}
                  className={`group flex items-center justify-between gap-1.5 rounded-xl px-3 py-2 transition-colors ${
                    active
                      ? 'bg-teal-500/12 text-teal-200 ring-1 ring-inset ring-teal-500/25'
                      : 'text-slate-300 hover:bg-slate-800/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setActiveView({ type: 'list', listId: list.id })
                    }
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-right text-xs sm:text-sm font-medium cursor-pointer"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: list.color }}
                    />
                    <span className="truncate">{list.title}</span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditListModal(list)}
                      title={`ویرایش ${list.title}`}
                      aria-label={`ویرایش ${list.title}`}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-slate-400 hover:text-slate-100 cursor-pointer transition-opacity"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    <span className="text-xs text-slate-400 tabular-nums min-w-[18px] text-left">
                      {formatNumberFa(list.active_count)}
                    </span>
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              onClick={openCreateListModal}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-teal-300 hover:bg-slate-800/70 transition-colors cursor-pointer mt-1"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>ساخت لیست جدید</span>
            </button>
          </div>

          <TodoMiniCalendar
            tasks={calendarScopedTasks}
            selectedDate={selectedDateFilter}
            onSelectDate={(iso) => {
              setSelectedDateFilter(iso);
              if (displayMode !== 'list') setDisplayMode('list');
            }}
          />
        </aside>

        {/* Center Active Tasks Workspace */}
        <section className="rounded-2xl border border-slate-800/90 bg-slate-900/95 shadow-lg shadow-slate-950/40 overflow-hidden min-w-0">
          {/* Workspace Header */}
          <div className="px-4 sm:px-5 py-4 border-b border-slate-800/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {activeCustomList ? (
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: activeCustomList.color }}
                  />
                ) : (
                  <ListTodo className="w-5 h-5 text-teal-400 shrink-0" />
                )}
                <h2 className="text-base sm:text-lg font-bold text-slate-50 truncate">
                  {activeHeading}
                </h2>
                <span className="text-xs text-slate-400 tabular-nums">
                  · {formatNumberFa(activeTasks.length)} کار فعال
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* List / Monthly Calendar Toggle */}
                <div
                  role="group"
                  aria-label="حالت نمایش"
                  className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-950 p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setDisplayMode('list')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      displayMode === 'list'
                        ? 'bg-teal-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <ListTodo className="w-3.5 h-3.5" />
                    <span>لیست</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDisplayMode('calendar')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      displayMode === 'calendar'
                        ? 'bg-teal-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span>تقویم ماهانه</span>
                  </button>
                </div>

                {activeCustomList && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditListModal(activeCustomList)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:border-teal-500/50 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>ویرایش لیست</span>
                    </button>
                    {lists.length > 1 && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteList(activeCustomList.id)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer transition-colors ${
                          confirmDeleteListId === activeCustomList.id
                            ? 'border-rose-600 bg-rose-600 text-white'
                            : 'border-slate-700 bg-slate-800 text-rose-400 hover:border-rose-700/60'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>
                          {confirmDeleteListId === activeCustomList.id
                            ? 'تایید حذف'
                            : 'حذف لیست'}
                        </span>
                      </button>
                    )}
                  </>
                )}

                {filteredTasks.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-teal-500/50 hover:text-teal-300 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">خروجی اکسل (CSV)</span>
                    <span className="sm:hidden">CSV</span>
                  </button>
                )}
              </div>
            </div>

            {selectedDateFilter && displayMode === 'list' && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-500/35 bg-teal-500/10 px-3 py-1.5 text-xs text-teal-200">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <CalendarDays className="w-3.5 h-3.5 text-teal-400" />
                  <span>
                    نمایش کارهای دارای سررسید در تاریخ{' '}
                    <strong>{formatJalaliDate(selectedDateFilter, true)}</strong>
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedDateFilter(null)}
                  className="inline-flex items-center gap-1 text-teal-300 hover:text-white underline cursor-pointer shrink-0"
                >
                  <span>نمایش همه</span>
                </button>
              </div>
            )}

            {/* Search & Sort Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="جستجو در عنوان کار، زیرکار یا یادداشت..."
                  className="w-full min-h-[38px] rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 pr-9 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                />
                <Search className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  aria-label="فیلتر بر اساس اولویت"
                  value={priorityFilter}
                  onChange={(e) =>
                    setPriorityFilter(e.target.value as 'all' | TodoPriority)
                  }
                  className="min-h-[38px] rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-200"
                >
                  <option value="all">همه اولویت‌ها</option>
                  <option value="high">اولویت بالا</option>
                  <option value="medium">اولویت متوسط</option>
                  <option value="low">اولویت کم</option>
                </select>

                {displayMode === 'list' && (
                  <select
                    aria-label="مرتب‌سازی کارها"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortMode)}
                    className="min-h-[38px] rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-200"
                  >
                    <option value="manual">ترتیب دستی (دلخواه)</option>
                    <option value="due_date">مرتب‌سازی بر اساس سررسید</option>
                    <option value="priority">مرتب‌سازی بر اساس اولویت</option>
                    <option value="newest">جدیدترین‌ها</option>
                  </select>
                )}
              </div>
            </div>
          </div>

          {/* Quick-Add Composer (Google Tasks style) */}
          <form
            onSubmit={handleQuickAdd}
            className="px-4 sm:px-5 py-3.5 border-b border-slate-800/80 bg-slate-950/45 space-y-3"
          >
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  ref={quickInputRef}
                  type="text"
                  value={quickTitle}
                  onFocus={() => setQuickExpanded(true)}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  maxLength={200}
                  placeholder="افزودن کار جدید... (Enter برای ثبت سریع)"
                  className="w-full min-h-[42px] rounded-xl border border-slate-700/80 bg-slate-900 px-3.5 py-2 pr-10 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                />
                <Plus className="w-4 h-4 text-teal-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <button
                type="button"
                onClick={() => setQuickExpanded((prev) => !prev)}
                title="تنظیم تاریخ، اولویت و جزئیات"
                aria-label="تنظیم تاریخ، اولویت و جزئیات"
                className={`min-h-[42px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                  quickExpanded
                    ? 'border-teal-500/40 bg-teal-500/12 text-teal-300'
                    : 'border-slate-700/80 bg-slate-900 text-slate-300 hover:text-slate-100'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">جزئیات</span>
              </button>

              <button
                type="submit"
                disabled={saving || !quickTitle.trim()}
                className="min-h-[42px] px-4 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer shrink-0"
              >
                افزودن
              </button>
            </div>

            {quickExpanded && (
              <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setQuickDueDate((d) => (d === todayIso ? '' : todayIso))
                    }
                    className={`px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                      quickDueDate === todayIso
                        ? 'border-teal-500/40 bg-teal-500/15 text-teal-300'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    امروز
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setQuickDueDate((d) =>
                        d === tomorrowIso ? '' : tomorrowIso
                      )
                    }
                    className={`px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                      quickDueDate === tomorrowIso
                        ? 'border-teal-500/40 bg-teal-500/15 text-teal-300'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    فردا
                  </button>

                  <div className="w-44">
                    <JalaliDatePicker
                      value={quickDueDate}
                      onChange={(iso) => setQuickDueDate(iso)}
                      placeholder="تاریخ دلخواه"
                      allowClear
                    />
                  </div>

                  {quickDueDate && (
                    <input
                      type="time"
                      value={quickDueTime}
                      onChange={(e) => setQuickDueTime(e.target.value)}
                      dir="ltr"
                      aria-label="ساعت سررسید"
                      className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 tabular-nums"
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => setQuickStarred((s) => !s)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                      quickStarred
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    <Star
                      className={`w-3.5 h-3.5 ${
                        quickStarred ? 'fill-amber-400 text-amber-400' : ''
                      }`}
                    />
                    <span>ستاره‌دار</span>
                  </button>

                  <div
                    role="group"
                    aria-label="انتخاب اولویت کار"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 p-1"
                  >
                    <span className="inline-flex items-center gap-1 px-1.5 text-[11px] text-slate-400">
                      <Flag className="w-3 h-3" />
                      <span>اولویت:</span>
                    </span>
                    {(['low', 'medium', 'high'] as const).map((level) => (
                      <button
                        key={level}
                        type="button"
                        onClick={() => setQuickPriority(level)}
                        className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                          quickPriority === level
                            ? PRIORITY_META[level].activeBtnClass
                            : 'border-transparent text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {PRIORITY_META[level].shortLabel}
                      </button>
                    ))}
                  </div>

                  <select
                    aria-label="تکرار کار"
                    value={quickRecurrence}
                    onChange={(e) => {
                      const next = e.target.value as TodoRecurrence;
                      setQuickRecurrence(next);
                      if (next !== 'none' && !quickDueDate) {
                        setQuickDueDate(todayIso);
                      }
                    }}
                    className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200"
                  >
                    <option value="none">تکرار: بدون تکرار</option>
                    <option value="daily">تکرار: روزانه</option>
                    <option value="weekly">تکرار: هفتگی</option>
                    <option value="monthly">تکرار: ماهانه</option>
                  </select>

                  {lists.length > 1 && activeView.type !== 'list' && (
                    <select
                      aria-label="لیست مقصد"
                      value={effectiveQuickListId ?? ''}
                      onChange={(e) =>
                        setQuickListIdOverride(Number(e.target.value))
                      }
                      className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200"
                    >
                      {lists.map((l) => (
                        <option key={l.id} value={l.id}>
                          لیست: {l.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <input
                  type="text"
                  value={quickNotes}
                  onChange={(e) => setQuickNotes(e.target.value)}
                  maxLength={2000}
                  placeholder="یادداشت کوتاه یا جزئیات این کار (اختیاری)..."
                  className="w-full min-h-[36px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
              </div>
            )}
          </form>

          {/* Workspace Content: Calendar View or Task List */}
          {displayMode === 'calendar' ? (
            loading ? (
              <div className="p-4 sm:p-5 space-y-2.5">
                <div className="h-10 rounded-xl bg-slate-800/70 animate-pulse" />
                <div className="h-72 rounded-xl bg-slate-800/70 animate-pulse" />
              </div>
            ) : (
              <TodoMonthCalendar
                tasks={calendarScopedTasks}
                selectedTaskId={selectedTaskId}
                saving={saving}
                onSelectTask={(taskId) =>
                  setSelectedTaskId((prev) => (prev === taskId ? null : taskId))
                }
                onToggleComplete={(task) =>
                  handleUpdateTask(task.id, { is_completed: !task.is_completed })
                }
                onToggleStar={(task) =>
                  handleUpdateTask(task.id, { is_starred: !task.is_starred })
                }
                onQuickAddForDate={(isoDate) => {
                  setQuickDueDate(isoDate);
                  setQuickExpanded(true);
                  quickInputRef.current?.focus();
                }}
              />
            )
          ) : (
            <div className="p-4 sm:p-5 space-y-3">
              {loading ? (
                <div className="space-y-2.5">
                  <div className="h-14 rounded-xl bg-slate-800/70 animate-pulse" />
                  <div className="h-14 rounded-xl bg-slate-800/70 animate-pulse" />
                  <div className="h-14 rounded-xl bg-slate-800/70 animate-pulse" />
                </div>
            ) : activeTasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/35 p-8 text-center space-y-2.5">
                <CheckCircle2 className="w-9 h-9 text-teal-400/80 mx-auto" />
                <div className="text-sm font-semibold text-slate-200">
                  {searchQuery
                    ? 'هیچ کاری مطابق جستجوی شما یافت نشد.'
                    : completedTasks.length > 0
                    ? 'آفرین! تمام کارهای این بخش انجام شده‌اند.'
                    : 'هنوز کاری در این بخش ثبت نشده است.'}
                </div>
                <p className="text-xs text-slate-400">
                  از کادر بالا می‌توانید کار جدید، تاریخ سررسید شمسی و زیرکار اضافه کنید.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <AnimatePresence initial={false}>
                  {activeTasks.map((task, idx) => {
                    const isSelected = selectedTaskId === task.id;
                    const doneSubtasks = task.subtasks.filter(
                      (s) => s.is_completed
                    ).length;

                    return (
                      <motion.div
                        key={task.id}
                        layout
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16 }}
                        draggable={canManualReorder}
                        onDragStart={() => setDraggedTaskId(task.id)}
                        onDragOver={(e) => {
                          if (canManualReorder) e.preventDefault();
                        }}
                        onDrop={() => {
                          if (canManualReorder) handleDropOnTask(task.id);
                        }}
                        className={`rounded-xl border transition-colors ${
                          isSelected
                            ? 'border-teal-500/50 bg-teal-950/20'
                            : draggedTaskId === task.id
                            ? 'border-teal-500/40 bg-slate-950/80 opacity-60'
                            : 'border-slate-800/90 bg-slate-950/50 hover:border-slate-700'
                        }`}
                      >
                        <div className="px-3.5 py-3 flex items-start gap-3">
                          {canManualReorder && (
                            <span
                              title="کشیدن برای جابه‌جایی ترتیب"
                              className="hidden sm:inline-flex pt-0.5 text-slate-600 hover:text-slate-400 cursor-grab active:cursor-grabbing shrink-0"
                            >
                              <GripVertical className="w-4 h-4" />
                            </span>
                          )}

                          {/* Complete Checkbox */}
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateTask(task.id, { is_completed: true })
                            }
                            aria-label={`تکمیل کار ${task.title}`}
                            className="mt-0.5 w-5 h-5 rounded-full border-2 border-slate-500 hover:border-teal-400 hover:bg-teal-500/15 flex items-center justify-center transition-colors shrink-0 cursor-pointer group"
                          >
                            <Check className="w-3 h-3 text-teal-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                          </button>

                          {/* Main Clickable Content */}
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedTaskId((prev) =>
                                prev === task.id ? null : task.id
                              )
                            }
                            className="flex-1 min-w-0 text-right space-y-1 cursor-pointer"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-slate-100 leading-snug">
                                {task.title}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                                  PRIORITY_META[task.priority].badgeClass
                                }`}
                              >
                                <Flag className="w-3 h-3 shrink-0" />
                                <span>{PRIORITY_META[task.priority].label}</span>
                              </span>
                            </div>

                            {(task.due_date ||
                              task.recurrence !== 'none' ||
                              task.notes ||
                              task.subtasks.length > 0 ||
                              activeView.type !== 'list') && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                                {renderDueBadgeText(task)}

                                {task.recurrence !== 'none' && (
                                  <span className="inline-flex items-center gap-1 text-teal-300/90 font-medium">
                                    <Repeat className="w-3 h-3 shrink-0" />
                                    <span>{RECURRENCE_LABELS[task.recurrence]}</span>
                                  </span>
                                )}

                                {activeView.type !== 'list' && (
                                  <span className="inline-flex items-center gap-1.5">
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: task.list_color }}
                                    />
                                    <span>{task.list_title}</span>
                                  </span>
                                )}

                                {task.subtasks.length > 0 && (
                                  <span className="inline-flex items-center gap-1 tabular-nums text-slate-300">
                                    <ListTree className="w-3 h-3 text-teal-400" />
                                    <span>
                                      {formatNumberFa(doneSubtasks)} از{' '}
                                      {formatNumberFa(task.subtasks.length)} زیرکار
                                    </span>
                                  </span>
                                )}

                                {task.notes && (
                                  <span className="inline-flex items-center gap-1 max-w-[260px] truncate text-slate-400">
                                    <AlignRight className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{task.notes}</span>
                                  </span>
                                )}
                              </div>
                            )}
                          </button>

                          {/* Row Action Buttons */}
                          <div className="flex items-center gap-1 shrink-0">
                            {canManualReorder && (
                              <div className="hidden sm:flex items-center gap-0.5">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveStep(task.id, 'up')}
                                  title="انتقال به بالا"
                                  aria-label="انتقال به بالا"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-slate-800 disabled:opacity-25 cursor-pointer"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === activeTasks.length - 1}
                                  onClick={() => handleMoveStep(task.id, 'down')}
                                  title="انتقال به پایین"
                                  aria-label="انتقال به پایین"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-slate-800 disabled:opacity-25 cursor-pointer"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setInlineSubtaskParentId((prev) =>
                                  prev === task.id ? null : task.id
                                );
                                setInlineSubtaskText('');
                              }}
                              title="افزودن زیرکار"
                              aria-label="افزودن زیرکار"
                              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                inlineSubtaskParentId === task.id
                                  ? 'text-teal-300 bg-teal-500/15'
                                  : 'text-slate-400 hover:text-teal-300 hover:bg-slate-800'
                              }`}
                            >
                              <CornerDownLeft className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateTask(task.id, {
                                  is_starred: !task.is_starred,
                                })
                              }
                              title={
                                task.is_starred ? 'حذف ستاره' : 'ستاره‌دار کردن'
                              }
                              aria-label={
                                task.is_starred ? 'حذف ستاره' : 'ستاره‌دار کردن'
                              }
                              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                task.is_starred
                                  ? 'text-amber-400 hover:bg-amber-500/10'
                                  : 'text-slate-400 hover:text-amber-300 hover:bg-slate-800'
                              }`}
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  task.is_starred ? 'fill-amber-400' : ''
                                }`}
                              />
                            </button>
                          </div>
                        </div>

                        {/* Subtasks + Inline Quick Subtask Input */}
                        {(task.subtasks.length > 0 ||
                          inlineSubtaskParentId === task.id) && (
                          <div className="pr-10 pl-4 pb-3 space-y-1.5">
                            <div className="pr-3 border-r border-slate-800 space-y-1.5">
                              {task.subtasks.map((sub) => (
                                <div
                                  key={sub.id}
                                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/60 px-2.5 py-1.5 text-xs"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleUpdateTask(sub.id, {
                                        is_completed: !sub.is_completed,
                                      })
                                    }
                                    className="flex items-center gap-2 min-w-0 flex-1 text-right cursor-pointer"
                                  >
                                    <span
                                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                        sub.is_completed
                                          ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                                          : 'border-slate-500 hover:border-teal-400'
                                      }`}
                                    >
                                      {sub.is_completed && (
                                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                                      )}
                                    </span>
                                    <span
                                      className={`truncate ${
                                        sub.is_completed
                                          ? 'line-through text-slate-500'
                                          : 'text-slate-200'
                                      }`}
                                    >
                                      {sub.title}
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteTask(sub.id)}
                                    aria-label={`حذف زیرکار ${sub.title}`}
                                    className="p-1 rounded text-slate-500 hover:text-rose-400 cursor-pointer"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ))}

                              {inlineSubtaskParentId === task.id && (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    void handleAddSubtask(
                                      task.id,
                                      inlineSubtaskText
                                    );
                                  }}
                                  className="flex items-center gap-2 pt-1"
                                >
                                  <input
                                    type="text"
                                    autoFocus
                                    value={inlineSubtaskText}
                                    onChange={(e) =>
                                      setInlineSubtaskText(e.target.value)
                                    }
                                    maxLength={200}
                                    placeholder="عنوان زیرکار را بنویسید..."
                                    className="flex-1 min-h-[34px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                                  />
                                  <button
                                    type="submit"
                                    disabled={saving || !inlineSubtaskText.trim()}
                                    className="min-h-[34px] rounded-lg bg-teal-600 px-3 py-1 text-xs font-medium text-white hover:bg-teal-500 disabled:opacity-50 cursor-pointer"
                                  >
                                    ثبت
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setInlineSubtaskParentId(null)}
                                    className="min-h-[34px] rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                                  >
                                    لغو
                                  </button>
                                </form>
                              )}
                            </div>
                          </div>
                        )}
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            )}

            {/* Collapsible Completed Tasks Section */}
            {!loading && completedTasks.length > 0 && (
              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setCompletedExpanded((prev) => !prev)}
                    className="inline-flex items-center gap-2 text-xs font-semibold text-slate-300 hover:text-slate-100 py-1 cursor-pointer"
                  >
                    {completedExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                    <span>
                      تکمیل‌شده ({formatNumberFa(completedTasks.length)})
                    </span>
                  </button>

                  <div className="flex items-center gap-2">
                    {confirmClearCompleted && (
                      <button
                        type="button"
                        onClick={() => setConfirmClearCompleted(false)}
                        className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        انصراف
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleClearCompleted()}
                      disabled={saving}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                        confirmClearCompleted
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-400 hover:text-rose-300 hover:bg-slate-800/70'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>
                        {confirmClearCompleted
                          ? 'تایید حذف همه تکمیل‌شده‌ها'
                          : 'پاکسازی تکمیل‌شده‌ها'}
                      </span>
                    </button>
                  </div>
                </div>

                {completedExpanded && (
                  <div className="space-y-1.5">
                    {completedTasks.map((task) => (
                      <div
                        key={task.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/70 bg-slate-950/35 px-3.5 py-2.5 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            void handleUpdateTask(task.id, {
                              is_completed: false,
                            })
                          }
                          aria-label={`بازگرداندن کار ${task.title}`}
                          className="w-5 h-5 rounded-full border border-emerald-500 bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setSelectedTaskId(task.id)}
                          className="flex-1 min-w-0 text-right cursor-pointer"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm text-slate-500 line-through truncate">
                              {task.title}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium opacity-75 ${
                                PRIORITY_META[task.priority].badgeClass
                              }`}
                            >
                              <Flag className="w-2.5 h-2.5 shrink-0" />
                              <span>{PRIORITY_META[task.priority].shortLabel}</span>
                            </span>
                          </div>
                          {(task.due_date || task.recurrence !== 'none') && (
                            <div className="flex items-center gap-2 text-[11px] text-slate-600 tabular-nums">
                              {task.due_date && (
                                <span>{formatJalaliDate(task.due_date)}</span>
                              )}
                              {task.recurrence !== 'none' && (
                                <span className="inline-flex items-center gap-1 text-slate-500">
                                  <Repeat className="w-3 h-3" />
                                  <span>{RECURRENCE_LABELS[task.recurrence]}</span>
                                </span>
                              )}
                            </div>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDeleteTask(task.id)}
                          disabled={saving}
                          aria-label={`حذف کار ${task.title}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            </div>
          )}
        </section>

        {/* Desktop Side Detail Inspector */}
        {selectedTask && (
          <div className="hidden xl:block sticky top-20">
            <TaskDetailPanel
              key={selectedTask.id}
              task={selectedTask}
              lists={lists}
              saving={saving}
              onClose={() => setSelectedTaskId(null)}
              onUpdateTask={handleUpdateTask}
              onDeleteTask={handleDeleteTask}
              onAddSubtask={handleAddSubtask}
            />
          </div>
        )}
      </div>

      {/* Mobile / Tablet / Laptop (< xl) Detail Inspector Modal */}
      {selectedTask && (
        <div
          className="xl:hidden fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="جزئیات و ویرایش کار"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <TaskDetailPanel
              key={selectedTask.id}
              task={selectedTask}
              lists={lists}
              saving={saving}
              onClose={() => setSelectedTaskId(null)}
              onUpdateTask={handleUpdateTask}
              onDeleteTask={handleDeleteTask}
              onAddSubtask={handleAddSubtask}
            />
          </div>
        </div>
      )}

      {/* List Create / Edit Modal */}
      {listModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingList ? 'ویرایش لیست کارها' : 'ایجاد لیست جدید'}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800">
              <h3 className="text-base font-bold text-slate-100">
                {editingList ? 'ویرایش نام و رنگ لیست' : 'ساخت لیست کار جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setListModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveList} className="p-5 space-y-4">
              {listFormError && (
                <div className="rounded-lg border border-rose-800/70 bg-rose-950/50 p-3 text-xs text-rose-200">
                  {listFormError}
                </div>
              )}

              <div>
                <label
                  htmlFor="todo-list-title"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  نام لیست
                </label>
                <input
                  id="todo-list-title"
                  type="text"
                  value={listFormTitle}
                  onChange={(e) => setListFormTitle(e.target.value)}
                  maxLength={60}
                  placeholder="مثلاً: کارهای بانکی، خریدهای خانه، پروژه‌ها"
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                  required
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-300 mb-2">
                  رنگ مشخصه لیست
                </span>
                <div className="flex flex-wrap items-center gap-2.5">
                  {LIST_COLOR_OPTIONS.map((opt) => (
                    <button
                      key={opt.hex}
                      type="button"
                      onClick={() => setListFormColor(opt.hex)}
                      aria-label={opt.label}
                      title={opt.label}
                      className={`w-8 h-8 rounded-full border-2 flex items-center justify-center transition-transform cursor-pointer ${
                        listFormColor === opt.hex
                          ? 'border-white scale-110'
                          : 'border-transparent hover:scale-105'
                      }`}
                      style={{ backgroundColor: opt.hex }}
                    >
                      {listFormColor === opt.hex && (
                        <Check className="w-4 h-4 text-slate-950 stroke-[3]" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setListModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-xs sm:text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-xs sm:text-sm font-semibold text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
                >
                  {saving
                    ? 'در حال ذخیره...'
                    : editingList
                    ? 'ذخیره تغییرات'
                    : 'ساخت لیست'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
