import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  AuthUserRow,
  checkLoginRateLimit,
  clearTotpChallengeCookie,
  createSessionToken,
  getClientRateLimitKey,
  isSameOriginMutation,
  recordFailedLoginAttempt,
  resetLoginAttempts,
  TOTP_CHALLENGE_COOKIE_NAME,
  verifyTotpChallengeToken,
} from '@/lib/auth';
import { getDb } from '@/lib/db';
import { normalizeOtpCode, verifyTotpCode } from '@/lib/totp';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json(
      { error: 'درخواست غیرمجاز (عدم تطابق مبدا)' },
      { status: 403 }
    );
  }

  const rateKey = getClientRateLimitKey(req);
  const limit = checkLoginRateLimit(rateKey);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً ${limit.retryAfterSec} ثانیه دیگر تلاش کنید.`,
      },
      { status: 429 }
    );
  }

  const challengeToken = req.cookies.get(TOTP_CHALLENGE_COOKIE_NAME)?.value;
  const challenge = verifyTotpChallengeToken(challengeToken);
  if (!challenge) {
    const res = NextResponse.json(
      {
        error: 'مهلت تایید کد دوعاملی به پایان رسیده است. لطفاً دوباره نام کاربری و رمز عبور را وارد کنید.',
        challenge_expired: true,
      },
      {
        status: 401,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
    clearTotpChallengeCookie(res, req);
    return res;
  }

  try {
    const body = (await req.json()) as { code?: unknown };
    const normalizedCode = normalizeOtpCode(body.code);

    if (!/^\d{6}$/.test(normalizedCode)) {
      return NextResponse.json(
        { error: 'لطفاً کد ۶ رقمی برنامه Authenticator را به‌صورت کامل وارد کنید.' },
        { status: 400 }
      );
    }

    const db = getDb();
    const user = db
      .prepare(
        `SELECT id, must_change_credentials, credentials_version, totp_secret, totp_enabled, totp_last_used_step
         FROM auth_users
         WHERE id = ?`
      )
      .get(challenge.userId) as AuthUserRow | undefined;

    if (
      !user ||
      user.credentials_version !== challenge.credentialsVersion ||
      user.totp_enabled !== 1 ||
      !user.totp_secret
    ) {
      const res = NextResponse.json(
        {
          error: 'وضعیت تایید دوعاملی تغییر کرده است. لطفاً دوباره وارد شوید.',
          challenge_expired: true,
        },
        {
          status: 401,
          headers: { 'Cache-Control': 'no-store' },
        }
      );
      clearTotpChallengeCookie(res, req);
      return res;
    }

    const verification = verifyTotpCode(user.totp_secret, normalizedCode, {
      minValidStep: user.totp_last_used_step ?? -1,
    });

    if (!verification.valid || verification.matchedStep === null) {
      recordFailedLoginAttempt(rateKey);
      return NextResponse.json(
        {
          error: 'کد Authenticator نادرست یا تکراری است. لطفاً کد جدید ۶ رقمی را وارد کنید.',
        },
        {
          status: 401,
          headers: { 'Cache-Control': 'no-store' },
        }
      );
    }

    const updateResult = db
      .prepare(
        `UPDATE auth_users
         SET totp_last_used_step = ?,
             updated_at = datetime('now')
         WHERE id = ?
           AND (totp_last_used_step IS NULL OR totp_last_used_step < ?)`
      )
      .run(verification.matchedStep, user.id, verification.matchedStep);

    if (updateResult.changes !== 1) {
      recordFailedLoginAttempt(rateKey);
      return NextResponse.json(
        {
          error: 'این کد قبلاً استفاده شده است. لطفاً تا تولید کد بعدی صبر کنید.',
        },
        {
          status: 401,
          headers: { 'Cache-Control': 'no-store' },
        }
      );
    }

    resetLoginAttempts(rateKey);

    const sessionToken = createSessionToken(user.id, user.credentials_version);
    const res = NextResponse.json(
      {
        authenticated: true,
        must_change_credentials: user.must_change_credentials === 1,
        totp_enabled: true,
      },
      {
        headers: { 'Cache-Control': 'no-store' },
      }
    );
    clearTotpChallengeCookie(res, req);
    attachSessionCookie(res, req, sessionToken);
    return res;
  } catch (error) {
    console.error('POST /api/auth/login/totp failed:', error);
    return NextResponse.json(
      { error: 'خطا در بررسی کد تایید Authenticator' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json(
      { error: 'درخواست غیرمجاز (عدم تطابق مبدا)' },
      { status: 403 }
    );
  }

  const res = NextResponse.json(
    { success: true },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  clearTotpChallengeCookie(res, req);
  return res;
}
