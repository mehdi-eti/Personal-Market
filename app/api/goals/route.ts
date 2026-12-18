import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  createFinancialGoal,
  getFinancialGoalsOverview,
  GoalValidationError,
} from '@/server/goals-service';
import type { GoalScope } from '@/types/finance';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    return NextResponse.json(getFinancialGoalsOverview());
  } catch (error) {
    console.error('Goals GET error:', error);
    return NextResponse.json(
      { error: 'خطا در دریافت لیست اهداف مالی' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      title?: unknown;
      category_label?: unknown;
      scope?: unknown;
      asset_id?: unknown;
      allocation_percent?: unknown;
      target_amount_irt?: unknown;
      color?: unknown;
      notes?: unknown;
    };

    const scope: GoalScope = body.scope === 'asset' ? 'asset' : 'portfolio';
    const assetId =
      scope === 'asset' && body.asset_id !== null && body.asset_id !== undefined
        ? Number(body.asset_id)
        : null;

    const overview = createFinancialGoal({
      title: typeof body.title === 'string' ? body.title : '',
      category_label:
        typeof body.category_label === 'string' ? body.category_label : null,
      scope,
      asset_id: assetId,
      allocation_percent: Number(body.allocation_percent),
      target_amount_irt:
        body.target_amount_irt === '' ||
        body.target_amount_irt === null ||
        body.target_amount_irt === undefined
          ? 0
          : Number(body.target_amount_irt),
      color: typeof body.color === 'string' ? body.color : undefined,
      notes: typeof body.notes === 'string' ? body.notes : null,
    });

    return NextResponse.json(overview, { status: 201 });
  } catch (error) {
    if (error instanceof GoalValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error('Goals POST error:', error);
    return NextResponse.json(
      { error: 'خطا در ثبت هدف مالی' },
      { status: 500 }
    );
  }
}
