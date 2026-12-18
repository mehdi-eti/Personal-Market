'use client';

import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Flag,
  ListTree,
  Plus,
  Repeat,
  Star,
  X,
} from 'lucide-react';
import {
  formatJalaliDate,
  formatNumberFa,
  getJalaliWeekday,
  getTehranIsoDate,
  isoDateToJalali,
  JALALI_MONTH_NAMES,
  jalaliMonthLength,
  jalaliToIsoDate,
  PERSIAN_WEEKDAYS_SHORT,
  toPersianDigits,
} from '@/lib/jalali';
import { RECURRENCE_LABELS } from '@/lib/todo-recurrence';
import type { TodoPriority, TodoTask } from '@/types/finance';

const PRIORITY_DOT_CLASS: Record<TodoPriority, string> = {
  high: 'bg-rose-400',
  medium: 'bg-amber-400',
  low: 'bg-sky-400',
};

const PRIORITY_CHIP_CLASS: Record<TodoPriority, string> = {
  high: 'border-rose-500/35 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25',
  medium:
    'border-amber-500/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25',
  low: 'border-sky-500/30 bg-sky-500/12 text-sky-200 hover:bg-sky-500/22',
};

const PRIORITY_BADGE_CLASS: Record<TodoPriority, string> = {
  high: 'border-rose-500/35 bg-rose-500/15 text-rose-300',
  medium: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
  low: 'border-sky-500/30 bg-sky-500/12 text-sky-300',
};

const PRIORITY_LABEL: Record<TodoPriority, string> = {
  high: 'بالا',
  medium: 'متوسط',
  low: 'کم',
};

const PRIORITY_RANK: Record<TodoPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

function groupTasksByDueDate(tasks: TodoTask[]): Map<string, TodoTask[]> {
  const map = new Map<string, TodoTask[]>();
  for (const task of tasks) {
    if (!task.due_date) continue;
    const key = task.due_date.slice(0, 10);
    const list = map.get(key) ?? [];
    list.push(task);
    map.set(key, list);
  }
  for (const [, list] of map) {
    list.sort((a, b) => {
      if (a.is_completed !== b.is_completed) {
        return a.is_completed ? 1 : -1;
      }
      const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (pDiff !== 0) return pDiff;
      return (a.due_time ?? '').localeCompare(b.due_time ?? '');
    });
  }
  return map;
}

interface TodoMiniCalendarProps {
  tasks: TodoTask[];
  selectedDate: string | null;
  onSelectDate: (isoDate: string | null) => void;
}

