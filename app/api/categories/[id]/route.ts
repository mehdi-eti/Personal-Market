import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const { id } = await context.params;
    const categoryId = Number(id);
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      return NextResponse.json({ error: 'شناسه نامعتبر است' }, { status: 400 });
    }

    const db = getDb();
    const cat = db
      .prepare('SELECT id, is_default FROM asset_categories WHERE id = ?')
      .get(categoryId) as { id: number; is_default: number } | undefined;

    if (!cat) {
      return NextResponse.json({ error: 'دسته‌بندی یافت نشد' }, { status: 404 });
    }
    if (cat.is_default === 1) {
      return NextResponse.json(
        { error: 'دسته‌بندی‌های پیش‌فرض قابل حذف نیستند' },
        { status: 400 }
      );
    }

    const used = db
      .prepare('SELECT COUNT(*) AS cnt FROM assets WHERE category_id = ?')
      .get(categoryId) as { cnt: number };

    if (used.cnt > 0) {
      return NextResponse.json(
        { error: 'ابتدا دارایی‌های ثبت‌شده در این دسته‌بندی را حذف کنید' },
        { status: 400 }
      );
    }

    db.prepare('DELETE FROM asset_categories WHERE id = ?').run(categoryId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Category DELETE error:', error);
    return NextResponse.json(
      { error: 'خطا در حذف دسته‌بندی' },
      { status: 500 }
    );
  }
}
