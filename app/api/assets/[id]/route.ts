import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const { id } = await context.params;
    const assetId = Number(id);
    if (!Number.isInteger(assetId) || assetId <= 0) {
      return NextResponse.json({ error: 'شناسه نامعتبر است' }, { status: 400 });
    }

    const body = (await req.json()) as {
      category_id?: number;
      title?: string;
      quantity?: number;
      buy_price_per_unit?: number;
      buy_currency?: string;
      buy_date?: string;
      notes?: string;
    };

    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM assets WHERE id = ?')
      .get(assetId) as { id: number; quantity: number } | undefined;
    if (!existing) {
      return NextResponse.json({ error: 'دارایی یافت نشد' }, { status: 404 });
    }

    const soldRow = db
      .prepare('SELECT COALESCE(SUM(sold_quantity), 0) AS total_sold FROM asset_sales WHERE asset_id = ?')
      .get(assetId) as { total_sold: number };

    const quantity = Number(body.quantity);
    const buyPrice = Number(body.buy_price_per_unit);
    const categoryId = Number(body.category_id);
    const title = body.title?.trim();
    const buyCurrency = body.buy_currency === 'USD' ? 'USD' : 'IRT';
    const buyDate = body.buy_date?.slice(0, 10);
    const notes = body.notes?.trim() || null;

    if (!Number.isInteger(categoryId) || categoryId <= 0 || !title) {
      return NextResponse.json({ error: 'اطلاعات دارایی ناقص است' }, { status: 400 });
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return NextResponse.json({ error: 'مقدار باید بزرگ‌تر از صفر باشد' }, { status: 400 });
    }
    if (quantity < soldRow.total_sold) {
      return NextResponse.json(
        { error: 'مقدار کل نمی‌تواند کمتر از مقدار فروخته‌شده قبلی باشد' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(buyPrice) || buyPrice < 0) {
      return NextResponse.json({ error: 'قیمت خرید معتبر نیست' }, { status: 400 });
    }
    if (!buyDate || !/^\d{4}-\d{2}-\d{2}$/.test(buyDate)) {
      return NextResponse.json({ error: 'تاریخ خرید نامعتبر است' }, { status: 400 });
    }

    const newStatus =
      soldRow.total_sold === 0
        ? 'active'
        : quantity <= soldRow.total_sold + 1e-8
        ? 'sold'
        : 'partial_sold';

    db.prepare(
      `UPDATE assets
       SET category_id = ?, title = ?, quantity = ?, buy_price_per_unit = ?,
           buy_currency = ?, buy_date = ?, notes = ?, status = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      categoryId,
      title,
      quantity,
      buyPrice,
      buyCurrency,
      buyDate,
      notes,
      newStatus,
      assetId
    );

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Asset PATCH error:', error);
    return NextResponse.json({ error: 'خطا در ویرایش دارایی' }, { status: 500 });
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
    const assetId = Number(id);
    if (!Number.isInteger(assetId) || assetId <= 0) {
      return NextResponse.json({ error: 'شناسه نامعتبر است' }, { status: 400 });
    }

    const db = getDb();
    const res = db.prepare('DELETE FROM assets WHERE id = ?').run(assetId);
    if (res.changes === 0) {
      return NextResponse.json({ error: 'دارایی یافت نشد' }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Asset DELETE error:', error);
    return NextResponse.json({ error: 'خطا در حذف دارایی' }, { status: 500 });
  }
}
