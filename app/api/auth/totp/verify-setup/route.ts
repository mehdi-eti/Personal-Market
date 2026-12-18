import { NextRequest, NextResponse } from 'next/server';
import { AuthUserRow, requireAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { normalizeOtpCode, verifyTotpCode } from '@/lib/totp';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) {
    return auth.errorResponse;
  }

  try {
    const body = (await req.json()) as { code?: unknown };
    const normalizedCode = normalizeOtpCode(body.code);

    if (!/^\d{6}$/.test(normalizedCode)) {
      return NextResponse.json(
        { error: 'لطفاً کد ۶ رقمی نمایش‌داده‌شده در برنامه Authenticator را وارد کنید.' },
        { status: 400 }
      );
    }

    const db = getDb();
    const user = db
      .prepare(
        `SELECT id, totp_pending_secret
         FROM auth_users
         WHERE id = ?`
      )
      .get(auth.session.userId) as
      | Pick<AuthUserRow, 'id' | 'totp_pending_secret'>
      | undefined;

    if (!user) {
      return NextResponse.json(
        { error: 'حساب کاربری یافت نشد.' },
        { status: 401 }
      );
    }

    if (!user.totp_pending_secret) {
      return NextResponse.json(
        { error: 'کلید فعالی برای ثبت پیدا نشد. لطفاً دوباره کد QR جدید دریافت کنید.' },
        { status: 400 }
      );
    }

    const verification = verifyTotpCode(user.totp_pending_secret, normalizedCode);
    if (!verification.valid || verification.matchedStep === null) {
      return NextResponse.json(
        {
          error:
            'کد ۶ رقمی واردشده صحیح نیست. مطمئن شوید ساعت دستگاه شما دقیق است و دوباره تلاش کنید.',
        },
        { status: 400 }
      );
    }

    db.prepare(
      `UPDATE auth_users
       SET totp_secret = ?,
           totp_pending_secret = NULL,
           totp_enabled = 1,
           totp_last_used_step = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(user.totp_pending_secret, verification.matchedStep, user.id);

    return NextResponse.json(
      {
        success: true,
        totp_enabled: true,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (error) {
    console.error('POST /api/auth/totp/verify-setup failed:', error);
    return NextResponse.json(
      { error: 'خطا در تایید و فعال‌سازی Authenticator' },
      { status: 500 }
    );
  }
}
