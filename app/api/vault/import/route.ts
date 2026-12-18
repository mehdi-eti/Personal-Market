import { NextRequest, NextResponse } from 'next/server';
import { requireVaultAccess } from '@/lib/auth';
import { importVaultEntries, VaultValidationError } from '@/server/vault-service';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const access = requireVaultAccess(req);
  if ('errorResponse' in access) {
    return access.errorResponse;
  }

  try {
    const body = (await req.json()) as {
      entries?: unknown;
      skip_duplicates?: unknown;
    };

    if (!body || !Array.isArray(body.entries)) {
      return NextResponse.json(
        { error: 'ساختار لیست رمزهای ارسالی نامعتبر است.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const skipDuplicates =
      typeof body.skip_duplicates === 'boolean' ? body.skip_duplicates : true;

    const result = importVaultEntries(body.entries, { skipDuplicates });

    return NextResponse.json(
      {
        ...result,
        expires_at: access.expiresAt,
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof VaultValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('POST /api/vault/import failed:', error);
    return NextResponse.json(
      { error: 'خطا در ورود گروهی اطلاعات از فایل اکسل' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
