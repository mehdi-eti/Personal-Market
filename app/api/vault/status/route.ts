import { NextRequest, NextResponse } from 'next/server';
import {
  clearVaultUnlockCookie,
  requireAuth,
  VAULT_UNLOCK_COOKIE_NAME,
  verifyVaultUnlockToken,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) {
    return auth.errorResponse;
  }

  const token = req.cookies.get(VAULT_UNLOCK_COOKIE_NAME)?.value;
  const unlock = verifyVaultUnlockToken(token, auth.session.userId);

  if (!unlock) {
    const res = NextResponse.json(
      {
        unlocked: false,
        expires_at: null,
        remaining_seconds: 0,
        totp_enabled: auth.session.totpEnabled,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
    if (token) {
      clearVaultUnlockCookie(res, req);
    }
    return res;
  }

  const remainingSeconds = Math.max(
    0,
    Math.ceil((unlock.expiresAt - Date.now()) / 1000)
  );

  return NextResponse.json(
    {
      unlocked: remainingSeconds > 0,
      expires_at: unlock.expiresAt,
      remaining_seconds: remainingSeconds,
      totp_enabled: auth.session.totpEnabled,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
