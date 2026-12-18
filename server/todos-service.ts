import { getDb } from '@/lib/db';
import { getTehranIsoDate } from '@/lib/jalali';
import {
  computeNextRecurringDueDate,
  isValidRecurrence,
} from '@/lib/todo-recurrence';
import type {
  TodoList,
  TodoPriority,
  TodoRecurrence,
  TodosOverview,
  TodoTask,
} from '@/types/finance';

export const ALLOWED_LIST_COLORS = new Set<string>([
  '#14b8a6',
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#64748b',
]);

export const ALLOWED_PRIORITIES = new Set<TodoPriority>([
  'low',
  'medium',
  'high',
]);

interface RawTaskListRow {
  id: number;
  title: string;
  color: string;
  is_default: number;
  sort_order: number;
  created_at: string;
}

interface RawTaskRow {
  id: number;
  list_id: number;
  list_title: string;
  list_color: string;
  parent_id: number | null;
  title: string;
  notes: string | null;
  due_date: string | null;
  due_time: string | null;
  is_starred: number;
  is_completed: number;
  completed_at: string | null;
  priority: TodoPriority;
  recurrence: TodoRecurrence;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export function normalizeListColor(raw: unknown): string {
  if (typeof raw === 'string' && ALLOWED_LIST_COLORS.has(raw.trim().toLowerCase())) {
    return raw.trim().toLowerCase();
  }
  return '#14b8a6';
}

export function normalizePriority(raw: unknown): TodoPriority | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'normal') return 'medium';
  if (ALLOWED_PRIORITIES.has(trimmed as TodoPriority)) {
    return trimmed as TodoPriority;
  }
  return null;
}

export function isValidPriority(raw: unknown): raw is TodoPriority {
  return normalizePriority(raw) !== null;
}

function ensureDefaultListExists(): number {
  const db = getDb();
  const existing = db
    .prepare('SELECT id FROM task_lists ORDER BY is_default DESC, sort_order ASC, id ASC LIMIT 1')
    .get() as { id: number } | undefined;

  if (existing) return existing.id;

  const res = db
    .prepare(
      `INSERT INTO task_lists (title, color, is_default, sort_order)
       VALUES (?, ?, 1, 0)`
    )
    .run('کارهای من', '#14b8a6');
  return Number(res.lastInsertRowid);
}

function mapRawTask(row: RawTaskRow): TodoTask {
  return {
    id: row.id,
    list_id: row.list_id,
    list_title: row.list_title,
    list_color: row.list_color,
    parent_id: row.parent_id,
    title: row.title,
    notes: row.notes,
    due_date: row.due_date,
    due_time: row.due_time,
    is_starred: row.is_starred === 1,
    is_completed: row.is_completed === 1,
    completed_at: row.completed_at,
    priority: normalizePriority(row.priority) ?? 'medium',
    recurrence: row.recurrence ?? 'none',
    sort_order: row.sort_order,
    created_at: row.created_at,
    updated_at: row.updated_at,
    subtasks: [],
  };
}

export function getTodosOverview(): TodosOverview {
  ensureDefaultListExists();
  const db = getDb();
  const todayIso = getTehranIsoDate();

  const rawLists = db
    .prepare(
      `SELECT id, title, color, is_default, sort_order, created_at
       FROM task_lists
       ORDER BY is_default DESC, sort_order ASC, id ASC`
    )
    .all() as RawTaskListRow[];

  const rawTasks = db
    .prepare(
      `SELECT t.id, t.list_id, l.title AS list_title, l.color AS list_color,
              t.parent_id, t.title, t.notes, t.due_date, t.due_time,
              t.is_starred, t.is_completed, t.completed_at, t.priority,
              t.recurrence, t.sort_order, t.created_at, t.updated_at
       FROM tasks t
       JOIN task_lists l ON l.id = t.list_id
       ORDER BY t.sort_order ASC, t.id DESC`
    )
    .all() as RawTaskRow[];

  const subtasksByParent = new Map<number, TodoTask[]>();
  const topLevelTasks: TodoTask[] = [];

  for (const row of rawTasks) {
    const mapped = mapRawTask(row);
    if (mapped.parent_id !== null) {
      const arr = subtasksByParent.get(mapped.parent_id) ?? [];
      arr.push(mapped);
      subtasksByParent.set(mapped.parent_id, arr);
    } else {
      topLevelTasks.push(mapped);
    }
  }

  for (const task of topLevelTasks) {
    const subs = subtasksByParent.get(task.id) ?? [];
    subs.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
    task.subtasks = subs;
  }

  const activeCounts = new Map<number, number>();
  const completedCounts = new Map<number, number>();

  let totalActive = 0;
  let dueTodayOrOverdue = 0;
  let starredCount = 0;
  let completedTotal = 0;

  for (const task of topLevelTasks) {
    if (task.is_completed) {
      completedTotal += 1;
      completedCounts.set(task.list_id, (completedCounts.get(task.list_id) ?? 0) + 1);
    } else {
      totalActive += 1;
      activeCounts.set(task.list_id, (activeCounts.get(task.list_id) ?? 0) + 1);
      if (task.due_date && task.due_date <= todayIso) {
        dueTodayOrOverdue += 1;
      }
      if (task.is_starred) {
        starredCount += 1;
      }
    }
  }

  const lists: TodoList[] = rawLists.map((l) => ({
    id: l.id,
    title: l.title,
    color: l.color,
    is_default: l.is_default === 1,
    sort_order: l.sort_order,
    active_count: activeCounts.get(l.id) ?? 0,
    completed_count: completedCounts.get(l.id) ?? 0,
    created_at: l.created_at,
  }));

  return {
    lists,
    tasks: topLevelTasks,
    stats: {
      total_active: totalActive,
      due_today_or_overdue: dueTodayOrOverdue,
      starred_count: starredCount,
      completed_total: completedTotal,
    },
  };
}