export function TodoMiniCalendar({
  tasks,
  selectedDate,
  onSelectDate,
}: TodoMiniCalendarProps) {
  const todayIso = getTehranIsoDate();
  const initialJ = isoDateToJalali(selectedDate || todayIso);

  const [viewYear, setViewYear] = useState(initialJ.jy);
  const [viewMonth, setViewMonth] = useState(initialJ.jm);

  const tasksByDate = useMemo(() => groupTasksByDueDate(tasks), [tasks]);
  const daysInMonth = jalaliMonthLength(viewYear, viewMonth);
  const startWeekday = getJalaliWeekday(viewYear, viewMonth, 1);

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const jumpToToday = () => {
    const j = isoDateToJalali(todayIso);
    setViewYear(j.jy);
    setViewMonth(j.jm);
    onSelectDate(todayIso);
  };

  return (
    <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
      <div className="px-1 flex items-center justify-between gap-1">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
          <CalendarDays className="w-3.5 h-3.5 text-teal-400" />
          <span>تقویم سررسیدها</span>
        </span>
        <button
          type="button"
          onClick={jumpToToday}
          className="text-[11px] font-medium text-teal-400 hover:text-teal-300 cursor-pointer"
        >
          امروز
        </button>
      </div>

      <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-2.5 space-y-2">
        {/* Month Header */}
        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={prevMonth}
            aria-label="ماه قبل"
            className="p-1 rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-semibold text-slate-200 tabular-nums">
            {JALALI_MONTH_NAMES[viewMonth - 1]} {toPersianDigits(viewYear)}
          </span>
          <button
            type="button"
            onClick={nextMonth}
            aria-label="ماه بعد"
            className="p-1 rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Weekday Labels */}
        <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-medium text-slate-500">
          {PERSIAN_WEEKDAYS_SHORT.map((w) => (
            <div key={w} className="py-0.5">
              {w}
            </div>
          ))}
        </div>

        {/* Days Grid */}
        <div className="grid grid-cols-7 gap-0.5">
          {Array.from({ length: startWeekday }).map((_, idx) => (
            <div key={`mini-empty-${idx}`} className="h-8" />
          ))}

          {Array.from({ length: daysInMonth }, (_, idx) => idx + 1).map((day) => {
            const iso = jalaliToIsoDate(viewYear, viewMonth, day);
            const dayTasks = tasksByDate.get(iso) ?? [];
            const activeDayTasks = dayTasks.filter((t) => !t.is_completed);
            const completedDayCount = dayTasks.length - activeDayTasks.length;
            const isSelected = selectedDate === iso;
            const isToday = todayIso === iso;

            const dotColors = activeDayTasks
              .slice(0, 3)
              .map((t) => PRIORITY_DOT_CLASS[t.priority]);
            if (dotColors.length === 0 && completedDayCount > 0) {
              dotColors.push('bg-emerald-400/70');
            }

            const tooltip =
              dayTasks.length > 0
                ? `${formatNumberFa(activeDayTasks.length)} کار فعال${
                    completedDayCount > 0
                      ? ` · ${formatNumberFa(completedDayCount)} تکمیل‌شده`
                      : ''
                  }`
                : undefined;

            return (
              <button
                key={day}
                type="button"
                title={tooltip}
                onClick={() => onSelectDate(isSelected ? null : iso)}
                className={`h-8 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[11px] tabular-nums transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-teal-600 text-white font-semibold'
                    : isToday
                    ? 'border border-teal-500/70 bg-teal-500/10 text-teal-300 font-semibold hover:bg-teal-500/20'
                    : dayTasks.length > 0
                    ? 'text-slate-100 hover:bg-slate-800/80 font-medium'
                    : 'text-slate-400 hover:bg-slate-800/50'
                }`}
              >
                <span className="leading-none">{toPersianDigits(day)}</span>
                {dotColors.length > 0 ? (
                  <span className="flex items-center gap-0.5">
                    {dotColors.map((dotClass, i) => (
                      <span
                        key={i}
                        className={`w-1 h-1 rounded-full ${
                          isSelected ? 'bg-white' : dotClass
                        }`}
                      />
                    ))}
                  </span>
                ) : (
                  <span className="h-1" />
                )}
              </button>
            );
          })}
        </div>

        {selectedDate && (
          <div className="pt-1.5 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-teal-300 tabular-nums truncate">
              فیلتر: {formatJalaliDate(selectedDate)}
            </span>
            <button
              type="button"
              onClick={() => onSelectDate(null)}
              className="inline-flex items-center gap-0.5 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
              <span>حذف</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

interface TodoMonthCalendarProps {
  tasks: TodoTask[];
  selectedTaskId: number | null;
  saving: boolean;
  onSelectTask: (taskId: number) => void;
  onToggleComplete: (task: TodoTask) => Promise<void>;
  onToggleStar: (task: TodoTask) => Promise<void>;
  onQuickAddForDate: (isoDate: string) => void;
}

export function TodoMonthCalendar({
  tasks,
  selectedTaskId,
  saving,
  onSelectTask,
  onToggleComplete,
  onToggleStar,
  onQuickAddForDate,
}: TodoMonthCalendarProps) {
  const todayIso = getTehranIsoDate();
  const todayJ = isoDateToJalali(todayIso);

  const [viewYear, setViewYear] = useState(todayJ.jy);
  const [viewMonth, setViewMonth] = useState(todayJ.jm);
  const [selectedDayIso, setSelectedDayIso] = useState<string>(todayIso);
  const [showCompleted, setShowCompleted] = useState(true);

  const visibleTasks = useMemo(() => {
    return showCompleted ? tasks : tasks.filter((t) => !t.is_completed);
  }, [showCompleted, tasks]);

  const tasksByDate = useMemo(
    () => groupTasksByDueDate(visibleTasks),
    [visibleTasks]
  );

  const daysInMonth = jalaliMonthLength(viewYear, viewMonth);
  const startWeekday = getJalaliWeekday(viewYear, viewMonth, 1);

  const monthStats = useMemo(() => {
    let active = 0;
    let completed = 0;
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = jalaliToIsoDate(viewYear, viewMonth, d);
      const list = tasksByDate.get(iso) ?? [];
      for (const item of list) {
        if (item.is_completed) completed += 1;
        else active += 1;
      }
    }
    return { active, completed };
  }, [daysInMonth, tasksByDate, viewMonth, viewYear]);

  const selectedDayTasks = useMemo(() => {
    return tasksByDate.get(selectedDayIso) ?? [];
  }, [selectedDayIso, tasksByDate]);

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const jumpToday = () => {
    const j = isoDateToJalali(todayIso);
    setViewYear(j.jy);
    setViewMonth(j.jm);
    setSelectedDayIso(todayIso);
  };

  return (
    <div className="p-4 sm:p-5 space-y-4">
      {/* Calendar Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={prevMonth}
            aria-label="ماه قبل"
            className="p-2 rounded-lg border border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 hover:text-white cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-slate-100">
              {JALALI_MONTH_NAMES[viewMonth - 1]} {toPersianDigits(viewYear)}
            </h3>
            <span className="text-xs text-slate-400 tabular-nums">
              ({formatNumberFa(monthStats.active)} کار فعال)
            </span>
          </div>

          <button
            type="button"
            onClick={nextMonth}
            aria-label="ماه بعد"
            className="p-2 rounded-lg border border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 hover:text-white cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCompleted((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
              showCompleted
                ? 'border-teal-500/40 bg-teal-500/12 text-teal-300'
                : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
            }`}
          >
            {showCompleted ? 'نمایش تکمیل‌شده‌ها: روشن' : 'نمایش تکمیل‌شده‌ها: خاموش'}
          </button>

          <button
            type="button"
            onClick={jumpToday}
            className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-xs font-medium text-teal-300 hover:border-teal-500/50 cursor-pointer"
          >
            برو به امروز
          </button>
        </div>
      </div>

      {/* Color Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-rose-400" />
          <span>اولویت بالا</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-amber-400" />
          <span>اولویت متوسط</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-sky-400" />
          <span>اولویت کم</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-400/80" />
          <span>تکمیل‌شده</span>
        </span>
      </div>

      {/* Calendar Grid */}
      <div className="rounded-xl border border-slate-800 overflow-hidden bg-slate-950/60">
        <div className="grid grid-cols-7 border-b border-slate-800 bg-slate-900/90 text-center text-[11px] sm:text-xs font-semibold text-slate-400">
          {PERSIAN_WEEKDAYS_SHORT.map((w) => (
            <div key={w} className="py-2 border-l last:border-l-0 border-slate-800/70">
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {Array.from({ length: startWeekday }).map((_, idx) => (
            <div
              key={`cal-empty-${idx}`}
              className="min-h-[58px] sm:min-h-[106px] border-b border-l border-slate-800/60 bg-slate-950/80"
            />
          ))}

          {Array.from({ length: daysInMonth }, (_, idx) => idx + 1).map((day) => {
            const iso = jalaliToIsoDate(viewYear, viewMonth, day);
            const dayTasks = tasksByDate.get(iso) ?? [];
            const activeCount = dayTasks.filter((t) => !t.is_completed).length;
            const isToday = iso === todayIso;
            const isSelected = iso === selectedDayIso;
            const isPastWithActive = iso < todayIso && activeCount > 0;

            const previewTasks = dayTasks.slice(0, 3);
            const overflowCount = Math.max(0, dayTasks.length - 3);

            return (
              <div
                key={day}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedDayIso(iso)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedDayIso(iso);
                  }
                }}
                className={`group min-h-[58px] sm:min-h-[106px] p-1 sm:p-1.5 border-b border-l border-slate-800/70 text-right flex flex-col gap-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500 ${
                  isSelected
                    ? 'bg-teal-950/35 ring-1 ring-inset ring-teal-500/50'
                    : isToday
                    ? 'bg-slate-900/80'
                    : 'bg-slate-950/40 hover:bg-slate-900/55'
                }`}
              >
                {/* Day Header */}
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`inline-flex items-center justify-center min-w-[22px] h-[22px] px-1 rounded-md text-[11px] tabular-nums ${
                      isToday
                        ? 'bg-teal-600 text-white font-bold'
                        : isPastWithActive
                        ? 'text-rose-300 font-semibold'
                        : 'text-slate-300 font-medium'
                    }`}
                  >
                    {toPersianDigits(day)}
                  </span>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedDayIso(iso);
                      onQuickAddForDate(iso);
                    }}
                    title={`افزودن کار در ${formatJalaliDate(iso)}`}
                    aria-label={`افزودن کار در ${formatJalaliDate(iso)}`}
                    className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded text-slate-400 hover:text-teal-300 hover:bg-slate-800 transition-opacity cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Mobile Dots Summary */}
                {dayTasks.length > 0 && (
                  <div className="sm:hidden flex flex-wrap items-center gap-0.5 pt-0.5">
                    {dayTasks.slice(0, 4).map((t) => (
                      <span
                        key={t.id}
                        className={`w-1.5 h-1.5 rounded-full ${
                          t.is_completed
                            ? 'bg-emerald-400/70'
                            : PRIORITY_DOT_CLASS[t.priority]
                        }`}
                      />
                    ))}
                    {dayTasks.length > 4 && (
                      <span className="text-[9px] text-slate-400 tabular-nums">
                        +{toPersianDigits(dayTasks.length - 4)}
                      </span>
                    )}
                  </div>
                )}

                {/* Desktop Task Chips */}
                <div className="hidden sm:flex flex-col gap-1 min-w-0">
                  {previewTasks.map((task) => {
                    const isTaskSelected = selectedTaskId === task.id;
                    return (
                      <button
                        key={task.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDayIso(iso);
                          onSelectTask(task.id);
                        }}
                        className={`w-full text-right rounded border px-1.5 py-0.5 text-[11px] leading-tight truncate flex items-center gap-1 transition-colors cursor-pointer ${
                          task.is_completed
                            ? 'border-slate-800 bg-slate-900/70 text-slate-500 line-through'
                            : PRIORITY_CHIP_CLASS[task.priority]
                        } ${isTaskSelected ? 'ring-1 ring-teal-400' : ''}`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            task.is_completed
                              ? 'bg-emerald-500/70'
                              : PRIORITY_DOT_CLASS[task.priority]
                          }`}
                        />
                        {task.due_time && (
                          <span className="text-[10px] opacity-80 tabular-nums shrink-0">
                            {toPersianDigits(task.due_time)}
                          </span>
                        )}
                        <span className="truncate flex-1">{task.title}</span>
                        {task.recurrence !== 'none' && (
                          <Repeat className="w-2.5 h-2.5 shrink-0 opacity-80" />
                        )}
                      </button>
                    );
                  })}

                  {overflowCount > 0 && (
                    <span className="text-[10px] text-slate-400 px-1 tabular-nums">
                      +{formatNumberFa(overflowCount)} مورد دیگر
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Day Agenda */}
      <div className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-teal-400 shrink-0" />
            <h4 className="text-sm font-bold text-slate-100">
              برنامه روز {formatJalaliDate(selectedDayIso, true)}
            </h4>
            {selectedDayIso === todayIso && (
              <span className="rounded-md border border-teal-500/40 bg-teal-500/15 px-2 py-0.5 text-[11px] font-medium text-teal-300">
                امروز
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onQuickAddForDate(selectedDayIso)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>افزودن کار برای این روز</span>
          </button>
        </div>

        {selectedDayTasks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/40 px-4 py-5 text-center text-xs text-slate-400">
            کاری برای این تاریخ ثبت نشده است. از دکمه «افزودن کار برای این روز» می‌توانید کار جدید ثبت کنید.
          </div>
        ) : (
          <div className="space-y-2">
            {selectedDayTasks.map((task) => {
              const doneSubs = task.subtasks.filter((s) => s.is_completed).length;
              return (
                <div
                  key={task.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                    selectedTaskId === task.id
                      ? 'border-teal-500/50 bg-teal-950/20'
                      : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void onToggleComplete(task)}
                    aria-label={
                      task.is_completed
                        ? `بازگرداندن کار ${task.title}`
                        : `تکمیل کار ${task.title}`
                    }
                    className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                      task.is_completed
                        ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                        : 'border-slate-500 hover:border-teal-400'
                    }`}
                  >
                    {task.is_completed && <Check className="w-3 h-3 stroke-[3]" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectTask(task.id)}
                    className="flex-1 min-w-0 text-right space-y-1 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-xs sm:text-sm font-medium ${
                          task.is_completed
                            ? 'line-through text-slate-500'
                            : 'text-slate-100'
                        }`}
                      >
                        {task.title}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                          task.is_completed ? 'opacity-70' : ''
                        } ${PRIORITY_BADGE_CLASS[task.priority]}`}
                      >
                        <Flag className="w-2.5 h-2.5 shrink-0" />
                        <span>{PRIORITY_LABEL[task.priority]}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: task.list_color }}
                        />
                        <span>{task.list_title}</span>
                      </span>

                      {task.due_time && (
                        <span className="tabular-nums">
                          ساعت {toPersianDigits(task.due_time)}
                        </span>
                      )}

                      {task.recurrence !== 'none' && (
                        <span className="inline-flex items-center gap-1 text-teal-300">
                          <Repeat className="w-3 h-3" />
                          <span>{RECURRENCE_LABELS[task.recurrence]}</span>
                        </span>
                      )}

                      {task.subtasks.length > 0 && (
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <ListTree className="w-3 h-3 text-teal-400" />
                          <span>
                            {formatNumberFa(doneSubs)} از{' '}
                            {formatNumberFa(task.subtasks.length)} زیرکار
                          </span>
                        </span>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void onToggleStar(task)}
                    aria-label={task.is_starred ? 'حذف ستاره' : 'ستاره‌دار کردن'}
                    className={`p-1.5 rounded-lg cursor-pointer shrink-0 ${
                      task.is_starred
                        ? 'text-amber-400 hover:bg-amber-500/10'
                        : 'text-slate-500 hover:text-amber-300 hover:bg-slate-800'
                    }`}
                  >
                    <Star
                      className={`w-4 h-4 ${
                        task.is_starred ? 'fill-amber-400' : ''
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
