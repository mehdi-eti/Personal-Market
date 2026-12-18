import { NextRequest, NextResponse } from 'next/server';
import { requireVaultAccess } from '@/lib/auth';
import {
  deleteVaultEntry,
  toggleVaultEntryFavorite,
  updateVaultEntry,
  validateVaultEntryInput,
  VaultValidationError,
} from '@/server/vault-service';

export const dynamic = 'force-dynamic';

function parseEntryId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const access = requireVaultAccess(req);
  if ('errorResponse' in access) {
    return access.errorResponse;
  }

  const { id: rawId } = await context.params;
  const id = parseEntryId(rawId);
  if (!id) {
    return NextResponse.json(
      { error: 'شناسه رکورد نامعتبر است.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;

    if (
      body &&
      typeof body === 'object' &&
      Object.keys(body).length === 1 &&
      typeof body.is_favorite === 'boolean'
    ) {
      const updated = toggleVaultEntryFavorite(id, body.is_favorite);
      if (!updated) {
        return NextResponse.json(
          { error: 'رکورد مورد نظر یافت نشد.' },
          { status: 404, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      return NextResponse.json(
        { entry: updated, expires_at: access.expiresAt },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const input = validateVaultEntryInput(body);
    const updated = updateVaultEntry(id, input);
    if (!updated) {
      return NextResponse.json(
        { error: 'رکورد مورد نظر یافت نشد.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      { entry: updated, expires_at: access.expiresAt },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof VaultValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('PATCH /api/vault/entries/[id] failed:', error);
    return NextResponse.json(
      { error: 'خطا در ویرایش اطلاعات رکورد' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const access = requireVaultAccess(req);
  if ('errorResponse' in access) {
    return access.errorResponse;
  }

  const { id: rawId } = await context.params;
  const id = parseEntryId(rawId);
  if (!id) {
    return NextResponse.json(
      { error: 'شناسه رکورد نامعتبر است.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const deleted = deleteVaultEntry(id);
    if (!deleted) {
      return NextResponse.json(
        { error: 'رکورد مورد نظر یافت نشد.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { success: true, expires_at: access.expiresAt },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('DELETE /api/vault/entries/[id] failed:', error);
    return NextResponse.json(
      { error: 'خطا در حذف رکورد' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
