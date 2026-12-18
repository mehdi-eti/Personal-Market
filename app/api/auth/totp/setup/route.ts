import { NextRequest, NextResponse } from 'next/server';
import { AuthUserRow, requireAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { buildOtpAuthUri, generateTotpSecret } from '@/lib/totp';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) {
    return auth.errorResponse;
  }

  try {
    const db = getDb();
    const user = db
      .prepare(
        `SELECT id, totp_enabled
         FROM auth_users
         WHERE id = ?`
      )
      .get(auth.session.userId) as Pick<AuthUserRow, 'id' | 'totp_enabled'> | undefined;

    if (!user) {
      return NextResponse.json(
        { error: 'حساب کاربری یافت نشد.' },
        { status: 401 }
      );
    }

    const secret = generateTotpSecret(20);
    db.prepare(
      `UPDATE auth_users
       SET totp_pending_secret = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(secret, user.id);

    const otpauthUri = buildOtpAuthUri({
      secret,
      issuer: 'Hesabyar',
      accountLabel: 'Personal Account',
    });

    return NextResponse.json(
      {
        secret,
        otpauth_uri: otpauthUri,
        totp_enabled: user.totp_enabled === 1,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (error) {
    console.error('POST /api/auth/totp/setup failed:', error);
    return NextResponse.json(
      { error: 'خطا در تولید کلید راه‌اندازی Authenticator' },
      { status: 500 }
    );
  }
}
