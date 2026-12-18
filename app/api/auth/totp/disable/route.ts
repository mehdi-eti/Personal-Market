import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  AuthUserRow,
  createSessionToken,
  requireAuth,
} from '@/lib/auth';
import { verifySecret } from '@/lib/crypto-hash';
import { getDb } from '@/lib/db';
import { normalizeOtpCode, verifyTotpCode } from '@/lib/totp';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) {
    return auth.errorResponse;
  }

  try {
    const body = (await req.json()) as {
      current_password?: unknown;
      code?: unknown;
    };

    const currentPassword =
      typeof body.current_password === 'string' ? body.current_password : '';
    const normalizedCode = normalizeOtpCode(body.code);

    if (!currentPassword) {
      return NextResponse.json(
        { error: 'برای غیرفعال‌سازی Authenticator، رمز عبور فعلی الزامی است.' },
        { status: 400 }
      );
    }

    if (!/^\d{6}$/.test(normalizedCode)) {
      return NextResponse.json(
        { error: 'کد ۶ رقمی فعلی برنامه Authenticator را وارد کنید.' },
        { status: 400 }
      );
    }

    const db = getDb();
    const user = db
      .prepare(
        `SELECT id, password_hash, credentials_version, totp_secret, totp_enabled, totp_last_used_step
         FROM auth_users
         WHERE id = ?`
      )
      .get(auth.session.userId) as AuthUserRow | undefined;

    if (!user) {
      return NextResponse.json(
        { error: 'حساب کاربری یافت نشد.' },
        { status: 401 }
      );
    }

    if (!verifySecret(currentPassword, user.password_hash)) {
      return NextResponse.json(
        { error: 'رمز عبور فعلی اشتباه است.' },
        { status: 400 }
      );
    }

    if (user.totp_enabled !== 1 || !user.totp_secret) {
      return NextResponse.json(
        { error: 'ورود با Authenticator در حال حاضر فعال نیست.' },
        { status: 400 }
      );
    }

    const verification = verifyTotpCode(user.totp_secret, normalizedCode, {
      minValidStep: user.totp_last_used_step ?? -1,
    });

    if (!verification.valid || verification.matchedStep === null) {
      return NextResponse.json(
        { error: 'کد ۶ رقمی Authenticator صحیح یا معتبر نیست.' },
        { status: 400 }
      );
    }

    const nextVersion = user.credentials_version + 1;
    db.prepare(
      `UPDATE auth_users
       SET totp_secret = NULL,
           totp_pending_secret = NULL,
           totp_enabled = 0,
           totp_last_used_step = NULL,
           credentials_version = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextVersion, user.id);

    const newSessionToken = createSessionToken(user.id, nextVersion);
    const res = NextResponse.json(
      {
        success: true,
        totp_enabled: false,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
    attachSessionCookie(res, req, newSessionToken);
    return res;
  } catch (error) {
    console.error('POST /api/auth/totp/disable failed:', error);
    return NextResponse.json(
      { error: 'خطا در غیرفعال‌سازی ورود با Authenticator' },
      { status: 500 }
    );
  }
}
