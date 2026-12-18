import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  AuthUserRow,
  createSessionToken,
  requireAuth,
} from '@/lib/auth';
import { hashSecret, verifySecret } from '@/lib/crypto-hash';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = requireAuth(req, { allowPendingSetup: true });
  if ('errorResponse' in auth) {
    return auth.errorResponse;
  }

  try {
    const body = (await req.json()) as {
      current_password?: unknown;
      new_username?: unknown;
      new_password?: unknown;
      confirm_password?: unknown;
    };

    const newUsername =
      typeof body.new_username === 'string' ? body.new_username.trim() : '';
    const newPassword =
      typeof body.new_password === 'string' ? body.new_password : '';
    const confirmPassword =
      typeof body.confirm_password === 'string' ? body.confirm_password : '';
    const currentPassword =
      typeof body.current_password === 'string' ? body.current_password : '';

    const db = getDb();
    const user = db
      .prepare(
        `SELECT id, username_hash, password_hash, must_change_credentials, credentials_version, totp_enabled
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

    if (user.must_change_credentials === 0) {
      if (!currentPassword || !verifySecret(currentPassword, user.password_hash)) {
        return NextResponse.json(
          { error: 'رمز عبور فعلی اشتباه است.' },
          { status: 400 }
        );
      }
    }

    if (newUsername.length < 3 || newUsername.length > 50 || /\s/.test(newUsername)) {
      return NextResponse.json(
        { error: 'نام کاربری جدید باید بین ۳ تا ۵۰ کاراکتر و بدون فاصله باشد.' },
        { status: 400 }
      );
    }

    if (
      newUsername.toLowerCase() === 'admin' ||
      verifySecret(newUsername, user.username_hash)
    ) {
      return NextResponse.json(
        { error: 'باید نام کاربری را به مقداری غیر از نام کاربری اولیه تغییر دهید.' },
        { status: 400 }
      );
    }

    if (newPassword.length < 6 || newPassword.length > 128) {
      return NextResponse.json(
        { error: 'رمز عبور جدید باید حداقل ۶ کاراکتر باشد.' },
        { status: 400 }
      );
    }

    if (
      newPassword.toLowerCase() === 'admin' ||
      verifySecret(newPassword, user.password_hash)
    ) {
      return NextResponse.json(
        { error: 'باید رمز عبور را به مقداری غیر از رمز عبور اولیه تغییر دهید.' },
        { status: 400 }
      );
    }

    if (newPassword.toLowerCase() === newUsername.toLowerCase()) {
      return NextResponse.json(
        { error: 'رمز عبور جدید نباید با نام کاربری یکسان باشد.' },
        { status: 400 }
      );
    }

    if (newPassword !== confirmPassword) {
      return NextResponse.json(
        { error: 'تکرار رمز عبور جدید با رمز عبور مطابقت ندارد.' },
        { status: 400 }
      );
    }

    const nextVersion = user.credentials_version + 1;
    const nextUsernameHash = hashSecret(newUsername);
    const nextPasswordHash = hashSecret(newPassword);

    db.prepare(
      `UPDATE auth_users
       SET username_hash = ?,
           password_hash = ?,
           must_change_credentials = 0,
           credentials_version = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextUsernameHash, nextPasswordHash, nextVersion, user.id);

    const token = createSessionToken(user.id, nextVersion);
    const res = NextResponse.json({
      success: true,
      must_change_credentials: false,
      totp_enabled: user.totp_enabled === 1,
    });
    attachSessionCookie(res, req, token);
    return res;
  } catch (error) {
    console.error('POST /api/auth/setup-credentials failed:', error);
    return NextResponse.json(
      { error: 'خطا در ذخیره‌سازی نام کاربری و رمز عبور جدید' },
      { status: 500 }
    );
  }
}
