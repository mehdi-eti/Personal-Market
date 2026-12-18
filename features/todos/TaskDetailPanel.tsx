'use client';

import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Flag,
  FolderInput,
  ListTree,
  Plus,
  Repeat,
  Save,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import JalaliDatePicker from '@/components/ui/JalaliDatePicker';
import {
  addUtcDays,
  formatJalaliDate,
  formatNumberFa,
  getTehranIsoDate,
  toPersianDigits,
} from '@/lib/jalali';
import {
  computeNextRecurringDueDate,
  RECURRENCE_LABELS,
} from '@/lib/todo-recurrence';
import type {
  TodoList,
  TodoPriority,
  TodoRecurrence,
  TodoTask,
} from '@/types/finance';

interface TaskDetailPanelProps {
  task: TodoTask;
  lists: TodoList[];
  saving: boolean;
  onClose: () => void;
  onUpdateTask: (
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
  ) => Promise<void>;
  onDeleteTask: (taskId: number) => Promise<void>;
  onAddSubtask: (parentId: number, title: string) => Promise<void>;
}

export default function TaskDetailPanel({
  task,
  lists,
  saving,
  onClose,
  onUpdateTask,
  onDeleteTask,
  onAddSubtask,
}: TaskDetailPanelProps) {
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? '');
  const [dueDate, setDueDate] = useState(task.due_date ?? '');
  const [dueTime, setDueTime] = useState(task.due_time ?? '');
  const [priority, setPriority] = useState<TodoPriority>(task.priority);
  const [recurrence, setRecurrence] = useState<TodoRecurrence>(
    task.recurrence ?? 'none'
  );
  const [listId, setListId] = useState<number>(task.list_id);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const todayIso = getTehranIsoDate();
  const tomorrowIso = addUtcDays(todayIso, 1);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const hasPendingChanges =
    title.trim() !== task.title ||
    (notes.trim() || '') !== (task.notes ?? '') ||
    (dueDate || '') !== (task.due_date ?? '') ||
    (dueDate ? dueTime || '' : '') !== (task.due_time ?? '') ||
    priority !== task.priority ||
    recurrence !== (task.recurrence ?? 'none') ||
    listId !== task.list_id;

  const nextPreviewDue =
    recurrence !== 'none'
      ? computeNextRecurringDueDate(dueDate || todayIso, recurrence, todayIso)
      : null;

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || saving) return;

    await onUpdateTask(task.id, {
      title: cleanTitle,
      notes: notes.trim() || null,
      due_date: dueDate || null,
      due_time: dueDate && dueTime ? dueTime : null,
      priority,
      recurrence,
      list_id: listId,
    });
  };

  const handleQuickSubtaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newSubtaskTitle.trim();
    if (!clean || saving) return;
    await onAddSubtask(task.id, clean);
    setNewSubtaskTitle('');
  };

  const handleDeleteClick = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    await onDeleteTask(task.id);
  };

  const completedSubtasksCount = task.subtasks.filter((s) => s.is_completed).length;

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/95 shadow-xl shadow-slate-950/50 flex flex-col overflow-hidden">
      {/* Top Action Strip */}
      <div className="px-4 py-3 border-b border-slate-800/80 bg-slate-950/50 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              void onUpdateTask(task.id, { is_completed: !task.is_completed })
            }
            disabled={saving}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              task.is_completed
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700 bg-slate-800 text-slate-200 hover:border-teal-500/50 hover:text-teal-300'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            <span>{task.is_completed ? 'تکمیل شده' : 'علامت‌گذاری انجام شد'}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              void onUpdateTask(task.id, { is_starred: !task.is_starred })
            }
            disabled={saving}
            title={task.is_starred ? 'حذف ستاره' : 'افزودن به ستاره‌دارها'}
            aria-label={task.is_starred ? 'حذف ستاره' : 'افزودن به ستاره‌دارها'}
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
              task.is_starred
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-amber-300'
            }`}
          >
            <Star
              className={`w-4 h-4 ${task.is_starred ? 'fill-amber-400' : ''}`}
            />
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          aria-label="بستن جزئیات کار"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Main Detail Form */}
      <form onSubmit={handleSaveDetails} className="p-4 space-y-4 overflow-y-auto">
        <div>
          <label
            htmlFor="detail-task-title"
            className="block text-xs font-medium text-slate-400 mb-1.5"
          >
            عنوان کار
          </label>
          <input
            id="detail-task-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-medium text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
            required
          />
        </div>

        <div>
          <label
            htmlFor="detail-task-notes"
            className="block text-xs font-medium text-slate-400 mb-1.5"
          >
            یادداشت و جزئیات
          </label>
          <textarea
            id="detail-task-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={2000}
            placeholder="توضیحات، شماره پیگیری، لینک یا نکات مربوط به این کار..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 resize-y"
          />
        </div>

        {/* Due Date & Shortcuts */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Calendar className="w-3.5 h-3.5 text-teal-400" />
              <span>تاریخ سررسید</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDueDate(todayIso)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer ${
                  dueDate === todayIso
                    ? 'border-teal-500/40 bg-teal-500/15 text-teal-300'
                    : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                امروز
              </button>
              <button
                type="button"
                onClick={() => setDueDate(tomorrowIso)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer ${
                  dueDate === tomorrowIso
                    ? 'border-teal-500/40 bg-teal-500/15 text-teal-300'
                    : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                فردا
              </button>
              {dueDate && (
                <button
                  type="button"
                  onClick={() => {
                    setDueDate('');
                    setDueTime('');
                  }}
                  className="px-2 py-1 rounded-md text-[11px] font-medium border border-slate-800 bg-slate-950 text-slate-400 hover:text-rose-300 cursor-pointer"
                >
                  حذف
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <JalaliDatePicker
              value={dueDate}
              onChange={(iso) => {
                setDueDate(iso);
                if (!iso) setDueTime('');
              }}
              placeholder="انتخاب تاریخ (شمسی)"
              allowClear
            />
            <div>
              <div className="relative">
                <input
                  type="time"
                  aria-label="ساعت یادآور (اختیاری)"
                  value={dueTime}
                  disabled={!dueDate}
                  onChange={(e) => setDueTime(e.target.value)}
                  dir="ltr"
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 pl-9 text-sm text-slate-100 tabular-nums disabled:opacity-40"
                />
                <Clock className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>
          {dueDate && (
            <div className="text-[11px] text-slate-400 tabular-nums">
              زمان‌بندی: {formatJalaliDate(dueDate)}
              {dueTime ? ` · ساعت ${toPersianDigits(dueTime)}` : ''}
            </div>
          )}
        </div>

        {/* Priority & Target List */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-1.5">
              <Flag className="w-3.5 h-3.5 text-slate-400" />
              <span>اولویت</span>
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
              {(
                [
                  ['low', 'کم', 'bg-sky-500/20 text-sky-300 border border-sky-500/35'],
                  ['medium', 'متوسط', 'bg-amber-500/20 text-amber-300 border border-amber-500/35'],
                  ['high', 'بالا', 'bg-rose-500/20 text-rose-300 border border-rose-500/35'],
                ] as const
              ).map(([val, label, activeClasses]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setPriority(val)}
                  className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    priority === val
                      ? activeClasses
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="detail-task-list"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-1.5"
            >
              <FolderInput className="w-3.5 h-3.5 text-slate-400" />
              <span>لیست</span>
            </label>
            <select
              id="detail-task-list"
              value={listId}
              onChange={(e) => setListId(Number(e.target.value))}
              className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs sm:text-sm text-slate-100"
            >
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Recurrence */}
        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <Repeat className="w-3.5 h-3.5 text-teal-400" />
            <span>تکرار خودکار</span>
          </span>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
            {(['none', 'daily', 'weekly', 'monthly'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setRecurrence(mode);
                  if (mode !== 'none' && !dueDate) {
                    setDueDate(todayIso);
                  }
                }}
                className={`py-1.5 rounded-md text-[11px] sm:text-xs font-medium transition-colors cursor-pointer ${
                  recurrence === mode
                    ? mode === 'none'
                      ? 'bg-slate-800 text-slate-100'
                      : 'bg-teal-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {RECURRENCE_LABELS[mode]}
              </button>
            ))}
          </div>
          {recurrence !== 'none' && nextPreviewDue && (
            <div className="text-[11px] text-teal-300/90 tabular-nums">
              با تکمیل این کار، نوبت بعدی ({RECURRENCE_LABELS[recurrence]}) به‌صورت خودکار برای{' '}
              {formatJalaliDate(nextPreviewDue)} ثبت می‌شود.
            </div>
          )}
        </div>

        {hasPendingChanges && (
          <button
            type="submit"
            disabled={saving || !title.trim()}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-teal-500 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'در حال ذخیره...' : 'ذخیره تغییرات'}</span>
          </button>
        )}
      </form>

      {/* Subtasks Section */}
      <div className="px-4 py-3.5 border-t border-slate-800/80 bg-slate-950/35 space-y-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
            <ListTree className="w-3.5 h-3.5 text-teal-400" />
            <span>زیرکارها</span>
          </span>
          {task.subtasks.length > 0 && (
            <span className="text-[11px] text-slate-400 tabular-nums">
              {formatNumberFa(completedSubtasksCount)} از{' '}
              {formatNumberFa(task.subtasks.length)} انجام‌شده
            </span>
          )}
        </div>

        {task.subtasks.length > 0 && (
          <ul className="space-y-1.5">
            {task.subtasks.map((sub) => (
              <li
                key={sub.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/70 px-2.5 py-2 text-xs"
              >
                <button
                  type="button"
                  onClick={() =>
                    void onUpdateTask(sub.id, { is_completed: !sub.is_completed })
                  }
                  disabled={saving}
                  className="flex items-center gap-2 min-w-0 flex-1 text-right cursor-pointer"
                >
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                      sub.is_completed
                        ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                        : 'border-slate-500 hover:border-teal-400'
                    }`}
                  >
                    {sub.is_completed && <Check className="w-2.5 h-2.5 stroke-[3]" />}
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
                  onClick={() => void onDeleteTask(sub.id)}
                  disabled={saving}
                  aria-label={`حذف زیرکار ${sub.title}`}
                  className="p-1 rounded text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleQuickSubtaskSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={newSubtaskTitle}
            onChange={(e) => setNewSubtaskTitle(e.target.value)}
            maxLength={200}
            placeholder="افزودن زیرکار جدید..."
            className="flex-1 min-h-[36px] rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
          />
          <button
            type="submit"
            disabled={saving || !newSubtaskTitle.trim()}
            className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-teal-500/50 hover:text-teal-300 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>افزودن</span>
          </button>
        </form>
      </div>

      {/* Footer Delete */}
      <div className="px-4 py-3 border-t border-slate-800/80 flex items-center justify-between gap-2 text-xs">
        <span className="text-[11px] text-slate-500 tabular-nums">
          ایجاد: {formatJalaliDate(task.created_at.slice(0, 10))}
        </span>
        <div className="flex items-center gap-2">
          {confirmDelete && (
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              انصراف
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleDeleteClick()}
            disabled={saving}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              confirmDelete
                ? 'border-rose-600 bg-rose-600 text-white hover:bg-rose-500'
                : 'border-slate-800 bg-slate-950 text-rose-400 hover:border-rose-700/60 hover:bg-rose-950/40'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{confirmDelete ? 'تایید حذف کار' : 'حذف کار'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
