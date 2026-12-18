import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const SESSION_COOKIE_NAME = 'hesabyar_session';
export const TOTP_CHALLENGE_COOKIE_NAME = 'hesabyar_2fa_challenge';
export const VAULT_UNLOCK_COOKIE_NAME = 'hesabyar_vault_unlock';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const TOTP_CHALLENGE_TTL_SECONDS = 60 * 5; // 5 minutes
export const VAULT_UNLOCK_TTL_SECONDS = 60 * 5; // 5 minutes

const globalForAuth = globalThis as unknown as {
  __hesabyarSessionSecret?: string;
  __hesabyarLoginAttempts?: Map<string, { count: number; resetAt: number }>;
};

export function hasConfiguredSessionSecret(): boolean {
  const envSecret = process.env.SESSION_SECRET?.trim();
  return Boolean(envSecret && envSecret.length >= 16);
}

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (!globalForAuth.__hesabyarSessionSecret) {
    globalForAuth.__hesabyarSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForAuth.__hesabyarSessionSecret;
}

interface SessionTokenPayload {
  uid: number;
  cv: number;
  exp: number;
  purpose?: string;
}

interface TotpChallengePayload {
  uid: number;
  cv: number;
  exp: number;
  purpose: 'totp_login';
}

interface VaultUnlockPayload {
  uid: number;
  cv: number;
  exp: number;
  purpose: 'vault_unlock';
}

export interface AuthSession {
  userId: number;
  mustChangeCredentials: boolean;
  totpEnabled: boolean;
}

export interface AuthUserRow {
  id: number;
  username_hash: string;
  password_hash: string;
  must_change_credentials: number;
  credentials_version: number;
  totp_secret?: string | null;
  totp_pending_secret?: string | null;
  totp_enabled?: number;
  totp_last_used_step?: number | null;
}

export function createSessionToken(userId: number, credentialsVersion: number): string {
  const payload: SessionTokenPayload = {
    uid: userId,
    cv: credentialsVersion,
    exp: Date.now() + SESSION_TTL_SECONDS * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('hex');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): AuthSession | null {
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const encoded = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  if (!encoded || !sigHex) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encoded)
      .digest('hex');

    const sigBuf = Buffer.from(sigHex, 'hex');
    const expectedBuf = Buffer.from(expectedSig, 'hex');
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<SessionTokenPayload>;

    if (
      payload.purpose !== undefined ||
      typeof payload.uid !== 'number' ||
      typeof payload.cv !== 'number' ||
      typeof payload.exp !== 'number' ||
      payload.exp <= Date.now()
    ) {
      return null;
    }

    const db = getDb();
    const user = db
      .prepare(
        `SELECT id, must_change_credentials, credentials_version, totp_enabled
         FROM auth_users
         WHERE id = ?`
      )
      .get(payload.uid) as
      | {
          id: number;
          must_change_credentials: number;
          credentials_version: number;
          totp_enabled: number;
        }
      | undefined;

    if (!user || user.credentials_version !== payload.cv) {
      return null;
    }

    return {
      userId: user.id,
      mustChangeCredentials: user.must_change_credentials === 1,
      totpEnabled: user.totp_enabled === 1,
    };
  } catch {
    return null;
  }
}

export function createTotpChallengeToken(
  userId: number,
  credentialsVersion: number
): string {
  const payload: TotpChallengePayload = {
    uid: userId,
    cv: credentialsVersion,
    exp: Date.now() + TOTP_CHALLENGE_TTL_SECONDS * 1000,
    purpose: 'totp_login',
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('hex');
  return `${encoded}.${sig}`;
}

export function verifyTotpChallengeToken(
  token: string | undefined
): { userId: number; credentialsVersion: number } | null {
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const encoded = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  if (!encoded || !sigHex) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encoded)
      .digest('hex');

    const sigBuf = Buffer.from(sigHex, 'hex');
    const expectedBuf = Buffer.from(expectedSig, 'hex');
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<TotpChallengePayload>;

    if (
      payload.purpose !== 'totp_login' ||
      typeof payload.uid !== 'number' ||
      typeof payload.cv !== 'number' ||
      typeof payload.exp !== 'number' ||
      payload.exp <= Date.now()
    ) {
      return null;
    }

    const db = getDb();
    const user = db
      .prepare(
        `SELECT id, credentials_version, totp_enabled, totp_secret
         FROM auth_users
         WHERE id = ?`
      )
      .get(payload.uid) as
      | {
          id: number;
          credentials_version: number;
          totp_enabled: number;
          totp_secret: string | null;
        }
      | undefined;

    if (
      !user ||
      user.credentials_version !== payload.cv ||
      user.totp_enabled !== 1 ||
      !user.totp_secret
    ) {
      return null;
    }

    return {
      userId: user.id,
      credentialsVersion: user.credentials_version,
    };
  } catch {
    return null;
  }
}

export function createVaultUnlockToken(
  userId: number,
  credentialsVersion: number
): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + VAULT_UNLOCK_TTL_SECONDS * 1000;
  const payload: VaultUnlockPayload = {
    uid: userId,
    cv: credentialsVersion,
    exp: expiresAt,
    purpose: 'vault_unlock',
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('hex');
  return { token: `${encoded}.${sig}`, expiresAt };
}

