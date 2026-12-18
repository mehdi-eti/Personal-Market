import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  BackupCryptoError,
  decryptBackupWithPassword,
  isEncryptedBackupEnvelope,
} from '@/lib/backup-crypto';
import {
  BackupValidationError,
  inspectBackupPayload,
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
    const isEncrypted = isEncryptedBackupEnvelope(candidate);
    const password = typeof body.password === 'string' ? body.password : '';

    const decryptedPayload = isEncrypted
      ? decryptBackupWithPassword(candidate, password)
      : candidate;

    const info = inspectBackupPayload(decryptedPayload);

    return NextResponse.json(
      {
        is_encrypted: isEncrypted,
        ...info,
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
    console.error('POST /api/backup/inspect failed:', error);
    return NextResponse.json(
      { error: 'خطا در بررسی فایل پشتیبان' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
