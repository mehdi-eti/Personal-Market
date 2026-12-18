#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const monthsArg = Number(process.argv[2] || '3');
const MONTHS = Number.isFinite(monthsArg) && monthsArg > 0 ? Math.min(24, Math.floor(monthsArg)) : 3;

function resolveDbPath() {
  const custom = process.env.SQLITE_DB_PATH?.trim();
  if (custom) {
    return path.isAbsolute(custom) ? custom : path.join(process.cwd(), custom);
  }
  return path.join(process.cwd(), 'data', 'hesabyar.db');
}

function getTehranIsoDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

function getDateDaysAgo(isoDate, days) {
  const ms = new Date(`${isoDate}T00:00:00Z`).getTime() - days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

function parseTgjuNumber(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/,/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseTgjuRialToToman(raw) {
  const rial = parseTgjuNumber(raw);
  return rial === null ? null : Math.round(rial / 10);
}

async function fetchTgjuCurrentRates() {
  const res = await fetch('https://call.tgju.org/ajax.json', {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; HesabYar-CLI/1.0)',
      Accept: 'application/json',
      Referer: 'https://www.tgju.org/',
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`TGJU live HTTP ${res.status}`);
  const data = await res.json();
  if (!data || typeof data.current !== 'object' || data.current === null) {
    throw new Error('ساختار پاسخ لحظه‌ای TGJU نامعتبر است');
  }
  return data.current;
}

async function fetchTgjuHistorySeries(symbol, length) {
  const url = `https://api.tgju.org/v1/market/indicator/summary-table-data/${encodeURIComponent(
    symbol
  )}?length=${length}&start=0&lang=fa`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; HesabYar-CLI/1.0)',
      Accept: 'application/json',
      Referer: 'https://www.tgju.org/',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`TGJU history HTTP ${res.status} (${symbol})`);
  const json = await res.json();
  const rows = Array.isArray(json.data) ? json.data : [];
  const byDate = new Map();

  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 7) continue;
    const close = parseTgjuNumber(row[3]);
    const isoDate = String(row[6] ?? '').trim().replace(/\//g, '-');
    if (close !== null && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) && !byDate.has(isoDate)) {
      byDate.set(isoDate, close);
    }
  }

  return Array.from(byDate.entries())
    .map(([date, close]) => ({ date, close }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

const TGJU_IRAN_KEY_MAP = {
  usd_irr: 'price_dollar_rl',
  gold_18k: 'geram18',
  gold_mithqal: 'mesghal',
  coin_emami: 'sekee',
  silver_irr: 'silver_999',
};

const TGJU_CRYPTO_BASE_MAP = {
  usdt: 'crypto-tether',
  btc: 'crypto-bitcoin',
  eth: 'crypto-ethereum',
};

function resolveCryptoBaseKey(cat) {
  if (TGJU_CRYPTO_BASE_MAP[cat.slug]) return TGJU_CRYPTO_BASE_MAP[cat.slug];
  const raw = cat.symbol_code?.toLowerCase().trim();
  if (!raw) return null;
  return raw.startsWith('crypto-') ? raw : `crypto-${raw}`;
}

async function main() {
  const dbPath = resolveDbPath();
  if (!fs.existsSync(dbPath)) {
    console.error(`فایل دیتابیس در مسیر ${dbPath} پیدا نشد. ابتدا یک بار برنامه را اجرا کنید.`);
    process.exit(1);
  }

  const db = new Database(dbPath);
  const categories = db.prepare('SELECT * FROM asset_categories ORDER BY id ASC').all();
  const today = getTehranIsoDate();
  const fromDate = getDateDaysAgo(today, MONTHS * 31);
  const length = Math.max(140, MONTHS * 40);

  console.log(`در حال دریافت تاریخچه ${MONTHS} ماهه از tgju.org (از ${fromDate} تا ${today})...`);

  const symbols = new Set(['price_dollar_rl', 'ons', 'silver']);
  for (const cat of categories) {
    if (cat.slug === 'cash_irt') continue;
    if (cat.market === 'iran') {
      const k =
        TGJU_IRAN_KEY_MAP[cat.slug] ??
        (cat.is_default === 0 ? cat.symbol_code?.trim() : undefined);
      if (k) symbols.add(k);
    } else if (cat.market === 'crypto') {
      const base = resolveCryptoBaseKey(cat);
      if (base) {
        symbols.add(base);
        symbols.add(`${base}-irr`);
      }
    }
  }

  const seriesMap = new Map();
  const symbolList = Array.from(symbols);
  const settled = await Promise.allSettled(
    symbolList.map(async (sym) => ({
      sym,
      rows: await fetchTgjuHistorySeries(sym, length),
    }))
  );

  for (let i = 0; i < settled.length; i += 1) {
    const res = settled[i];
    if (res.status === 'fulfilled') {
      seriesMap.set(res.value.sym, res.value.rows);
    } else {
      console.warn(`هشدار: دریافت تاریخچه ${symbolList[i]} ناموفق بود (${res.reason?.message || 'error'})`);
    }
  }

  const currentRates = await fetchTgjuCurrentRates();

  const usdSeries = (seriesMap.get('price_dollar_rl') ?? []).map((pt) => ({
    date: pt.date,
    toman: Math.round(pt.close / 10),
  }));

  const resolveUsdTomanOnDate = (targetDate) => {
    if (usdSeries.length === 0) return null;
    let candidate = null;
    for (const pt of usdSeries) {
      if (pt.date <= targetDate) candidate = pt.toman;
      else break;
    }
    return candidate ?? usdSeries[0].toman;
  };

  const rowsToInsert = [];

  for (const cat of categories) {
    if (cat.slug === 'cash_irt') continue;

    if (cat.market === 'iran') {
      const key =
        TGJU_IRAN_KEY_MAP[cat.slug] ??
        (cat.is_default === 0 ? cat.symbol_code?.trim() : undefined);
      if (!key) continue;
      for (const r of seriesMap.get(key) ?? []) {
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
      const baseKey = resolveCryptoBaseKey(cat);
      if (!baseKey) continue;
      const usdByDate = new Map((seriesMap.get(baseKey) ?? []).map((r) => [r.date, r.close]));
      const irrByDate = new Map(
        (seriesMap.get(`${baseKey}-irr`) ?? []).map((r) => [r.date, Math.round(r.close / 10)])
      );
      const allDates = Array.from(new Set([...usdByDate.keys(), ...irrByDate.keys()])).sort();
      for (const d of allDates) {
        if (d < fromDate || d >= today) continue;
        const rawUsd = usdByDate.get(d);
        const finalUsd = cat.slug === 'usdt' ? (rawUsd ?? 1) : (rawUsd ?? null);
        const irrToman = irrByDate.get(d);
        const usdToman = resolveUsdTomanOnDate(d);
        const finalIrt =
          irrToman ?? (finalUsd !== null && usdToman ? Math.round(finalUsd * usdToman) : null);
        if (finalIrt !== null) {
          rowsToInsert.push({
            category_id: cat.id,
            price_irt: finalIrt,
            price_usd:
              finalUsd !== null ? Number(finalUsd.toFixed(finalUsd < 10 ? 4 : 2)) : null,
            source: 'tgju',
            recorded_at: `${d}T16:30:00.000Z`,
            recorded_date: d,
          });
        }
      }
    }
  }

  // Add today's live rates from call.tgju.org/ajax.json
  const nowIso = new Date().toISOString();
  const liveUsdIrt =
    parseTgjuRialToToman(currentRates['price_dollar_rl']?.p) ??
    parseTgjuRialToToman(currentRates['crypto-tether-irr']?.p);
  const liveGoldOzUsd = parseTgjuNumber(currentRates['ons']?.p);
  const liveSilverOzUsd = parseTgjuNumber(currentRates['silver']?.p);

  for (const cat of categories) {
    if (cat.slug === 'cash_irt') continue;
    if (cat.market === 'iran') {
      const key =
        TGJU_IRAN_KEY_MAP[cat.slug] ??
        (cat.is_default === 0 ? cat.symbol_code?.trim() : undefined);
      const val = key ? parseTgjuRialToToman(currentRates[key]?.p) : null;
      if (val !== null) {
        rowsToInsert.push({
          category_id: cat.id,
          price_irt: val,
          price_usd: null,
          source: 'tgju',
          recorded_at: nowIso,
          recorded_date: today,
        });
      }
    } else if (cat.market === 'global') {
      if (cat.slug === 'global_gold_oz' && liveGoldOzUsd && liveUsdIrt) {
        rowsToInsert.push({
          category_id: cat.id,
          price_irt: Math.round(liveGoldOzUsd * liveUsdIrt),
          price_usd: Number(liveGoldOzUsd.toFixed(2)),
          source: 'tgju',
          recorded_at: nowIso,
          recorded_date: today,
        });
      } else if (cat.slug === 'global_silver_oz' && liveSilverOzUsd && liveUsdIrt) {
        rowsToInsert.push({
          category_id: cat.id,
          price_irt: Math.round(liveSilverOzUsd * liveUsdIrt),
          price_usd: Number(liveSilverOzUsd.toFixed(2)),
          source: 'tgju',
          recorded_at: nowIso,
          recorded_date: today,
        });
      } else if (cat.slug === 'global_usd' && liveUsdIrt) {
        rowsToInsert.push({
          category_id: cat.id,
          price_irt: Math.round(liveUsdIrt),
          price_usd: 1,
          source: 'tgju',
          recorded_at: nowIso,
          recorded_date: today,
        });
      }
    } else if (cat.market === 'crypto') {
      const baseKey = resolveCryptoBaseKey(cat);
      if (!baseKey) continue;
      const usdVal = parseTgjuNumber(currentRates[baseKey]?.p);
      const irrVal = parseTgjuRialToToman(currentRates[`${baseKey}-irr`]?.p);
      const finalUsd = cat.slug === 'usdt' ? (usdVal ?? 1) : usdVal;
      const finalIrt =
        irrVal ?? (finalUsd && liveUsdIrt ? Math.round(finalUsd * liveUsdIrt) : null);
      if (finalIrt !== null) {
        rowsToInsert.push({
          category_id: cat.id,
          price_irt: finalIrt,
          price_usd:
            finalUsd !== null ? Number(finalUsd.toFixed(finalUsd < 10 ? 4 : 2)) : null,
          source: 'tgju',
          recorded_at: nowIso,
          recorded_date: today,
        });
      }
    }
  }

  const insertPrice = db.prepare(`
    INSERT INTO price_history (category_id, price_irt, price_usd, source, recorded_at, recorded_date)
    VALUES (@category_id, @price_irt, @price_usd, @source, @recorded_at, @recorded_date)
  `);
  const upsertSetting = db.prepare(`
    INSERT INTO app_settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM price_history').run();
    for (const row of rowsToInsert) {
      insertPrice.run(row);
    }
    upsertSetting.run('last_auto_fetch_date', today);
    upsertSetting.run('last_fetch_at', nowIso);
    upsertSetting.run('last_fetch_status', 'success');
    upsertSetting.run(
      'last_fetch_message',
      `${rowsToInsert.length} رکورد قیمت از tgju.org در دیتابیس ذخیره شد.`
    );
    upsertSetting.run('tgju_enabled', '1');
  });

  tx();

  console.log(`موفق! تعداد ${rowsToInsert.length} رکورد قیمت جایگزین شد.`);
  const summary = db
    .prepare(
      `SELECT ac.slug, COUNT(ph.id) AS count, MIN(ph.recorded_date) AS from_date, MAX(ph.recorded_date) AS to_date
       FROM asset_categories ac
       LEFT JOIN price_history ph ON ph.category_id = ac.id
       WHERE ac.slug != 'cash_irt'
       GROUP BY ac.id
       ORDER BY ac.id`
    )
    .all();
  console.table(summary);
}

main().catch((err) => {
  console.error('خطا در اجرای اسکریپت همگام‌سازی TGJU:', err);
  process.exit(1);
});
