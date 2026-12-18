import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  deleteTaskListRecord,
  getTodosOverview,
  updateTaskListRecord,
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
    const listId = Number(id);
    if (!Number.isInteger(listId) || listId <= 0) {
      return NextResponse.json(
        { error: 'شناسه لیست نامعتبر است.' },
        { status: 400 }
      );
    }

    const body = (await req.json()) as {
      title?: unknown;
      color?: unknown;
    };

    const updates: { title?: string; color?: string } = {};
    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 60) {
        return NextResponse.json(
          { error: 'نام لیست باید بین ۱ تا ۶۰ کاراکتر باشد.' },
          { status: 400 }
        );
      }
      updates.title = body.title.trim();
    }

    if (body.color !== undefined && typeof body.color === 'string') {
      updates.color = body.color;
    }

    const ok = updateTaskListRecord(listId, updates);
    if (!ok) {
      return NextResponse.json(
        { error: 'لیست مورد نظر یافت نشد.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ overview: getTodosOverview() });
  } catch (error) {
    console.error('Todo list PATCH error:', error);
    return NextResponse.json(
      { error: 'خطا در ویرایش لیست' },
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
    const listId = Number(id);
    if (!Number.isInteger(listId) || listId <= 0) {
      return NextResponse.json(
        { error: 'شناسه لیست نامعتبر است.' },
        { status: 400 }
      );
    }

    const res = deleteTaskListRecord(listId);
    if (!res.deleted) {
      return NextResponse.json(
        { error: res.error || 'حذف لیست امکان‌پذیر نیست.' },
        { status: res.error?.includes('یافت نشد') ? 404 : 400 }
      );
    }

    return NextResponse.json({ overview: getTodosOverview() });
  } catch (error) {
    console.error('Todo list DELETE error:', error);
    return NextResponse.json(
      { error: 'خطا در حذف لیست' },
      { status: 500 }
    );
  }
}
