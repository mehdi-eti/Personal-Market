import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getTehranIsoDate } from '@/lib/jalali';
import {
  getLatestCategoryPrices,
  getPriceHistory,
  getPriceSeriesByCategory,
} from '@/server/portfolio-service';
import { getPriceSyncMeta } from '@/server/price-fetcher';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const sp = req.nextUrl.searchParams;
    const categoryIdParam = sp.get('categoryId');
    const dateFrom = sp.get('dateFrom') || undefined;
    const dateTo = sp.get('dateTo') || undefined;
    const hourFromParam = sp.get('hourFrom');
    const hourToParam = sp.get('hourTo');

    const categoryId = categoryIdParam ? Number(categoryIdParam) : undefined;
    const hourFrom =
      hourFromParam !== null && hourFromParam !== '' ? Number(hourFromParam) : undefined;
    const hourTo =
      hourToParam !== null && hourToParam !== '' ? Number(hourToParam) : undefined;

    const history = getPriceHistory({
      categoryId: categoryId && Number.isInteger(categoryId) ? categoryId : undefined,
      dateFrom,
      dateTo,
      hourFrom: hourFrom !== undefined && Number.isFinite(hourFrom) ? hourFrom : undefined,
      hourTo: hourTo !== undefined && Number.isFinite(hourTo) ? hourTo : undefined,
      limit: 500,
    });

    const latestPrices = getLatestCategoryPrices();
    const syncMeta = getPriceSyncMeta();
    const seriesByCategory = getPriceSeriesByCategory(250);

    return NextResponse.json({
      history,
      latest_prices: latestPrices,
      series_by_category: seriesByCategory,
      sync_meta: syncMeta,
    });
  } catch (error) {
    console.error('Prices GET error:', error);
    return NextResponse.json({ error: 'خطا در دریافت تاریخچه قیمت‌ها' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const body = (await req.json()) as {
      category_id?: number;
      price_irt?: number;
      price_usd?: number | null;
      recorded_date?: string;
      recorded_time?: string;
    };

    const categoryId = Number(body.category_id);
    const priceIrt = Number(body.price_irt);
    const priceUsd =
      body.price_usd !== undefined && body.price_usd !== null && body.price_usd !== 0
        ? Number(body.price_usd)
        : null;

    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      return NextResponse.json({ error: 'دسته‌بندی را انتخاب کنید' }, { status: 400 });
    }
    if (!Number.isFinite(priceIrt) || priceIrt <= 0) {
      return NextResponse.json({ error: 'قیمت تومانی معتبر وارد کنید' }, { status: 400 });
    }

    const db = getDb();
    const cat = db
      .prepare('SELECT id FROM asset_categories WHERE id = ?')
      .get(categoryId) as { id: number } | undefined;

    if (!cat) {
      return NextResponse.json({ error: 'دسته‌بندی یافت نشد' }, { status: 404 });
    }

    const tehranDate =
      body.recorded_date && /^\d{4}-\d{2}-\d{2}$/.test(body.recorded_date)
        ? body.recorded_date
        : getTehranIsoDate();

    const timePart =
      body.recorded_time && /^\d{2}:\d{2}$/.test(body.recorded_time)
        ? `${body.recorded_time}:00`
        : null;

    // Store accurate ISO timestamp (Iran Standard Time is +03:30)
    const recordedAt = timePart
      ? new Date(`${tehranDate}T${timePart}+03:30`).toISOString()
      : new Date().toISOString();

    const info = db
      .prepare(
        `INSERT INTO price_history
           (category_id, price_irt, price_usd, source, recorded_at, recorded_date)
         VALUES (?, ?, ?, 'manual', ?, ?)`
      )
      .run(categoryId, Math.round(priceIrt), priceUsd, recordedAt, tehranDate);

    return NextResponse.json({ id: Number(info.lastInsertRowid) }, { status: 201 });
  } catch (error) {
    console.error('Prices POST error:', error);
    return NextResponse.json({ error: 'خطا در ثبت دستی قیمت' }, { status: 500 });
  }
}
