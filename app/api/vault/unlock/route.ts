import { NextRequest, NextResponse } from 'next/server';
import {
  attachVaultUnlockCookie,
  AuthUserRow,
  checkLoginRateLimit,
  clearVaultUnlockCookie,
  createVaultUnlockToken,
  getClientRateLimitKey,
  recordFailedLoginAttempt,
  requireAuth,
  resetLoginAttempts,
  VAULT_UNLOCK_TTL_SECONDS,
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

  const rateKey = `vault:${auth.session.userId}:${getClientRateLimitKey(req)}`;
  const limit = checkLoginRateLimit(rateKey);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً ${limit.retryAfterSec} ثانیه دیگر تلاش کنید.`,
      },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const body = (await req.json()) as {
      method?: unknown;
      code?: unknown;
      password?: unknown;
    };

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
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const totpActive = user.totp_enabled === 1 && Boolean(user.totp_secret);
    const requestedMethod =
      body.method === 'totp' || body.method === 'password'
        ? body.method
        : totpActive && body.code !== undefined
        ? 'totp'
        : 'password';

    if (requestedMethod === 'totp') {
      if (!totpActive || !user.totp_secret) {
        return NextResponse.json(
          { error: 'برنامه Authenticator برای این حساب فعال نیست. از رمز عبور استفاده کنید.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const normalizedCode = normalizeOtpCode(body.code);
      if (!/^\d{6}$/.test(normalizedCode)) {
        return NextResponse.json(
          { error: 'لطفاً کد ۶ رقمی برنامه Authenticator را وارد کنید.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const verification = verifyTotpCode(user.totp_secret, normalizedCode, {
        minValidStep: user.totp_last_used_step ?? -1,
      });

      if (!verification.valid || verification.matchedStep === null) {
        recordFailedLoginAttempt(rateKey);
        return NextResponse.json(
          { error: 'کد Authenticator نادرست یا تکراری است. لطفاً کد جدید را وارد کنید.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const stepUpdate = db
        .prepare(
          `UPDATE auth_users
           SET totp_last_used_step = ?,
               updated_at = datetime('now')
           WHERE id = ?
             AND (totp_last_used_step IS NULL OR totp_last_used_step < ?)`
        )
        .run(verification.matchedStep, user.id, verification.matchedStep);

      if (stepUpdate.changes !== 1) {
        recordFailedLoginAttempt(rateKey);
        return NextResponse.json(
          { error: 'این کد قبلاً استفاده شده است. لطفاً تا تولید کد بعدی صبر کنید.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }
    } else {
      const password = typeof body.password === 'string' ? body.password : '';
      if (!password) {
        return NextResponse.json(
          { error: 'لطفاً رمز عبور حساب کاربری را وارد کنید.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      if (!verifySecret(password, user.password_hash)) {
        recordFailedLoginAttempt(rateKey);
        return NextResponse.json(
          { error: 'رمز عبور واردشده اشتباه است.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }

    resetLoginAttempts(rateKey);
    const { token, expiresAt } = createVaultUnlockToken(
      user.id,
      user.credentials_version
    );

    const res = NextResponse.json(
      {
        unlocked: true,
        expires_at: expiresAt,
        remaining_seconds: VAULT_UNLOCK_TTL_SECONDS,
        totp_enabled: totpActive,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
    attachVaultUnlockCookie(res, req, token);
    return res;
  } catch (error) {
    console.error('POST /api/vault/unlock failed:', error);
    return NextResponse.json(
      { error: 'خطا در بازگشایی قفل گاوصندوق رمزها' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) {
    return auth.errorResponse;
  }

  const res = NextResponse.json(
    { unlocked: false, expires_at: null, remaining_seconds: 0 },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  clearVaultUnlockCookie(res, req);
  return res;
}
