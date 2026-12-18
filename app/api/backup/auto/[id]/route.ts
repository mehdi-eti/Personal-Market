import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireVaultAccess } from '@/lib/auth';
import {
  BackupCryptoError,
  encryptBackupWithPassword,
} from '@/lib/backup-crypto';
import {
  BackupValidationError,
  deleteAutoBackupSnapshot,
  getAutoBackupOverview,
  getBackupStats,
  loadAutoBackupPayload,
  restoreFromAutoBackupSnapshot,
} from '@/server/backup-service';

export const dynamic = 'force-dynamic';

function parseSnapshotId(rawId: string): number {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new BackupValidationError('شناسه نسخه پشتیبان نامعتبر است.');
  }
  return id;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { id: rawId } = await context.params;
    const id = parseSnapshotId(rawId);
    const body = (await req.json()) as {
      action?: unknown;
      password?: unknown;
      include_vault?: unknown;
    };

    if (body.action === 'restore') {
      const result = restoreFromAutoBackupSnapshot(id);
      return NextResponse.json(
        {
          success: true,
          restored_counts: result.restored_counts,
          stats: getBackupStats(),
          auto_backup: getAutoBackupOverview(),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (body.action === 'download') {
      const { snapshot, payload } = loadAutoBackupPayload(id);
      const includeVault =
        body.include_vault !== false &&
        Boolean(payload.data.vault_entries && payload.data.vault_entries.length > 0);

      if (includeVault) {
        const vaultAccess = requireVaultAccess(req);
        if ('errorResponse' in vaultAccess) {
          return vaultAccess.errorResponse;
        }
      }

      const password = typeof body.password === 'string' ? body.password : '';
      const exportPayload = includeVault
        ? payload
        : {
            ...payload,
            includes_vault: false,
            data: {
              ...payload.data,
              vault_entries: [],
            },
          };

      const envelope = encryptBackupWithPassword(exportPayload, password);
      const filename = `hesabyar-snapshot-${snapshot.backup_date}-${snapshot.id}.hybackup`;

      return new NextResponse(JSON.stringify(envelope, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'X-Backup-Filename': filename,
          'Cache-Control': 'no-store',
        },
      });
    }

    return NextResponse.json(
      { error: 'عملیات درخواستی نامعتبر است.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (
      error instanceof BackupValidationError ||
      error instanceof BackupCryptoError
    ) {
      return NextResponse.json(
        { error: error.message },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('POST /api/backup/auto/[id] failed:', error);
    return NextResponse.json(
      { error: 'خطا در اجرای عملیات روی نسخه پشتیبان' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { id: rawId } = await context.params;
    const id = parseSnapshotId(rawId);
    const deleted = deleteAutoBackupSnapshot(id);
    if (!deleted) {
      return NextResponse.json(
        { error: 'نسخه بکاپ موردنظر یافت نشد.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      {
        success: true,
        auto_backup: getAutoBackupOverview(),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof BackupValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('DELETE /api/backup/auto/[id] failed:', error);
    return NextResponse.json(
      { error: 'خطا در حذف نسخه پشتیبان' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
