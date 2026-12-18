import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  BackupCryptoError,
  decryptBackupWithPassword,
  isEncryptedBackupEnvelope,
} from '@/lib/backup-crypto';
import {
  BackupValidationError,
  getAutoBackupOverview,
  restoreFullBackup,
} from '@/server/backup-service';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const body = (await req.json()) as {
      backup?: unknown;
      encrypted_backup?: unknown;
      password?: unknown;
    };

    const candidate = body.encrypted_backup ?? body.backup ?? body;
    const password = typeof body.password === 'string' ? body.password : '';

    const rawPayload = isEncryptedBackupEnvelope(candidate)
      ? decryptBackupWithPassword(candidate, password)
      : candidate;

    const result = restoreFullBackup(rawPayload);
    return NextResponse.json(
      {
        success: true,
        ...result,
        auto_backup: getAutoBackupOverview(),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (
      error instanceof BackupCryptoError ||
      error instanceof BackupValidationError
    ) {
      return NextResponse.json(
        { error: error.message },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { error: 'فایل انتخاب‌شده JSON معتبر نیست.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('POST /api/backup/restore failed:', error);
    return NextResponse.json(
      { error: 'خطا در بازگردانی فایل پشتیبان' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
