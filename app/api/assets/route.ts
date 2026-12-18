import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getTehranIsoDate } from '@/lib/jalali';
import {
  getAssetSalesHistory,
  getAssetsWithValuation,
  getLatestCategoryPrices,
} from '@/server/portfolio-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const assets = getAssetsWithValuation();
    const sales = getAssetSalesHistory();
    const categories = getLatestCategoryPrices();
    return NextResponse.json({ assets, sales, categories });
  } catch (error) {
    console.error('Assets GET error:', error);
    return NextResponse.json(
      { error: 'خطا در دریافت لیست دارایی‌ها' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const body = (await req.json()) as {
      category_id?: number;
      title?: string;
      quantity?: number;
      buy_price_per_unit?: number;
      buy_currency?: string;
      buy_date?: string;
      notes?: string;
    };

    const categoryId = Number(body.category_id);
    const quantity = Number(body.quantity);
    const buyPrice = Number(body.buy_price_per_unit);
    const buyCurrency = body.buy_currency === 'USD' ? 'USD' : 'IRT';
    const buyDate = body.buy_date?.slice(0, 10) || getTehranIsoDate();
    const notes = body.notes?.trim() || null;

    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      return NextResponse.json({ error: 'دسته‌بندی دارایی را انتخاب کنید' }, { status: 400 });
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return NextResponse.json({ error: 'مقدار دارایی باید بزرگ‌تر از صفر باشد' }, { status: 400 });
    }
    if (!Number.isFinite(buyPrice) || buyPrice < 0) {
      return NextResponse.json({ error: 'قیمت خرید معتبر وارد کنید' }, { status: 400 });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(buyDate)) {
      return NextResponse.json({ error: 'فرمت تاریخ خرید نامعتبر است' }, { status: 400 });
    }

    const db = getDb();
    const cat = db
      .prepare('SELECT id, name FROM asset_categories WHERE id = ?')
      .get(categoryId) as { id: number; name: string } | undefined;

    if (!cat) {
      return NextResponse.json({ error: 'دسته‌بندی انتخاب‌شده وجود ندارد' }, { status: 404 });
    }

    const title = body.title?.trim() || cat.name;

    const info = db
      .prepare(
        `INSERT INTO assets
           (category_id, title, quantity, buy_price_per_unit, buy_currency, buy_date, notes, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`
      )
      .run(categoryId, title, quantity, buyPrice, buyCurrency, buyDate, notes);

    return NextResponse.json({ id: Number(info.lastInsertRowid) }, { status: 201 });
  } catch (error) {
    console.error('Assets POST error:', error);
    return NextResponse.json(
      { error: 'خطا در ثبت دارایی جدید' },
      { status: 500 }
    );
  }
}
