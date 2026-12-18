import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  attachTotpChallengeCookie,
  AuthUserRow,
  checkLoginRateLimit,
  clearSessionCookie,
  clearTotpChallengeCookie,
  createSessionToken,
  createTotpChallengeToken,
  getClientRateLimitKey,
  isSameOriginMutation,
  recordFailedLoginAttempt,
  resetLoginAttempts,
} from '@/lib/auth';
import { verifySecret } from '@/lib/crypto-hash';
import { getDb } from '@/lib/db';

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

  try {
    const body = (await req.json()) as {
      username?: unknown;
      password?: unknown;
    };

    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!username || !password) {
      return NextResponse.json(
        { error: 'نام کاربری و رمز عبور را وارد کنید.' },
        { status: 400 }
      );
    }

    const db = getDb();
    const users = db
      .prepare(
        `SELECT id, username_hash, password_hash, must_change_credentials, credentials_version, totp_enabled
         FROM auth_users`
      )
      .all() as AuthUserRow[];

    let matchedUser: AuthUserRow | null = null;
    for (const row of users) {
      const userOk = verifySecret(username, row.username_hash);
      const passOk = verifySecret(password, row.password_hash);
      if (userOk && passOk) {
        matchedUser = row;
      }
    }

    if (!matchedUser) {
      recordFailedLoginAttempt(rateKey);
      return NextResponse.json(
        { error: 'نام کاربری یا رمز عبور اشتباه است.' },
        { status: 401 }
      );
    }

    resetLoginAttempts(rateKey);

    if (matchedUser.totp_enabled === 1) {
      const challengeToken = createTotpChallengeToken(
        matchedUser.id,
        matchedUser.credentials_version
      );
      const res = NextResponse.json(
        {
          authenticated: false,
          requires_totp: true,
        },
        {
          headers: {
            'Cache-Control': 'no-store',
          },
        }
      );
      clearSessionCookie(res, req);
      attachTotpChallengeCookie(res, req, challengeToken);
      return res;
    }

    const token = createSessionToken(
      matchedUser.id,
      matchedUser.credentials_version
    );
    const res = NextResponse.json(
      {
        authenticated: true,
        must_change_credentials: matchedUser.must_change_credentials === 1,
        totp_enabled: false,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
    clearTotpChallengeCookie(res, req);
    attachSessionCookie(res, req, token);
    return res;
  } catch (error) {
    console.error('POST /api/auth/login failed:', error);
    return NextResponse.json(
      { error: 'خطا در بررسی اطلاعات ورود' },
      { status: 500 }
    );
  }
}
