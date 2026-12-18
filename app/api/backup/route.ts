import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getTehranIsoDate } from '@/lib/jalali';
import {
  ensurePeriodicAutoBackup,
  exportFullBackup,
  getAutoBackupOverview,
  getBackupStats,
} from '@/server/backup-service';
import { getPriceSyncMeta } from '@/server/price-fetcher';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    try {
      ensurePeriodicAutoBackup();
    } catch {
      // Never block backup page load on background snapshot error
    }

    const mode = req.nextUrl.searchParams.get('mode');
    if (mode === 'stats') {
      return NextResponse.json(
        {
          stats: getBackupStats(),
          sync_meta: getPriceSyncMeta(),
          auto_backup: getAutoBackupOverview(),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // Unencrypted GET export intentionally excludes vault entries
    const backup = exportFullBackup({ includeVault: false });
    const download = req.nextUrl.searchParams.get('download') === '1';

    if (download) {
      const dateStr = getTehranIsoDate();
      const filename = `hesabyar-backup-${dateStr}.json`;
      return new NextResponse(JSON.stringify(backup, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    return NextResponse.json(backup, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('GET /api/backup failed:', error);
    return NextResponse.json(
      { error: 'خطا در تهیه فایل پشتیبان' },
      { status: 500 }
    );
  }
}
