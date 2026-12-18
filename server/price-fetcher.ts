import { getDb } from '@/lib/db';
import { addJalaliMonths, getTehranIsoDate } from '@/lib/jalali';
import type { AssetCategory, PriceSyncMeta } from '@/types/finance';

interface FetchedQuote {
  slug: string;
  price_irt: number;
  price_usd: number | null;
  source: string;
}

interface TgjuEntry {
  p?: string;
  ts?: string;
}

interface TgjuAjaxResponse {
  current?: Record<string, TgjuEntry>;
}

interface TgjuSummaryTableResponse {
  data?: unknown[][];
}

export interface PriceRefreshResult {
  success: boolean;
  updated_count: number;
  recorded_at: string;
  warnings: string[];
  sources_used: string[];
  meta: PriceSyncMeta;
}

function getSetting(key: string): string | null {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

function setSetting(key: string, value: string): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO app_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, value);
}

export function getPriceSyncMeta(): PriceSyncMeta {
  return {
    last_auto_fetch_date: getSetting('last_auto_fetch_date'),
    last_fetch_at: getSetting('last_fetch_at'),
    last_fetch_status: getSetting('last_fetch_status'),
    last_fetch_message: getSetting('last_fetch_message'),
  };
}

function parseTgjuNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseTgjuRialToToman(raw: string | undefined): number | null {
  const rial = parseTgjuNumber(raw);
  if (rial === null) return null;
  return Math.round(rial / 10);
}

async function fetchTgjuCurrentRates(): Promise<Record<string, TgjuEntry>> {
  const res = await fetch('https://call.tgju.org/ajax.json', {
    method: 'GET',
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; HesabYar/1.0)',
      Accept: 'application/json',
      Referer: 'https://www.tgju.org/',
    },
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = (await res.json()) as TgjuAjaxResponse;
  if (!data || typeof data.current !== 'object' || data.current === null) {
    throw new Error('ساختار پاسخ TGJU نامعتبر است');
  }
  return data.current;
}

async function fetchTgjuHistorySeries(
  symbol: string,
  length = 140
): Promise<Array<{ date: string; close: number }>> {
  const url = `https://api.tgju.org/v1/market/indicator/summary-table-data/${encodeURIComponent(
    symbol
  )}?length=${length}&start=0&lang=fa`;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; HesabYar/1.0)',
      Accept: 'application/json',
      Referer: 'https://www.tgju.org/',
    },
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} (${symbol})`);
  }

  const json = (await res.json()) as TgjuSummaryTableResponse;
  const rows = Array.isArray(json.data) ? json.data : [];
  const byDate = new Map<string, number>();

  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 7) continue;
    const rawClose = typeof row[3] === 'string' ? row[3] : String(row[3] ?? '');
    const rawDate = typeof row[6] === 'string' ? row[6] : '';
    const close = parseTgjuNumber(rawClose);
    const isoDate = rawDate.trim().replace(/\//g, '-');
    if (close !== null && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) && !byDate.has(isoDate)) {
      byDate.set(isoDate, close);
    }
  }

  return Array.from(byDate.entries())
    .map(([date, close]) => ({ date, close }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function getLatestSavedPriceIrt(slug: string): number | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT ph.price_irt
       FROM price_history ph
       JOIN asset_categories ac ON ac.id = ph.category_id
       WHERE ac.slug = ?
       ORDER BY ph.recorded_at DESC
       LIMIT 1`
    )
    .get(slug) as { price_irt: number } | undefined;
  return row ? row.price_irt : null;
}

const TGJU_IRAN_KEY_MAP: Record<string, string> = {
  usd_irr: 'price_dollar_rl',
  gold_18k: 'geram18',
  gold_mithqal: 'mesghal',
  coin_emami: 'sekee',
  silver_irr: 'silver_999',
};

const TGJU_CRYPTO_BASE_MAP: Record<string, string> = {
  usdt: 'crypto-tether',
  btc: 'crypto-bitcoin',
  eth: 'crypto-ethereum',
};

function resolveTgjuCryptoBaseKey(cat: AssetCategory): string | null {
  if (TGJU_CRYPTO_BASE_MAP[cat.slug]) {
    return TGJU_CRYPTO_BASE_MAP[cat.slug];
  }
  const rawCode = cat.symbol_code?.toLowerCase().trim();
  if (!rawCode) return null;
  return rawCode.startsWith('crypto-') ? rawCode : `crypto-${rawCode}`;
}

