import { NextRequest, NextResponse } from 'next/server';
import { clearVaultUnlockCookie, requireAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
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
