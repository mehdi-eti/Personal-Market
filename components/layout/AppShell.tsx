'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  Banknote,
  BarChart3,
  ChevronLeft,
  Clock,
  Coins,
  CreditCard,
  Database,
  KeyRound,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Menu,
  PanelRightClose,
  PanelRightOpen,
  Receipt,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import AccountSecurityModal from '@/features/auth/AccountSecurityModal';
import DueNotificationBell from '@/features/notifications/DueNotificationBell';
import OfflineIndicator from '@/components/pwa/OfflineIndicator';
import PWAInstallButton from '@/components/pwa/PWAInstallButton';
import { redirectIfUnauthorized } from '@/lib/client-api';
import { formatJalaliDateTime } from '@/lib/jalali';
import type { PriceSyncMeta } from '@/types/finance';

export interface AppShellPageConfig {
  title?: string;
  subtitle?: string;
  syncMeta?: PriceSyncMeta | null;
  onRefreshComplete?: () => void;
}

interface RouteMeta {
  title: string;
  subtitle: string;
}

const ROUTE_META: Array<{ match: (path: string) => boolean; meta: RouteMeta }> = [
  {
    match: (p) => p === '/',
    meta: {
      title: 'نمای کلی مالی',
      subtitle: 'خلاصه دارایی‌ها، بدهی‌ها، سررسیدهای نزدیک و نرخ لحظه‌ای بازار',
    },
  },
  {
    match: (p) => p.startsWith('/assets'),
    meta: {
      title: 'مدیریت دارایی‌ها',
      subtitle: 'ثبت دارایی‌ها، موجودی حساب بانکی، فروش و دسته‌بندی‌ها',
    },
  },
  {
    match: (p) => p.startsWith('/accounts'),
    meta: {
      title: 'حساب‌های بانکی و کارت‌به‌کارت',
      subtitle: 'مدیریت حساب‌های بانکی، موجودی لحظه‌ای، انتقال بین‌حسابی و گردش تراکنش‌ها',
    },
  },
  {
    match: (p) => p.startsWith('/expenses'),
    meta: {
      title: 'هزینه‌های جاری و بودجه‌بندی ماهانه',
      subtitle: 'ثبت مخارج روزانه، کنترل سقف بودجه دسته‌بندی‌ها و محاسبه نقدینگی آزاد واقعی',
    },
  },
  {
    match: (p) => p.startsWith('/obligations'),
    meta: {
      title: 'اقساط و چک‌ها',
      subtitle: 'پیگیری اقساط ماهانه، چک‌های دریافتی و پرداختی و هشدار سررسیدها',
    },
  },
  {
    match: (p) => p.startsWith('/pnl'),
    meta: {
      title: 'گزارش سود و زیان',
      subtitle: 'ارزش فعلی دارایی‌ها در برابر قیمت خرید و مقایسه با هر روز دلخواه',
    },
  },
  {
    match: (p) => p.startsWith('/salary'),
    meta: {
      title: 'حقوق و درآمد ماهانه',
      subtitle: 'مدیریت حقوق ثابت، ثبت اضافه‌کاری و کسورات هر ماه و محاسبه مانده پس از اقساط',
    },
  },
  {
    match: (p) => p.startsWith('/prices'),
    meta: {
      title: 'تاریخچه قیمت و نمودار بازار',
      subtitle: 'نمودار روند هر دارایی با انتخاب بازه زمانی مستقل، فیلتر ساعت/روز و ثبت دستی قیمت',
    },
  },
  {
    match: (p) => p.startsWith('/backup'),
    meta: {
      title: 'پشتیبان‌گیری و بازیابی اطلاعات',
      subtitle: 'تهیه نسخه پشتیبان کامل از دیتابیس و بازگردانی اطلاعات از فایل بکاپ',
    },
  },
  {
    match: (p) => p.startsWith('/todos'),
    meta: {
      title: 'کارهای من (To-Do)',
      subtitle: 'مدیریت لیست کارها، زیرکارها، زمان‌بندی سررسید و اولویت‌بندی روزانه',
    },
  },
  {
    match: (p) => p.startsWith('/vault'),
    meta: {
      title: 'گاوصندوق رمزها و اطلاعات حساس',
      subtitle: 'ذخیره رمزهای بانکی، کارت‌ها و حساب‌های مهم با قفل امنیتی خودکار ۵ دقیقه‌ای',
    },
  },
];

