import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  BackupValidationError,
  createAutoBackupSnapshot,
  ensurePeriodicAutoBackup,
  getAutoBackupOverview,
  updateAutoBackupConfig,
} from '@/server/backup-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    try {
      ensurePeriodicAutoBackup();
    } catch {
      // Never block reading auto-backup status
    }

    return NextResponse.json(getAutoBackupOverview(), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('GET /api/backup/auto failed:', error);
    return NextResponse.json(
      { error: 'خطا در دریافت تنظیمات و لیست بکاپ خودکار' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function PUT(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      enabled?: unknown;
      frequency?: unknown;
      retention_count?: unknown;
      include_vault?: unknown;
    };

    const overview = updateAutoBackupConfig(body);
    return NextResponse.json(overview, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof BackupValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('PUT /api/backup/auto failed:', error);
    return NextResponse.json(
      { error: 'خطا در ذخیره تنظیمات بکاپ خودکار' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    let notes: string | undefined;
    try {
      const body = (await req.json()) as { notes?: unknown };
      if (typeof body.notes === 'string' && body.notes.trim()) {
        notes = body.notes.trim().slice(0, 200);
      }
    } catch {
      // Optional body
    }

    const snapshot = createAutoBackupSnapshot(
      'manual_snapshot',
      notes ?? 'اسنپ‌شات بکاپ فوری توسط کاربر'
    );
    return NextResponse.json(
      {
        snapshot,
        overview: getAutoBackupOverview(),
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('POST /api/backup/auto failed:', error);
    return NextResponse.json(
      { error: 'خطا در تهیه اسنپ‌شات فوری بکاپ' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