export function verifyVaultUnlockToken(
  token: string | undefined,
  expectedUserId?: number
): { userId: number; credentialsVersion: number; expiresAt: number } | null {
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const encoded = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  if (!encoded || !sigHex) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encoded)
      .digest('hex');

    const sigBuf = Buffer.from(sigHex, 'hex');
    const expectedBuf = Buffer.from(expectedSig, 'hex');
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<VaultUnlockPayload>;

    if (
      payload.purpose !== 'vault_unlock' ||
      typeof payload.uid !== 'number' ||
      typeof payload.cv !== 'number' ||
      typeof payload.exp !== 'number' ||
      payload.exp <= Date.now()
    ) {
      return null;
    }

    if (expectedUserId !== undefined && payload.uid !== expectedUserId) {
      return null;
    }

    const db = getDb();
    const user = db
      .prepare(
        `SELECT id, credentials_version
         FROM auth_users
         WHERE id = ?`
      )
      .get(payload.uid) as
      | {
          id: number;
          credentials_version: number;
        }
      | undefined;

    if (!user || user.credentials_version !== payload.cv) {
      return null;
    }

    return {
      userId: user.id,
      credentialsVersion: user.credentials_version,
      expiresAt: payload.exp,
    };
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<AuthSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function hasPendingTotpChallenge(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(TOTP_CHALLENGE_COOKIE_NAME)?.value;
  return Boolean(verifyTotpChallengeToken(token));
}

export async function requirePageSession(): Promise<AuthSession> {
  const session = await getServerSession();
  if (!session || session.mustChangeCredentials) {
    redirect('/login');
  }
  return session;
}

export function isSameOriginMutation(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const originHeader = req.headers.get('origin');
  if (!originHeader) {
    // Allow non-browser / direct curl tools without Origin, or check X-Requested-With
    return true;
  }
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase();
    const host = req.headers.get('host')?.split(',')[0]?.trim().toLowerCase();
    return originHost === forwardedHost || originHost === host;
  } catch {
    return false;
  }
}

export function requireAuth(
  req: NextRequest,
  options?: { allowPendingSetup?: boolean }
): { session: AuthSession } | { errorResponse: NextResponse } {
  if (!isSameOriginMutation(req)) {
    return {
      errorResponse: NextResponse.json(
        { error: 'درخواست غیرمجاز (عدم تطابق مبدا)' },
        { status: 403 }
      ),
    };
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(token);

  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { error: 'لطفاً ابتدا وارد حساب کاربری شوید' },
        { status: 401 }
      ),
    };
  }

  if (!options?.allowPendingSetup && session.mustChangeCredentials) {
    return {
      errorResponse: NextResponse.json(
        {
          error: 'ابتدا باید نام کاربری و رمز عبور اولیه را تغییر دهید',
          must_change_credentials: true,
        },
        { status: 403 }
      ),
    };
  }

  return { session };
}

export function requireVaultAccess(
  req: NextRequest
):
  | { session: AuthSession; expiresAt: number }
  | { errorResponse: NextResponse } {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) {
    return auth;
  }

  const unlockToken = req.cookies.get(VAULT_UNLOCK_COOKIE_NAME)?.value;
  const unlock = verifyVaultUnlockToken(unlockToken, auth.session.userId);

  if (!unlock) {
    const res = NextResponse.json(
      {
        error: 'قفل ۵ دقیقه‌ای گاوصندوق رمزها منقضی شده یا باز نشده است. لطفاً دوباره احراز هویت کنید.',
        vault_locked: true,
      },
      {
        status: 423,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
    clearVaultUnlockCookie(res, req);
    return { errorResponse: res };
  }

  return {
    session: auth.session,
    expiresAt: unlock.expiresAt,
  };
}

function isHttpsRequest(req: NextRequest): boolean {
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  const origin = req.headers.get('origin')?.toLowerCase() ?? '';
  return proto === 'https' || req.nextUrl.protocol === 'https:' || origin.startsWith('https://');
}

export function attachSessionCookie(
  res: NextResponse,
  req: NextRequest,
  token: string
): void {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${SESSION_TTL_SECONDS}`,
    'HttpOnly',
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.headers.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: NextResponse, req: NextRequest): void {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.headers.append('Set-Cookie', parts.join('; '));
}

export function attachTotpChallengeCookie(
  res: NextResponse,
  req: NextRequest,
  token: string
): void {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${TOTP_CHALLENGE_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${TOTP_CHALLENGE_TTL_SECONDS}`,
    'HttpOnly',
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.headers.append('Set-Cookie', parts.join('; '));
}

export function clearTotpChallengeCookie(res: NextResponse, req: NextRequest): void {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${TOTP_CHALLENGE_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.headers.append('Set-Cookie', parts.join('; '));
}

export function attachVaultUnlockCookie(
  res: NextResponse,
  req: NextRequest,
  token: string
): void {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${VAULT_UNLOCK_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${VAULT_UNLOCK_TTL_SECONDS}`,
    'HttpOnly',
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.headers.append('Set-Cookie', parts.join('; '));
}

export function clearVaultUnlockCookie(res: NextResponse, req: NextRequest): void {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${VAULT_UNLOCK_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.headers.append('Set-Cookie', parts.join('; '));
}

export function getClientRateLimitKey(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const realIp = req.headers.get('x-real-ip')?.trim();
  return forwarded || realIp || 'local';
}

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  if (!globalForAuth.__hesabyarLoginAttempts) {
    globalForAuth.__hesabyarLoginAttempts = new Map();
  }
  const store = globalForAuth.__hesabyarLoginAttempts;
  const now = Date.now();
  const existing = store.get(key);

  if (!existing || existing.resetAt <= now) {
    return { allowed: true, retryAfterSec: 0 };
  }
  if (existing.count >= 15) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedLoginAttempt(key: string): void {
  if (!globalForAuth.__hesabyarLoginAttempts) {
    globalForAuth.__hesabyarLoginAttempts = new Map();
  }
  const store = globalForAuth.__hesabyarLoginAttempts;
  const now = Date.now();
  const existing = store.get(key);
  if (!existing || existing.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    existing.count += 1;
  }
}

export function resetLoginAttempts(key: string): void {
  globalForAuth.__hesabyarLoginAttempts?.delete(key);
}