export function createTaskListRecord(input: {
  title: string;
  color?: string;
}): TodoList {
  const db = getDb();
  const maxOrderRow = db
    .prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_ord FROM task_lists')
    .get() as { max_ord: number };

  const cleanTitle = input.title.trim().slice(0, 60);
  const cleanColor = normalizeListColor(input.color);

  const info = db
    .prepare(
      `INSERT INTO task_lists (title, color, is_default, sort_order)
       VALUES (?, ?, 0, ?)`
    )
    .run(cleanTitle, cleanColor, maxOrderRow.max_ord + 1);

  const row = db
    .prepare('SELECT * FROM task_lists WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as RawTaskListRow;

  return {
    id: row.id,
    title: row.title,
    color: row.color,
    is_default: row.is_default === 1,
    sort_order: row.sort_order,
    active_count: 0,
    completed_count: 0,
    created_at: row.created_at,
  };
}

export function updateTaskListRecord(
  listId: number,
  updates: { title?: string; color?: string }
): boolean {
  const db = getDb();
  const existing = db
    .prepare('SELECT id, title, color FROM task_lists WHERE id = ?')
    .get(listId) as { id: number; title: string; color: string } | undefined;

  if (!existing) return false;

  const nextTitle =
    updates.title !== undefined ? updates.title.trim().slice(0, 60) : existing.title;
  const nextColor =
    updates.color !== undefined ? normalizeListColor(updates.color) : existing.color;

  db.prepare('UPDATE task_lists SET title = ?, color = ? WHERE id = ?').run(
    nextTitle,
    nextColor,
    listId
  );
  return true;
}

export function deleteTaskListRecord(listId: number): {
  deleted: boolean;
  error?: string;
} {
  const db = getDb();
  const lists = db
    .prepare('SELECT id, is_default FROM task_lists ORDER BY is_default DESC, id ASC')
    .all() as Array<{ id: number; is_default: number }>;

  const target = lists.find((l) => l.id === listId);
  if (!target) {
    return { deleted: false, error: 'لیست مورد نظر یافت نشد.' };
  }
  if (lists.length <= 1) {
    return { deleted: false, error: 'حداقل یک لیست باید در برنامه باقی بماند.' };
  }

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM task_lists WHERE id = ?').run(listId);
    if (target.is_default === 1) {
      const replacement = lists.find((l) => l.id !== listId);
      if (replacement) {
        db.prepare('UPDATE task_lists SET is_default = 1 WHERE id = ?').run(
          replacement.id
        );
      }
    }
  });
  tx();

  return { deleted: true };
}