function resolveDefaultRouteMeta(pathname: string): RouteMeta {
  const found = ROUTE_META.find((entry) => entry.match(pathname));
  return (
    found?.meta ?? {
      title: 'حساب‌یار شخصی',
      subtitle: 'مدیریت دارایی، اقساط، هزینه‌ها و گزارش سود و زیان',
    }
  );
}

const PRIMARY_NAV_ITEMS = [
  { href: '/', label: 'داشبورد', icon: LayoutDashboard },
  { href: '/assets', label: 'دارایی‌ها', icon: Coins },
  { href: '/accounts', label: 'حساب‌های بانکی', icon: CreditCard },
  { href: '/expenses', label: 'هزینه‌ها', icon: Receipt },
  { href: '/obligations', label: 'اقساط و چک', icon: ReceiptText },
  { href: '/pnl', label: 'سود و زیان', icon: BarChart3 },
  { href: '/todos', label: 'کارهای من', icon: ListTodo },
  { href: '/vault', label: 'گاوصندوق رمزها', icon: ShieldCheck },
] as const;

const SECONDARY_NAV_ITEMS = [
  { href: '/salary', label: 'حقوق ماهانه', icon: Banknote },
  { href: '/prices', label: 'تاریخچه قیمت', icon: Clock },
  { href: '/backup', label: 'پشتیبان‌گیری', icon: Database },
] as const;

// Module-level external store so individual pages can pass dynamic syncMeta /
// onRefreshComplete callbacks into the root layout shell without remounting it.
let currentPageConfig: AppShellPageConfig = {};
const SERVER_SNAPSHOT: AppShellPageConfig = {};
const pageListeners = new Set<() => void>();

function subscribePageConfig(listener: () => void): () => void {
  pageListeners.add(listener);
  return () => {
    pageListeners.delete(listener);
  };
}

function getPageConfigSnapshot(): AppShellPageConfig {
  return currentPageConfig;
}

function getServerPageConfigSnapshot(): AppShellPageConfig {
  return SERVER_SNAPSHOT;
}

function setPageStore(next: AppShellPageConfig): void {
  currentPageConfig = next;
  pageListeners.forEach((listener) => listener());
}

export function useAppShellPage(config: AppShellPageConfig): void {
  const refreshRef = useRef(config.onRefreshComplete);

  useEffect(() => {
    refreshRef.current = config.onRefreshComplete;
  });

  useEffect(() => {
    setPageStore({
      title: config.title,
      subtitle: config.subtitle,
      syncMeta: config.syncMeta,
      onRefreshComplete: () => {
        refreshRef.current?.();
      },
    });
    return () => {
      setPageStore({});
    };
  }, [config.title, config.subtitle, config.syncMeta]);
}

