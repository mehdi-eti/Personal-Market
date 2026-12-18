import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  deleteMonthlySalaryRecord,
  getMonthlySalaryOverview,
  parseJalaliMonthKey,
  saveMonthlySalaryRecord,
} from '@/server/salary-service';

export const dynamic = 'force-dynamic';

async function handleUpsert(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      month_key?: unknown;
      base_salary_irt?: unknown;
      overtime_bonus_irt?: unknown;
      deduction_irt?: unknown;
      notes?: unknown;
    };

    const monthKey =
      typeof body.month_key === 'string' ? body.month_key.trim() : '';
    if (!parseJalaliMonthKey(monthKey)) {
      return NextResponse.json(
        { error: 'ماه شمسی انتخاب‌شده معتبر نیست.' },
        { status: 400 }
      );
    }

    const baseSalary = Number(body.base_salary_irt);
    const overtimeBonus = Number(body.overtime_bonus_irt ?? 0);
    const deduction = Number(body.deduction_irt ?? 0);

    if (!Number.isFinite(baseSalary) || baseSalary < 0) {
      return NextResponse.json(
        { error: 'حقوق پایه باید عددی غیرمنفی و معتبر باشد.' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(overtimeBonus) || overtimeBonus < 0) {
      return NextResponse.json(
        { error: 'مبلغ اضافه‌کاری / پاداش باید عددی غیرمنفی باشد.' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(deduction) || deduction < 0) {
      return NextResponse.json(
        { error: 'مبلغ کسری باید عددی غیرمنفی باشد.' },
        { status: 400 }
      );
    }

    const notes =
      typeof body.notes === 'string' && body.notes.trim().length > 0
        ? body.notes.trim().slice(0, 400)
        : null;

    saveMonthlySalaryRecord({
      month_key: monthKey,
      base_salary_irt: Math.round(baseSalary),
      overtime_bonus_irt: Math.round(overtimeBonus),
      deduction_irt: Math.round(deduction),
      notes,
    });

    return NextResponse.json(getMonthlySalaryOverview());
  } catch (error) {
    console.error('Monthly salary upsert error:', error);
    return NextResponse.json(
      { error: 'خطا در ذخیره‌سازی اطلاعات حقوق این ماه' },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  return handleUpsert(req);
}

export async function POST(req: NextRequest) {
  return handleUpsert(req);
}

export async function DELETE(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const monthKey = req.nextUrl.searchParams.get('month_key')?.trim() ?? '';
    if (!parseJalaliMonthKey(monthKey)) {
      return NextResponse.json(
        { error: 'شناسه ماه شمسی نامعتبر است.' },
        { status: 400 }
      );
    }

    deleteMonthlySalaryRecord(monthKey);
    return NextResponse.json(getMonthlySalaryOverview());
  } catch (error) {
    console.error('Monthly salary DELETE error:', error);
    return NextResponse.json(
      { error: 'خطا در بازگردانی حقوق این ماه به مقدار پیش‌فرض' },
      { status: 500 }
    );
  }
}
