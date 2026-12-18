import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireVaultAccess } from '@/lib/auth';
import {
  BackupCryptoError,
  encryptBackupWithPassword,
} from '@/lib/backup-crypto';
import { getTehranIsoDate } from '@/lib/jalali';
import { exportFullBackup, getBackupStats } from '@/server/backup-service';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      encrypted?: unknown;
      password?: unknown;
      include_vault?: unknown;
    };

    const encrypted = body.encrypted !== false;
    const includeVault = body.include_vault !== false;
    const password = typeof body.password === 'string' ? body.password : '';

    const stats = getBackupStats();
    const hasVaultData = stats.vault_entries > 0;

    if (includeVault && hasVaultData) {
      if (!encrypted) {
        return NextResponse.json(
          {
            error:
              'برای گنجاندن اطلاعات گاوصندوق رمزها، فایل بکاپ حتماً باید با رمز عبور رمزنگاری شود.',
          },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const vaultAccess = requireVaultAccess(req);
      if ('errorResponse' in vaultAccess) {
        return vaultAccess.errorResponse;
      }
    }

    const payload = exportFullBackup({
      includeVault: encrypted && includeVault,
    });
    const dateStr = getTehranIsoDate();

    if (encrypted) {
      const envelope = encryptBackupWithPassword(payload, password);
      const filename = `hesabyar-backup-${dateStr}.hybackup`;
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

    const filename = `hesabyar-backup-${dateStr}.json`;
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'X-Backup-Filename': filename,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    if (error instanceof BackupCryptoError) {
      return NextResponse.json(
        { error: error.message },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('POST /api/backup/export failed:', error);
    return NextResponse.json(
      { error: 'خطا در تهیه فایل پشتیبان' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
