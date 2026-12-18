# Personal Market | حساب‌یار شخصی

A personal finance dashboard for tracking assets, bank accounts, obligations, expenses and market prices, with a Persian right-to-left interface and local SQLite storage.

[English](#english) · [فارسی](#فارسی) · [Screenshots](#screenshots--تصاویر)

## Screenshots | تصاویر

### Dashboard | داشبورد
![Financial dashboard](docs/screenshots/dashboard.png)

### Bank accounts | حساب‌های بانکی
![Bank accounts and transactions](docs/screenshots/accounts.png)

### Price history | تاریخچه قیمت
![Market price history and charts](docs/screenshots/price-history.png)

## English

### Features

- Financial overview, net worth, monthly cash flow and a calendar of upcoming obligations.
- Asset portfolio, purchases and sales, market prices, historical charts and profit/loss reports.
- Bank accounts and cards, balances, income, transfers, transaction history and CSV export.
- Expenses, budgets, recurring transactions, salary, installments, checks and personal debts.
- Tasks, a credential vault, backups and account security with optional two-factor authentication.
- Persian interface, Jalali dates and installable progressive web app support.

### Requirements

- Node.js compatible with Next.js 15 and the installed `better-sqlite3` version; Node.js 22 is recommended.
- pnpm. Native build tools may be required if a prebuilt SQLite module is unavailable.
- Internet access for fetching market prices and historical data.

### Getting started

```bash
pnpm install
```

Copy `.env.example` to `.env.local` and adjust the values as needed. On PowerShell:

```powershell
Copy-Item .env.example .env.local
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). The application initializes its SQLite database and schema on first use.

### Configuration

| Variable | Purpose |
| --- | --- |
| `SQLITE_DB_PATH` | SQLite database path; defaults to `./data/hesabyar.db`. |
| `SESSION_SECRET` | Secret for signing session cookies. Set a stable, long random value; otherwise a new secret is generated for each server process and existing sessions are invalidated on restart. |
| `VAULT_ENCRYPTION_KEY` | Optional secret for encrypting vault credentials. When omitted, a persistent database-bound key is initialized automatically. Keep a configured key safe and stable. |

Use the application's backup screen to export and restore data. Keep backups, database files and configuration secrets private; they can contain sensitive personal information.

### Commands

```bash
pnpm dev          # development server
pnpm build        # production build
pnpm start        # run the production build
pnpm lint         # run ESLint
pnpm sync:tgju    # import market price history (default: 3 months)
```

The history script accepts a month count, for example `pnpm sync:tgju 6` (up to 24 months). Market data is fetched from TGJU and depends on availability of its services.

### Technology

Next.js, React, TypeScript, Tailwind CSS, SQLite via better-sqlite3, and Recharts. The `app/` directory contains pages and API routes, `features/` contains feature interfaces, `server/` contains server-side services, and `lib/` contains shared utilities and database code.

## فارسی

حساب‌یار شخصی برنامه‌ای برای مدیریت امور مالی شخصی با رابط فارسی، تقویم شمسی و ذخیره‌سازی محلی در SQLite است.

### امکانات

- نمای کلی وضعیت مالی، ارزش خالص دارایی، نقدینگی ماهانه و تقویم سررسیدها.
- مدیریت دارایی‌ها، خرید و فروش، قیمت بازار، نمودار تاریخچه و گزارش سود و زیان.
- مدیریت حساب‌ها و کارت‌های بانکی، موجودی، درآمد، انتقال، گردش حساب و خروجی CSV.
- ثبت هزینه‌ها، بودجه، تراکنش‌های تکرارشونده، حقوق، اقساط، چک و بدهی‌های شخصی.
- مدیریت کارها، گاوصندوق رمزها، پشتیبان‌گیری و امنیت حساب با امکان تأیید دومرحله‌ای.
- پشتیبانی از نصب به‌صورت وب‌اپلیکیشن پیش‌رونده (PWA).

### پیش‌نیازها و راه‌اندازی

Node.js سازگار با Next.js 15 و نسخه نصب‌شده `better-sqlite3` (پیشنهاد: Node.js 22) و pnpm را نصب کنید. اگر نسخه آماده ماژول SQLite برای سیستم شما موجود نباشد، ابزارهای ساخت بومی نیز لازم است. دریافت قیمت و تاریخچه بازار به اینترنت نیاز دارد.

```bash
pnpm install
```

فایل `.env.example` را با نام `.env.local` کپی کنید و در صورت نیاز تنظیمات را تغییر دهید. نمونه در PowerShell:

```powershell
Copy-Item .env.example .env.local
pnpm dev
```

سپس [http://localhost:3000](http://localhost:3000) را باز کنید. پایگاه داده و ساختار آن در نخستین استفاده ایجاد می‌شوند.

### تنظیمات

| متغیر | کاربرد |
| --- | --- |
| `SQLITE_DB_PATH` | مسیر پایگاه داده؛ پیش‌فرض `./data/hesabyar.db` است. |
| `SESSION_SECRET` | کلید امضای نشست‌ها. یک مقدار تصادفی بلند و ثابت تعیین کنید؛ در غیر این صورت با هر بار راه‌اندازی مجدد نشست‌های قبلی باطل می‌شوند. |
| `VAULT_ENCRYPTION_KEY` | کلید اختیاری رمزگذاری اطلاعات گاوصندوق. در صورت تنظیم‌نشدن، کلیدی پایدار مرتبط با پایگاه داده ساخته می‌شود. کلید تنظیم‌شده را ثابت و امن نگه دارید. |

برای تهیه یا بازیابی نسخه پشتیبان از بخش پشتیبان‌گیری برنامه استفاده کنید. فایل پایگاه داده، نسخه‌های پشتیبان و کلیدهای تنظیمات ممکن است حاوی اطلاعات حساس باشند و باید محرمانه نگهداری شوند.

### دستورهای کاربردی

```bash
pnpm dev          # اجرای محیط توسعه
pnpm build        # ساخت نسخه تولید
pnpm start        # اجرای نسخه تولید
pnpm lint         # بررسی ESLint
pnpm sync:tgju    # دریافت تاریخچه قیمت، پیش‌فرض ۳ ماه
```

برای تعیین تعداد ماه، برای مثال از `pnpm sync:tgju 6` استفاده کنید (حداکثر ۲۴ ماه). دریافت اطلاعات بازار به دسترس‌پذیری سرویس‌های TGJU وابسته است.

پروژه با Next.js، React، TypeScript، Tailwind CSS، SQLite و Recharts ساخته شده است. مسیر `app/` شامل صفحات و مسیرهای API، مسیر `features/` شامل رابط قابلیت‌ها، مسیر `server/` شامل سرویس‌های سمت سرور و مسیر `lib/` شامل ابزارهای مشترک و کد پایگاه داده است.