function isNavActive(href: string, pathname: string): boolean {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const pageConfig = useSyncExternalStore(
    subscribePageConfig,
    getPageConfigSnapshot,
    getServerPageConfigSnapshot
  );

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState<{
    type: 'info' | 'warning';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  // Public auth views render cleanly without the dashboard sidebar shell
  if (pathname === '/login' || pathname.startsWith('/login/')) {
    return <>{children}</>;
  }

  const routeDefaults = resolveDefaultRouteMeta(pathname);
  const resolvedTitle = pageConfig.title || routeDefaults.title;
  const resolvedSubtitle = pageConfig.subtitle ?? routeDefaults.subtitle;
  const syncMeta = pageConfig.syncMeta;

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setMobileMenuOpen(false);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Proceed to login page even if request fails
    } finally {
      router.replace('/login');
      router.refresh();
      setLoggingOut(false);
    }
  };

  const handleManualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshNotice(null);
    try {
      const res = await fetch('/api/prices/refresh', { method: 'POST' });
      if (redirectIfUnauthorized(res, router)) {
        return;
      }
      const data = (await res.json()) as {
        success?: boolean;
        updated_count?: number;
        warnings?: string[];
      };

      if (data.success) {
        const warnText =
          data.warnings && data.warnings.length > 0
            ? ` (${data.warnings[0]})`
            : '';
        setRefreshNotice({
          type: data.warnings && data.warnings.length > 0 ? 'warning' : 'info',
          text: `${data.updated_count ?? 0} قیمت بازار در دیتابیس ذخیره شد.${warnText}`,
        });
      } else {
        setRefreshNotice({
          type: 'warning',
          text:
            data.warnings?.[0] ||
            'دریافت قیمت ناموفق بود؛ آخرین قیمت‌های ذخیره شده نمایش داده می‌شوند.',
        });
      }
      pageConfig.onRefreshComplete?.();
    } catch {
      setRefreshNotice({
        type: 'warning',
        text: 'خطا در ارتباط با سرور برای دریافت قیمت‌ها.',
      });
    } finally {
      setRefreshing(false);
    }
  };

  const renderNavLink = (
    item: (typeof PRIMARY_NAV_ITEMS)[number] | (typeof SECONDARY_NAV_ITEMS)[number],
    collapsed: boolean,
    onNavigate?: () => void
  ) => {
    const Icon = item.icon;
    const active = isNavActive(item.href, pathname);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        title={collapsed ? item.label : undefined}
        aria-current={active ? 'page' : undefined}
        className={`group flex items-center ${
          collapsed ? 'justify-center px-2' : 'justify-between px-3'
        } gap-2.5 min-h-[42px] py-2.5 rounded-xl text-sm font-medium transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/60 ${
          active
            ? 'bg-teal-500/12 text-teal-200 ring-1 ring-inset ring-teal-500/25'
            : 'text-slate-300 hover:bg-slate-800/70 hover:text-slate-50'
        }`}
      >
        <span className="flex items-center gap-3 min-w-0">
          <Icon
            className={`w-4 h-4 shrink-0 transition-colors ${
              active
                ? 'text-teal-400'
                : 'text-slate-400 group-hover:text-slate-200'
            }`}
          />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </span>
        {!collapsed && active && (
          <ChevronLeft className="w-3.5 h-3.5 text-teal-400/80 shrink-0" />
        )}
      </Link>
    );
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-950 text-slate-100 print:block print:bg-white print:text-slate-900">
      {/* Desktop Persistent Sidebar (RTL right edge) */}
      <aside
        aria-label="منوی اصلی برنامه"
        className={`hidden lg:flex lg:flex-col lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-l border-slate-800/90 bg-slate-900/95 transition-[width] duration-200 print:hidden ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-64'
        }`}
      >
        <div
          className={`px-4 py-4 border-b border-slate-800/80 shrink-0 flex items-center ${
            sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          {!sidebarCollapsed && (
            <Link
              href="/"
              className="flex items-center gap-2.5 group min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/60 rounded-lg"
            >
              <div className="w-9 h-9 rounded-xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0 group-hover:bg-teal-500/15 transition-colors">
                <Wallet className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-base font-bold tracking-tight text-slate-50 whitespace-nowrap block truncate">
                  حساب‌یار شخصی
                </span>
                <span className="text-[11px] text-slate-400 whitespace-nowrap block truncate">
                  مدیریت دارایی و حسابداری
                </span>
              </div>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            title={sidebarCollapsed ? 'باز کردن منو' : 'جمع کردن منو'}
            aria-label={sidebarCollapsed ? 'باز کردن منو' : 'جمع کردن منو'}
            className="p-2 rounded-lg border border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
          >
            {sidebarCollapsed ? (
              <PanelRightOpen className="w-4 h-4" />
            ) : (
              <PanelRightClose className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-4 overflow-y-auto">
          <div className="space-y-1">
            {!sidebarCollapsed && (
              <div className="px-3 pb-1 text-[11px] font-medium text-slate-500">
                بخش‌های اصلی
              </div>
            )}
            {PRIMARY_NAV_ITEMS.map((item) =>
              renderNavLink(item, sidebarCollapsed)
            )}
          </div>

          <div className="border-t border-slate-800/80 pt-3 space-y-1">
            {!sidebarCollapsed && (
              <div className="px-3 pb-1 text-[11px] font-medium text-slate-500">
                ابزارها و مدیریت
              </div>
            )}
            {SECONDARY_NAV_ITEMS.map((item) =>
              renderNavLink(item, sidebarCollapsed)
            )}
          </div>
        </nav>

        <div className="px-3 py-3.5 border-t border-slate-800/80 bg-slate-950/40 shrink-0 space-y-2">
          <PWAInstallButton variant="sidebar" collapsed={sidebarCollapsed} />
          <button
            type="button"
            onClick={() => setSecurityModalOpen(true)}
            title={sidebarCollapsed ? 'امنیت و تغییر رمز عبور' : undefined}
            aria-label="امنیت و تغییر رمز عبور"
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 hover:bg-slate-800 hover:border-teal-500/40 hover:text-teal-200 px-3 py-2 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 shrink-0 text-teal-400" />
            {!sidebarCollapsed && <span>امنیت و تغییر رمز عبور</span>}
          </button>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            title={sidebarCollapsed ? 'خروج از حساب' : undefined}
            aria-label="خروج از حساب"
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 hover:bg-rose-950/40 hover:border-rose-800/60 hover:text-rose-200 px-3 py-2 text-xs font-medium text-slate-300 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!sidebarCollapsed && (
              <span>{loggingOut ? 'در حال خروج...' : 'خروج از حساب'}</span>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Slide-Over Responsive Sidebar Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex print:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              aria-label="منوی ناوبری موبایل"
              className="relative z-10 w-72 max-w-[84vw] h-full bg-slate-900 border-l border-slate-800 flex flex-col shadow-2xl"
            >
              <div className="px-4 py-4 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <Link
                  href="/"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2.5 min-w-0"
                >
                  <div className="w-9 h-9 rounded-xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
                    <Wallet className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-sm font-bold text-slate-50 block truncate">
                      حساب‌یار شخصی
                    </span>
                    <span className="text-[11px] text-slate-400 block truncate">
                      مدیریت دارایی و حسابداری
                    </span>
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="بستن منو"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="flex-1 px-3 py-4 space-y-4 overflow-y-auto">
                <div className="space-y-1">
                  <div className="px-3 pb-1 text-[11px] font-medium text-slate-500">
                    بخش‌های اصلی
                  </div>
                  {PRIMARY_NAV_ITEMS.map((item) =>
                    renderNavLink(item, false, () => setMobileMenuOpen(false))
                  )}
                </div>

                <div className="border-t border-slate-800/80 pt-3 space-y-1">
                  <div className="px-3 pb-1 text-[11px] font-medium text-slate-500">
                    ابزارها و مدیریت
                  </div>
                  {SECONDARY_NAV_ITEMS.map((item) =>
                    renderNavLink(item, false, () => setMobileMenuOpen(false))
                  )}
                </div>
              </nav>

              <div className="px-4 py-4 border-t border-slate-800 bg-slate-950/50 space-y-2.5 shrink-0">
                <PWAInstallButton variant="sidebar" />
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setSecurityModalOpen(true);
                  }}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 cursor-pointer"
                >
                  <KeyRound className="w-4 h-4 text-teal-400" />
                  <span>امنیت و تغییر رمز عبور</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900 hover:bg-rose-950/40 hover:text-rose-200 px-3 py-2 text-xs font-medium text-slate-300 disabled:opacity-60 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{loggingOut ? 'در حال خروج...' : 'خروج از حساب'}</span>
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-8 print:pb-0">
        <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur border-b border-slate-800/90 px-3.5 sm:px-6 py-3 print:hidden">
          <div className="w-full flex flex-wrap sm:flex-nowrap items-start sm:items-center justify-between gap-x-3 gap-y-2.5 sm:gap-3">
            <div className="order-1 lg:hidden flex items-center shrink-0 pt-0.5 sm:pt-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="باز کردن منوی ناوبری"
                aria-expanded={mobileMenuOpen}
                className="min-h-[42px] min-w-[42px] sm:min-h-[44px] sm:min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-700/90 sm:border-slate-800 bg-slate-950/85 sm:bg-slate-950/70 text-slate-100 sm:text-slate-200 hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
            </div>

            <div className="order-2 flex-1 min-w-0">
              <Link
                href="/"
                className="sm:hidden inline-flex items-center gap-1.5 mb-1 rounded-md text-[11px] font-semibold text-teal-400 hover:text-teal-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/60"
              >
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                <span>حساب‌یار شخصی</span>
              </Link>
              <h1 className="text-base sm:text-lg font-bold text-slate-50 leading-snug sm:leading-normal break-words sm:truncate">
                {resolvedTitle}
              </h1>
              {resolvedSubtitle && (
                <p className="text-xs text-slate-300 sm:text-slate-400 leading-relaxed sm:leading-normal mt-1 sm:mt-0 break-words sm:truncate">
                  {resolvedSubtitle}
                </p>
              )}
            </div>

            <div className="order-3 w-full basis-full sm:w-auto sm:basis-auto flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-end gap-2 sm:gap-2.5 pt-2.5 sm:pt-0 border-t border-slate-800/80 sm:border-t-0 shrink-0">
              {syncMeta?.last_fetch_at && (
                <span className="hidden xl:inline text-xs text-slate-400 tabular-nums whitespace-nowrap">
                  بروزرسانی: {formatJalaliDateTime(syncMeta.last_fetch_at)}
                </span>
              )}
              <div className="order-3 sm:order-none shrink-0">
                <PWAInstallButton variant="header" />
              </div>
              <div className="order-2 sm:order-none shrink-0">
                <DueNotificationBell />
              </div>
              <button
                type="button"
                onClick={handleManualRefresh}
                disabled={refreshing}
                className="order-1 sm:order-none flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl sm:rounded-lg bg-teal-600 px-2.5 sm:px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold sm:font-medium text-white hover:bg-teal-500 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${refreshing ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">
                  {refreshing ? 'در حال دریافت...' : 'به‌روزرسانی قیمت‌ها'}
                </span>
                <span className="sm:hidden">
                  {refreshing ? 'در حال دریافت...' : 'بروزرسانی قیمت‌ها'}
                </span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 py-5 w-full space-y-5 print:p-0 print:space-y-4">
          <OfflineIndicator />
          {refreshNotice && (
            <div
              className={`print:hidden rounded-lg border px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-3 ${
                refreshNotice.type === 'warning'
                  ? 'border-amber-800/70 bg-amber-950/60 text-amber-200'
                  : 'border-teal-800/70 bg-teal-950/60 text-teal-200'
              }`}
            >
              <span>{refreshNotice.text}</span>
              <button
                type="button"
                onClick={() => setRefreshNotice(null)}
                className="text-xs font-medium underline shrink-0 cursor-pointer"
              >
                بستن
              </button>
            </div>
          )}

          {children}
        </main>
      </div>

      <AccountSecurityModal
        open={securityModalOpen}
        onClose={() => setSecurityModalOpen(false)}
      />
    </div>
  );
}
