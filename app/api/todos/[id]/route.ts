import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { isValidRecurrence } from '@/lib/todo-recurrence';
import {
  deleteTaskRecord,
  getTodosOverview,
  normalizePriority,
  updateTaskRecord,
} from '@/server/todos-service';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const taskId = Number(id);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json(
        { error: 'شناسه کار نامعتبر است.' },
        { status: 400 }
      );
    }

    const body = (await req.json()) as {
      list_id?: unknown;
      title?: unknown;
      notes?: unknown;
      due_date?: unknown;
      due_time?: unknown;
      is_starred?: unknown;
      is_completed?: unknown;
      priority?: unknown;
      recurrence?: unknown;
    };

    const updates: Parameters<typeof updateTaskRecord>[1] = {};

    if (body.list_id !== undefined) {
      const parsedListId = Number(body.list_id);
      if (!Number.isInteger(parsedListId) || parsedListId <= 0) {
        return NextResponse.json(
          { error: 'شناسه لیست مقصد نامعتبر است.' },
          { status: 400 }
        );
      }
      updates.list_id = parsedListId;
    }

    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 200) {
        return NextResponse.json(
          { error: 'عنوان کار باید بین ۱ تا ۲۰۰ کاراکتر باشد.' },
          { status: 400 }
        );
      }
      updates.title = body.title.trim();
    }

    if (body.notes !== undefined) {
      if (body.notes !== null && typeof body.notes !== 'string') {
        return NextResponse.json(
          { error: 'متن یادداشت نامعتبر است.' },
          { status: 400 }
        );
      }
      updates.notes = body.notes;
    }

    if (body.due_date !== undefined) {
      if (body.due_date === null || body.due_date === '') {
        updates.due_date = null;
      } else if (
        typeof body.due_date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(body.due_date.trim().slice(0, 10))
      ) {
        updates.due_date = body.due_date.trim().slice(0, 10);
      } else {
        return NextResponse.json(
          { error: 'فرمت تاریخ سررسید نامعتبر است.' },
          { status: 400 }
        );
      }
    }

    if (body.due_time !== undefined) {
      if (body.due_time === null || body.due_time === '') {
        updates.due_time = null;
      } else if (
        typeof body.due_time === 'string' &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(body.due_time.trim().slice(0, 5))
      ) {
        updates.due_time = body.due_time.trim().slice(0, 5);
      } else {
        return NextResponse.json(
          { error: 'فرمت ساعت سررسید نامعتبر است.' },
          { status: 400 }
        );
      }
    }

    if (body.is_starred !== undefined) {
      updates.is_starred = Boolean(body.is_starred);
    }

    if (body.is_completed !== undefined) {
      updates.is_completed = Boolean(body.is_completed);
    }

    if (body.priority !== undefined) {
      const normalized = normalizePriority(body.priority);
      if (!normalized) {
        return NextResponse.json(
          { error: 'اولویت انتخاب‌شده نامعتبر است.' },
          { status: 400 }
        );
      }
      updates.priority = normalized;
    }

    if (body.recurrence !== undefined) {
      if (!isValidRecurrence(body.recurrence)) {
        return NextResponse.json(
          { error: 'الگوی تکرار انتخاب‌شده نامعتبر است.' },
          { status: 400 }
        );
      }
      updates.recurrence = body.recurrence;
    }

    const result = updateTaskRecord(taskId, updates);
    if (!result.updated) {
      return NextResponse.json(
        { error: result.error || 'کار یافت نشد.' },
        { status: result.error?.includes('یافت نشد') ? 404 : 400 }
      );
    }

    return NextResponse.json({
      overview: getTodosOverview(),
      next_due_instance: result.next_due_instance ?? null,
    });
  } catch (error) {
    console.error('Todo PATCH error:', error);
    return NextResponse.json(
      { error: 'خطا در ویرایش کار' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const taskId = Number(id);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json(
        { error: 'شناسه کار نامعتبر است.' },
        { status: 400 }
      );
    }

    const deleted = deleteTaskRecord(taskId);
    if (!deleted) {
      return NextResponse.json(
        { error: 'کار مورد نظر یافت نشد.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ overview: getTodosOverview() });
  } catch (error) {
    console.error('Todo DELETE error:', error);
    return NextResponse.json(
      { error: 'خطا در حذف کار' },
      { status: 500 }
    );
  }
}
