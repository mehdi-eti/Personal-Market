import { NextRequest, NextResponse } from 'next/server';
import {
  clearSessionCookie,
  clearTotpChallengeCookie,
  clearVaultUnlockCookie,
  isSameOriginMutation,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json(
      { error: 'درخواست غیرمجاز (عدم تطابق مبدا)' },
      { status: 403 }
    );
  }

  const res = NextResponse.json({ success: true });
  clearSessionCookie(res, req);
  clearTotpChallengeCookie(res, req);
  clearVaultUnlockCookie(res, req);
  return res;
}
