import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getTehranIsoDate } from '@/lib/jalali';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const { id } = await context.params;
    const assetId = Number(id);
    if (!Number.isInteger(assetId) || assetId <= 0) {
      return NextResponse.json({ error: 'شناسه دارایی نامعتبر است' }, { status: 400 });
    }

    const body = (await req.json()) as {
      sold_quantity?: number;
      sell_price_per_unit?: number;
      sell_currency?: string;
      sell_date?: string;
      notes?: string;
    };

    const soldQty = Number(body.sold_quantity);
    const sellPrice = Number(body.sell_price_per_unit);
    const sellCurrency = body.sell_currency === 'USD' ? 'USD' : 'IRT';
    const sellDate = body.sell_date?.slice(0, 10) || getTehranIsoDate();
    const notes = body.notes?.trim() || null;

    if (!Number.isFinite(soldQty) || soldQty <= 0) {
      return NextResponse.json({ error: 'مقدار فروش باید بزرگ‌تر از صفر باشد' }, { status: 400 });
    }
    if (!Number.isFinite(sellPrice) || sellPrice < 0) {
      return NextResponse.json({ error: 'قیمت فروش معتبر وارد کنید' }, { status: 400 });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sellDate)) {
      return NextResponse.json({ error: 'تاریخ فروش نامعتبر است' }, { status: 400 });
    }

    const db = getDb();
    const asset = db
      .prepare('SELECT id, quantity FROM assets WHERE id = ?')
      .get(assetId) as { id: number; quantity: number } | undefined;

    if (!asset) {
      return NextResponse.json({ error: 'دارایی یافت نشد' }, { status: 404 });
    }

    const soldRow = db
      .prepare('SELECT COALESCE(SUM(sold_quantity), 0) AS total_sold FROM asset_sales WHERE asset_id = ?')
      .get(assetId) as { total_sold: number };

    const remaining = asset.quantity - soldRow.total_sold;
    if (soldQty > remaining + 1e-8) {
      return NextResponse.json(
        { error: 'مقدار فروش نمی‌تواند از باقیمانده دارایی بیشتر باشد' },
        { status: 400 }
      );
    }

    const newRemaining = Math.max(0, remaining - soldQty);
    const newStatus = newRemaining <= 1e-8 ? 'sold' : 'partial_sold';

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO asset_sales
           (asset_id, sold_quantity, sell_price_per_unit, sell_currency, sell_date, notes)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(assetId, soldQty, sellPrice, sellCurrency, sellDate, notes);

      db.prepare(
        `UPDATE assets SET status = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(newStatus, assetId);
    });
    tx();

    return NextResponse.json({ ok: true, status: newStatus }, { status: 201 });
  } catch (error) {
    console.error('Asset sell POST error:', error);
    return NextResponse.json({ error: 'خطا در ثبت فروش دارایی' }, { status: 500 });
  }
}
