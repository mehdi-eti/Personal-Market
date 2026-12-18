import { NextRequest, NextResponse } from 'next/server';
import { requireVaultAccess } from '@/lib/auth';
import {
  createVaultEntry,
  listVaultEntries,
  validateVaultEntryInput,
  VaultValidationError,
} from '@/server/vault-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = requireVaultAccess(req);
  if ('errorResponse' in access) {
    return access.errorResponse;
  }

  try {
    const entries = listVaultEntries();
    return NextResponse.json(
      {
        entries,
        expires_at: access.expiresAt,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('GET /api/vault/entries failed:', error);
    return NextResponse.json(
      { error: 'خطا در دریافت فهرست رمزها' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function POST(req: NextRequest) {
  const access = requireVaultAccess(req);
  if ('errorResponse' in access) {
    return access.errorResponse;
  }

  try {
    const body = (await req.json()) as unknown;
    const input = validateVaultEntryInput(body);
    const entry = createVaultEntry(input);
    return NextResponse.json(
      {
        entry,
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
    console.error('POST /api/vault/entries failed:', error);
    return NextResponse.json(
      { error: 'خطا در ذخیره‌سازی رکورد جدید' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