export function createTaskRecord(input: {
  list_id?: number | null;
  parent_id?: number | null;
  title: string;
  notes?: string | null;
  due_date?: string | null;
  due_time?: string | null;
  is_starred?: boolean;
  priority?: TodoPriority;
  recurrence?: TodoRecurrence;
}): { taskId?: number; error?: string } {
  const db = getDb();
  let targetListId =
    typeof input.list_id === 'number' && Number.isInteger(input.list_id) && input.list_id > 0
      ? input.list_id
      : ensureDefaultListExists();

  const targetParentId =
    typeof input.parent_id === 'number' && Number.isInteger(input.parent_id) && input.parent_id > 0
      ? input.parent_id
      : null;

  if (targetParentId !== null) {
    const parent = db
      .prepare('SELECT id, list_id, parent_id FROM tasks WHERE id = ?')
      .get(targetParentId) as
      | { id: number; list_id: number; parent_id: number | null }
      | undefined;

    if (!parent) {
      return { error: 'کار اصلی برای ثبت زیرکار یافت نشد.' };
    }
    if (parent.parent_id !== null) {
      return { error: 'زیرکار نمی‌تواند زیرکار دیگری داشته باشد.' };
    }
    targetListId = parent.list_id;
  } else {
    const listExists = db
      .prepare('SELECT id FROM task_lists WHERE id = ?')
      .get(targetListId) as { id: number } | undefined;
    if (!listExists) {
      return { error: 'لیست انتخاب‌شده معتبر نیست.' };
    }
  }

  const sortOrder =
    targetParentId !== null
      ? ((
          db
            .prepare('SELECT COALESCE(MAX(sort_order), -1) AS val FROM tasks WHERE parent_id = ?')
            .get(targetParentId) as { val: number }
        ).val + 1)
      : ((
          db
            .prepare(
              'SELECT COALESCE(MIN(sort_order), 1) AS val FROM tasks WHERE list_id = ? AND parent_id IS NULL'
            )
            .get(targetListId) as { val: number }
        ).val - 1);

  const cleanTitle = input.title.trim().slice(0, 200);
  const cleanNotes =
    typeof input.notes === 'string' && input.notes.trim().length > 0
      ? input.notes.trim().slice(0, 2000)
      : null;
  const cleanRecurrence: TodoRecurrence =
    targetParentId === null && isValidRecurrence(input.recurrence)
      ? input.recurrence
      : 'none';
  const parsedDueDate =
    typeof input.due_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.due_date)
      ? input.due_date
      : null;
  const cleanDueDate =
    parsedDueDate ?? (cleanRecurrence !== 'none' ? getTehranIsoDate() : null);
  const cleanDueTime =
    cleanDueDate &&
    typeof input.due_time === 'string' &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(input.due_time)
      ? input.due_time
      : null;
  const cleanStarred = input.is_starred ? 1 : 0;
  const cleanPriority: TodoPriority =
    normalizePriority(input.priority) ?? 'medium';

  const info = db
    .prepare(
      `INSERT INTO tasks
         (list_id, parent_id, title, notes, due_date, due_time, is_starred, is_completed, priority, recurrence, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    )
    .run(
      targetListId,
      targetParentId,
      cleanTitle,
      cleanNotes,
      cleanDueDate,
      cleanDueTime,
      cleanStarred,
      cleanPriority,
      cleanRecurrence,
      sortOrder
    );

  return { taskId: Number(info.lastInsertRowid) };
}

export function updateTaskRecord(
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
): {
  updated: boolean;
  error?: string;
  next_due_instance?: { id: number; due_date: string; recurrence: TodoRecurrence };
} {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM tasks WHERE id = ?')
    .get(taskId) as
    | {
        id: number;
        list_id: number;
        parent_id: number | null;
        title: string;
        notes: string | null;
        due_date: string | null;
        due_time: string | null;
        is_starred: number;
        is_completed: number;
        completed_at: string | null;
        priority: TodoPriority;
        recurrence: TodoRecurrence;
        sort_order: number;
      }
    | undefined;

  if (!existing) {
    return { updated: false, error: 'کار مورد نظر یافت نشد.' };
  }

  let nextListId = existing.list_id;
  if (updates.list_id !== undefined && updates.list_id !== existing.list_id) {
    if (existing.parent_id !== null) {
      return { updated: false, error: 'زیرکار را نمی‌توان به‌صورت جداگانه به لیست دیگری منتقل کرد.' };
    }
    const targetList = db
      .prepare('SELECT id FROM task_lists WHERE id = ?')
      .get(updates.list_id) as { id: number } | undefined;
    if (!targetList) {
      return { updated: false, error: 'لیست مقصد یافت نشد.' };
    }
    nextListId = updates.list_id;
  }

  if (
    existing.parent_id !== null &&
    updates.recurrence !== undefined &&
    updates.recurrence !== 'none'
  ) {
    return {
      updated: false,
      error: 'تکرار فقط برای کارهای اصلی قابل تنظیم است و برای زیرکار پشتیبانی نمی‌شود.',
    };
  }

  const nextRecurrence: TodoRecurrence =
    existing.parent_id !== null
      ? 'none'
      : updates.recurrence !== undefined
      ? updates.recurrence
      : existing.recurrence ?? 'none';

  const nextTitle =
    updates.title !== undefined ? updates.title.trim().slice(0, 200) : existing.title;
  const nextNotes =
    updates.notes !== undefined
      ? typeof updates.notes === 'string' && updates.notes.trim().length > 0
        ? updates.notes.trim().slice(0, 2000)
        : null
      : existing.notes;
  const requestedDueDate =
    updates.due_date !== undefined ? updates.due_date : existing.due_date;
  const nextDueDate =
    requestedDueDate ?? (nextRecurrence !== 'none' ? getTehranIsoDate() : null);
  const nextDueTime =
    nextDueDate === null
      ? null
      : updates.due_time !== undefined
      ? updates.due_time
      : existing.due_time;
  const nextStarred =
    updates.is_starred !== undefined
      ? updates.is_starred
        ? 1
        : 0
      : existing.is_starred;
  const nextCompleted =
    updates.is_completed !== undefined
      ? updates.is_completed
        ? 1
        : 0
      : existing.is_completed;
  const nextCompletedAt =
    updates.is_completed !== undefined
      ? updates.is_completed
        ? new Date().toISOString()
        : null
      : existing.completed_at;
  const nextPriority =
    updates.priority !== undefined ? updates.priority : existing.priority;

  const shouldSpawnNext =
    existing.parent_id === null &&
    existing.is_completed === 0 &&
    nextCompleted === 1 &&
    nextRecurrence !== 'none';

  let spawnedInstance:
    | { id: number; due_date: string; recurrence: TodoRecurrence }
    | undefined;

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE tasks
       SET list_id = ?, title = ?, notes = ?, due_date = ?, due_time = ?,
           is_starred = ?, is_completed = ?, completed_at = ?, priority = ?,
           recurrence = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextListId,
      nextTitle,
      nextNotes,
      nextDueDate,
      nextDueTime,
      nextStarred,
      nextCompleted,
      nextCompletedAt,
      nextPriority,
      nextRecurrence,
      taskId
    );

    if (nextListId !== existing.list_id && existing.parent_id === null) {
      db.prepare('UPDATE tasks SET list_id = ? WHERE parent_id = ?').run(
        nextListId,
        taskId
      );
    }

    if (shouldSpawnNext) {
      const nextInstanceDue = computeNextRecurringDueDate(
        nextDueDate,
        nextRecurrence
      );
      if (nextInstanceDue) {
        const duplicate = db
          .prepare(
            `SELECT id FROM tasks
             WHERE list_id = ? AND parent_id IS NULL AND is_completed = 0
               AND title = ? AND due_date = ? AND recurrence = ?
             LIMIT 1`
          )
          .get(nextListId, nextTitle, nextInstanceDue, nextRecurrence) as
          | { id: number }
          | undefined;

        if (!duplicate) {
          const insertNext = db
            .prepare(
              `INSERT INTO tasks
                 (list_id, parent_id, title, notes, due_date, due_time, is_starred, is_completed, priority, recurrence, sort_order)
               VALUES (?, NULL, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
            )
            .run(
              nextListId,
              nextTitle,
              nextNotes,
              nextInstanceDue,
              nextDueTime,
              nextStarred,
              nextPriority,
              nextRecurrence,
              existing.sort_order
            );

          const newParentId = Number(insertNext.lastInsertRowid);
          const existingSubtasks = db
            .prepare(
              `SELECT title, sort_order FROM tasks
               WHERE parent_id = ?
               ORDER BY sort_order ASC, id ASC`
            )
            .all(taskId) as Array<{ title: string; sort_order: number }>;

          if (existingSubtasks.length > 0) {
            const insertSub = db.prepare(
              `INSERT INTO tasks
                 (list_id, parent_id, title, notes, due_date, due_time, is_starred, is_completed, priority, recurrence, sort_order)
               VALUES (?, ?, ?, NULL, NULL, NULL, 0, 0, 'medium', 'none', ?)`
            );
            for (const sub of existingSubtasks) {
              insertSub.run(nextListId, newParentId, sub.title, sub.sort_order);
            }
          }

          spawnedInstance = {
            id: newParentId,
            due_date: nextInstanceDue,
            recurrence: nextRecurrence,
          };
        }
      }
    }
  });
  tx();

  return { updated: true, next_due_instance: spawnedInstance };
}

export function reorderTaskRecords(orderedIds: number[]): void {
  const db = getDb();
  const stmt = db.prepare('UPDATE tasks SET sort_order = ? WHERE id = ?');
  const tx = db.transaction(() => {
    orderedIds.forEach((taskId, index) => {
      if (Number.isInteger(taskId) && taskId > 0) {
        stmt.run(index, taskId);
      }
    });
  });
  tx();
}

export function clearCompletedTaskRecords(listId?: number | null): number {
  const db = getDb();
  if (typeof listId === 'number' && Number.isInteger(listId) && listId > 0) {
    const res = db
      .prepare('DELETE FROM tasks WHERE is_completed = 1 AND list_id = ?')
      .run(listId);
    return res.changes;
  }
  const res = db.prepare('DELETE FROM tasks WHERE is_completed = 1').run();
  return res.changes;
}

export function deleteTaskRecord(taskId: number): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM tasks WHERE id = ?').run(taskId);
  return res.changes > 0;
}