export async function refreshAllMarketPrices(isAuto = false): Promise<PriceRefreshResult> {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const tehranDate = getTehranIsoDate();
  const warnings: string[] = [];
  const sourcesUsed = new Set<string>();

  const categories = db
    .prepare('SELECT * FROM asset_categories ORDER BY id ASC')
    .all() as AssetCategory[];

  let currentRates: Record<string, TgjuEntry> | null = null;
  try {
    currentRates = await fetchTgjuCurrentRates();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'خطای نامشخص';
    warnings.push(`خطا در دریافت نرخ از tgju.org (${msg})`);
  }

  const quotes: FetchedQuote[] = [];

  if (currentRates) {
    sourcesUsed.add('tgju');

    const tgjuUsdIrt = parseTgjuRialToToman(currentRates['price_dollar_rl']?.p);
    const tgjuUsdtIrt = parseTgjuRialToToman(currentRates['crypto-tether-irr']?.p);
    const effectiveUsdIrt =
      tgjuUsdIrt ??
      tgjuUsdtIrt ??
      getLatestSavedPriceIrt('usd_irr') ??
      getLatestSavedPriceIrt('usdt');

    const goldOzUsd = parseTgjuNumber(currentRates['ons']?.p);
    const silverOzUsd = parseTgjuNumber(currentRates['silver']?.p);

    for (const cat of categories) {
      if (cat.slug === 'cash_irt') continue;

      // 1. Iran Market
      if (cat.market === 'iran') {
        const tgjuKey =
          TGJU_IRAN_KEY_MAP[cat.slug] ??
          (cat.is_default === 0 ? cat.symbol_code?.trim() : undefined);

        if (tgjuKey) {
          const tomanVal = parseTgjuRialToToman(currentRates[tgjuKey]?.p);
          if (tomanVal !== null) {
            quotes.push({
              slug: cat.slug,
              price_irt: tomanVal,
              price_usd: null,
              source: 'tgju',
            });
            continue;
          }
        }
        continue;
      }

      // 2. Global Market
      if (cat.market === 'global') {
        if (cat.slug === 'global_gold_oz' && goldOzUsd && effectiveUsdIrt) {
          quotes.push({
            slug: cat.slug,
            price_irt: Math.round(goldOzUsd * effectiveUsdIrt),
            price_usd: Number(goldOzUsd.toFixed(2)),
            source: 'tgju',
          });
        } else if (cat.slug === 'global_silver_oz' && silverOzUsd && effectiveUsdIrt) {
          quotes.push({
            slug: cat.slug,
            price_irt: Math.round(silverOzUsd * effectiveUsdIrt),
            price_usd: Number(silverOzUsd.toFixed(2)),
            source: 'tgju',
          });
        } else if (cat.slug === 'global_usd' && effectiveUsdIrt) {
          quotes.push({
            slug: cat.slug,
            price_irt: Math.round(effectiveUsdIrt),
            price_usd: 1,
            source: 'tgju',
          });
        }
        continue;
      }

      // 3. Crypto Market (TGJU provides both USD and IRR pairs)
      if (cat.market === 'crypto') {
        const baseKey = resolveTgjuCryptoBaseKey(cat);
        if (!baseKey) continue;

        const usdVal = parseTgjuNumber(currentRates[baseKey]?.p);
        const irrTomanVal = parseTgjuRialToToman(currentRates[`${baseKey}-irr`]?.p);

        const finalUsd = cat.slug === 'usdt' ? (usdVal ?? 1) : usdVal;
        const finalIrt =
          irrTomanVal ??
          (finalUsd && effectiveUsdIrt ? Math.round(finalUsd * effectiveUsdIrt) : null);

        if (finalIrt !== null) {
          quotes.push({
            slug: cat.slug,
            price_irt: finalIrt,
            price_usd:
              finalUsd !== null
                ? Number(finalUsd.toFixed(finalUsd < 10 ? 4 : 2))
                : null,
            source: 'tgju',
          });
        }
      }
    }
  }

  const catBySlug = new Map(categories.map((c) => [c.slug, c]));
  const insertPrice = db.prepare(`
    INSERT INTO price_history (category_id, price_irt, price_usd, source, recorded_at, recorded_date)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    for (const q of quotes) {
      const cat = catBySlug.get(q.slug);
      if (!cat) continue;
      insertPrice.run(cat.id, q.price_irt, q.price_usd, q.source, nowIso, tehranDate);
    }
  });
  tx();

  const updatedCount = quotes.length;
  const status =
    updatedCount === 0 ? 'failed' : warnings.length > 0 ? 'partial' : 'success';
  const summaryMessage =
    updatedCount > 0
      ? `${updatedCount} قیمت از شبکه اطلاع‌رسانی طلا و ارز (tgju.org) بروزرسانی شد.`
      : 'دریافت قیمت از tgju.org انجام نشد؛ آخرین قیمت‌های ذخیره شده نمایش داده می‌شوند.';

  if (isAuto && updatedCount > 0) {
    setSetting('last_auto_fetch_date', tehranDate);
  } else if (isAuto && !getSetting('last_auto_fetch_date')) {
    setSetting('last_auto_fetch_date', tehranDate);
  }
  if (!isAuto && updatedCount > 0) {
    setSetting('last_auto_fetch_date', tehranDate);
  }
  if (updatedCount > 0) {
    setSetting('tgju_enabled', '1');
  }

  setSetting('last_fetch_at', nowIso);
  setSetting('last_fetch_status', status);
  setSetting('last_fetch_message', summaryMessage);

  return {
    success: updatedCount > 0,
    updated_count: updatedCount,
    recorded_at: nowIso,
    warnings,
    sources_used: Array.from(sourcesUsed),
    meta: getPriceSyncMeta(),
  };
}

export async function resetAndBackfillTgjuHistory(
  months = 3
): Promise<PriceRefreshResult> {
  const db = getDb();
  const today = getTehranIsoDate();
  const fromDate = addJalaliMonths(today, -months);
  const warnings: string[] = [];

  const categories = db
    .prepare('SELECT * FROM asset_categories ORDER BY id ASC')
    .all() as AssetCategory[];

  const symbolsToFetch = new Set<string>(['price_dollar_rl', 'ons', 'silver']);
  for (const cat of categories) {
    if (cat.slug === 'cash_irt') continue;
    if (cat.market === 'iran') {
      const key =
        TGJU_IRAN_KEY_MAP[cat.slug] ??
        (cat.is_default === 0 ? cat.symbol_code?.trim() : undefined);
      if (key) symbolsToFetch.add(key);
    } else if (cat.market === 'crypto') {
      const baseKey = resolveTgjuCryptoBaseKey(cat);
      if (baseKey) {
        symbolsToFetch.add(baseKey);
        symbolsToFetch.add(`${baseKey}-irr`);
      }
    }
  }

  const seriesMap = new Map<string, Array<{ date: string; close: number }>>();
  const symbolList = Array.from(symbolsToFetch);

  const settled = await Promise.allSettled(
    symbolList.map(async (sym) => ({
      sym,
      rows: await fetchTgjuHistorySeries(sym, 140),
    }))
  );

  for (let i = 0; i < settled.length; i += 1) {
    const res = settled[i];
    if (res.status === 'fulfilled') {
      seriesMap.set(res.value.sym, res.value.rows);
    } else {
      warnings.push(`خطا در دریافت تاریخچه ${symbolList[i]} از TGJU`);
    }
  }

  const usdSeries = (seriesMap.get('price_dollar_rl') ?? []).map((pt) => ({
    date: pt.date,
    toman: Math.round(pt.close / 10),
  }));

  const resolveUsdTomanOnDate = (targetDate: string): number | null => {
    if (usdSeries.length === 0) return null;
    let candidate: number | null = null;
    for (const pt of usdSeries) {
      if (pt.date <= targetDate) {
        candidate = pt.toman;
      } else {
        break;
      }
    }
    return candidate ?? usdSeries[0].toman;
  };

  interface HistoricalRowInsert {
    category_id: number;
    price_irt: number;
    price_usd: number | null;
    source: string;
    recorded_at: string;
    recorded_date: string;
  }

  const rowsToInsert: HistoricalRowInsert[] = [];

  for (const cat of categories) {
    if (cat.slug === 'cash_irt') continue;

    if (cat.market === 'iran') {
      const tgjuKey =
        TGJU_IRAN_KEY_MAP[cat.slug] ??
        (cat.is_default === 0 ? cat.symbol_code?.trim() : undefined);
      if (!tgjuKey) continue;
      const rows = seriesMap.get(tgjuKey) ?? [];
      for (const r of rows) {
        if (r.date < fromDate || r.date >= today) continue;
        rowsToInsert.push({
          category_id: cat.id,
          price_irt: Math.round(r.close / 10),
          price_usd: null,
          source: 'tgju',
          recorded_at: `${r.date}T16:30:00.000Z`,
          recorded_date: r.date,
        });
      }
      continue;
    }

    if (cat.market === 'global') {
      if (cat.slug === 'global_usd') {
        for (const r of usdSeries) {
          if (r.date < fromDate || r.date >= today) continue;
          rowsToInsert.push({
            category_id: cat.id,
            price_irt: r.toman,
            price_usd: 1,
            source: 'tgju',
            recorded_at: `${r.date}T16:30:00.000Z`,
            recorded_date: r.date,
          });
        }
      } else if (cat.slug === 'global_gold_oz') {
        for (const r of seriesMap.get('ons') ?? []) {
          if (r.date < fromDate || r.date >= today) continue;
          const usdToman = resolveUsdTomanOnDate(r.date);
          if (!usdToman) continue;
          rowsToInsert.push({
            category_id: cat.id,
            price_irt: Math.round(r.close * usdToman),
            price_usd: Number(r.close.toFixed(2)),
            source: 'tgju',
            recorded_at: `${r.date}T16:30:00.000Z`,
            recorded_date: r.date,
          });
        }
      } else if (cat.slug === 'global_silver_oz') {
        for (const r of seriesMap.get('silver') ?? []) {
          if (r.date < fromDate || r.date >= today) continue;
          const usdToman = resolveUsdTomanOnDate(r.date);
          if (!usdToman) continue;
          rowsToInsert.push({
            category_id: cat.id,
            price_irt: Math.round(r.close * usdToman),
            price_usd: Number(r.close.toFixed(2)),
            source: 'tgju',
            recorded_at: `${r.date}T16:30:00.000Z`,
            recorded_date: r.date,
          });
        }
      }
      continue;
    }

    if (cat.market === 'crypto') {
      const baseKey = resolveTgjuCryptoBaseKey(cat);
      if (!baseKey) continue;
      const usdRows = seriesMap.get(baseKey) ?? [];
      const irrRows = seriesMap.get(`${baseKey}-irr`) ?? [];

      const usdByDate = new Map(usdRows.map((r) => [r.date, r.close]));
      const irrByDate = new Map(
        irrRows.map((r) => [r.date, Math.round(r.close / 10)])
      );
      const allDates = Array.from(
        new Set([...usdByDate.keys(), ...irrByDate.keys()])
      ).sort();

      for (const d of allDates) {
        if (d < fromDate || d >= today) continue;
        const rawUsd = usdByDate.get(d);
        const finalUsd = cat.slug === 'usdt' ? (rawUsd ?? 1) : (rawUsd ?? null);
        const irrToman = irrByDate.get(d);
        const usdToman = resolveUsdTomanOnDate(d);
        const finalIrt =
          irrToman ??
          (finalUsd !== null && usdToman ? Math.round(finalUsd * usdToman) : null);

        if (finalIrt !== null) {
          rowsToInsert.push({
            category_id: cat.id,
            price_irt: finalIrt,
            price_usd:
              finalUsd !== null
                ? Number(finalUsd.toFixed(finalUsd < 10 ? 4 : 2))
                : null,
            source: 'tgju',
            recorded_at: `${d}T16:30:00.000Z`,
            recorded_date: d,
          });
        }
      }
    }
  }

  const insertStmt = db.prepare(`
    INSERT INTO price_history (category_id, price_irt, price_usd, source, recorded_at, recorded_date)
    VALUES (@category_id, @price_irt, @price_usd, @source, @recorded_at, @recorded_date)
  `);

  const replaceTx = db.transaction(() => {
    db.prepare('DELETE FROM price_history').run();
    for (const row of rowsToInsert) {
      insertStmt.run(row);
    }
  });
  replaceTx();

  const liveResult = await refreshAllMarketPrices(false);
  const totalInserted = rowsToInsert.length + liveResult.updated_count;

  setSetting(
    'last_fetch_message',
    `${totalInserted} رکورد قیمت (۳ ماه گذشته تا امروز) از tgju.org در دیتابیس ذخیره شد.`
  );

  return {
    success: totalInserted > 0,
    updated_count: totalInserted,
    recorded_at: liveResult.recorded_at,
    warnings: [...warnings, ...liveResult.warnings],
    sources_used: ['tgju'],
    meta: getPriceSyncMeta(),
  };
}

export async function ensureDailyAutoFetch(): Promise<PriceRefreshResult | null> {
  const today = getTehranIsoDate();
  const lastAutoDate = getSetting('last_auto_fetch_date');
  const tgjuEnabled = getSetting('tgju_enabled');
  if (lastAutoDate === today && tgjuEnabled === '1') {
    return null;
  }
  return refreshAllMarketPrices(true);
}
