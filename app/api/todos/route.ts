import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { isValidRecurrence } from '@/lib/todo-recurrence';
import {
  clearCompletedTaskRecords,
  createTaskRecord,
  getTodosOverview,
  normalizePriority,
  reorderTaskRecords,
} from '@/server/todos-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    return NextResponse.json(getTodosOverview());
  } catch (error) {
    console.error('Todos GET error:', error);
    return NextResponse.json(
      { error: 'خطا در دریافت لیست کارها' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      list_id?: unknown;
      parent_id?: unknown;
      title?: unknown;
      notes?: unknown;
      due_date?: unknown;
      due_time?: unknown;
      is_starred?: unknown;
      priority?: unknown;
      recurrence?: unknown;
    };

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 200) {
      return NextResponse.json(
        { error: 'عنوان کار را به‌صورت معتبر (حداکثر ۲۰۰ کاراکتر) وارد کنید.' },
        { status: 400 }
      );
    }

    const listId =
      body.list_id !== undefined && body.list_id !== null
        ? Number(body.list_id)
        : undefined;
    if (listId !== undefined && (!Number.isInteger(listId) || listId <= 0)) {
      return NextResponse.json(
        { error: 'شناسه لیست نامعتبر است.' },
        { status: 400 }
      );
    }

    const parentId =
      body.parent_id !== undefined && body.parent_id !== null
        ? Number(body.parent_id)
        : undefined;
    if (parentId !== undefined && (!Number.isInteger(parentId) || parentId <= 0)) {
      return NextResponse.json(
        { error: 'شناسه کار والد نامعتبر است.' },
        { status: 400 }
      );
    }

    const dueDate =
      typeof body.due_date === 'string' && body.due_date.trim()
        ? body.due_date.trim().slice(0, 10)
        : null;
    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      return NextResponse.json(
        { error: 'فرمت تاریخ سررسید نامعتبر است.' },
        { status: 400 }
      );
    }

    const dueTime =
      typeof body.due_time === 'string' && body.due_time.trim()
        ? body.due_time.trim().slice(0, 5)
        : null;
    if (dueTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)) {
      return NextResponse.json(
        { error: 'فرمت ساعت سررسید نامعتبر است.' },
        { status: 400 }
      );
    }

    const priority =
      body.priority === undefined
        ? 'medium'
        : normalizePriority(body.priority);
    if (priority === null) {
      return NextResponse.json(
        { error: 'اولویت انتخاب‌شده نامعتبر است.' },
        { status: 400 }
      );
    }

    const recurrence =
      body.recurrence === undefined
        ? 'none'
        : isValidRecurrence(body.recurrence)
        ? body.recurrence
        : null;
    if (recurrence === null) {
      return NextResponse.json(
        { error: 'الگوی تکرار انتخاب‌شده نامعتبر است.' },
        { status: 400 }
      );
    }

    const result = createTaskRecord({
      list_id: listId,
      parent_id: parentId,
      title,
      notes: typeof body.notes === 'string' ? body.notes : null,
      due_date: dueDate,
      due_time: dueTime,
      is_starred: Boolean(body.is_starred),
      priority,
      recurrence,
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json(
      { overview: getTodosOverview(), created_id: result.taskId },
      { status: 201 }
    );
  } catch (error) {
    console.error('Todos POST error:', error);
    return NextResponse.json(
      { error: 'خطا در ثبت کار جدید' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as { ordered_ids?: unknown };
    if (!Array.isArray(body.ordered_ids)) {
      return NextResponse.json(
        { error: 'آرایه ترتیب کارها نامعتبر است.' },
        { status: 400 }
      );
    }
    const ids = body.ordered_ids
      .map((val) => Number(val))
      .filter((num) => Number.isInteger(num) && num > 0);

    reorderTaskRecords(ids);
    return NextResponse.json({ overview: getTodosOverview() });
  } catch (error) {
    console.error('Todos reorder PATCH error:', error);
    return NextResponse.json(
      { error: 'خطا در ذخیره ترتیب کارها' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const rawListId = req.nextUrl.searchParams.get('listId');
    let listId: number | null = null;
    if (rawListId) {
      const parsed = Number(rawListId);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        return NextResponse.json(
          { error: 'شناسه لیست نامعتبر است.' },
          { status: 400 }
        );
      }
      listId = parsed;
    }

    clearCompletedTaskRecords(listId);
    return NextResponse.json({ overview: getTodosOverview() });
  } catch (error) {
    console.error('Todos clear completed DELETE error:', error);
    return NextResponse.json(
      { error: 'خطا در پاکسازی کارهای تکمیل‌شده' },
      { status: 500 }
    );
  }
}
