import { NextRequest, NextResponse } from 'next/server';
import {
  hasConfiguredSessionSecret,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(token);

  return NextResponse.json(
    {
      authenticated: Boolean(session),
      must_change_credentials: Boolean(session?.mustChangeCredentials),
      totp_enabled: Boolean(session?.totpEnabled),
      ...(session
        ? { has_persistent_session_secret: hasConfiguredSessionSecret() }
        : {}),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
