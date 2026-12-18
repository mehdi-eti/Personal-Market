import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getCategories, getLatestCategoryPrices } from '@/server/portfolio-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const categories = getLatestCategoryPrices();
    return NextResponse.json({ categories });
  } catch (error) {
    console.error('Categories GET error:', error);
    return NextResponse.json(
      { error: 'خطا در دریافت دسته‌بندی‌ها' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const body = (await req.json()) as {
      name?: string;
      market?: string;
      unit?: string;
      quote_currency?: string;
      symbol_code?: string;
    };

    const name = body.name?.trim();
    const unit = body.unit?.trim();
    const market = body.market;
    const quoteCurrency = body.quote_currency === 'USD' ? 'USD' : 'IRT';
    const symbolCode = body.symbol_code?.trim() || null;

    if (!name || !unit) {
      return NextResponse.json(
        { error: 'نام دسته‌بندی و واحد اندازه‌گیری الزامی است' },
        { status: 400 }
      );
    }

    if (market !== 'iran' && market !== 'global' && market !== 'crypto') {
      return NextResponse.json(
        { error: 'نوع بازار نامعتبر است' },
        { status: 400 }
      );
    }

    const slug = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const db = getDb();

    const info = db
      .prepare(
        `INSERT INTO asset_categories
           (slug, name, market, unit, quote_currency, symbol_code, is_default)
         VALUES (?, ?, ?, ?, ?, ?, 0)`
      )
      .run(slug, name, market, unit, quoteCurrency, symbolCode);

    const created = getCategories().find((c) => c.id === Number(info.lastInsertRowid));
    return NextResponse.json({ category: created }, { status: 201 });
  } catch (error) {
    console.error('Categories POST error:', error);
    return NextResponse.json(
      { error: 'خطا در ثبت دسته‌بندی جدید' },
      { status: 500 }
    );
  }
}
