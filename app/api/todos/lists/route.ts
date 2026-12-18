import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { createTaskListRecord, getTodosOverview } from '@/server/todos-service';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      title?: unknown;
      color?: unknown;
    };

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 60) {
      return NextResponse.json(
        { error: 'نام لیست را بین ۱ تا ۶۰ کاراکتر وارد کنید.' },
        { status: 400 }
      );
    }

    const created = createTaskListRecord({
      title,
      color: typeof body.color === 'string' ? body.color : undefined,
    });

    return NextResponse.json(
      { overview: getTodosOverview(), list: created },
      { status: 201 }
    );
  } catch (error) {
    console.error('Todo list POST error:', error);
    return NextResponse.json(
      { error: 'خطا در ایجاد لیست جدید' },
      { status: 500 }
    );
  }
}
