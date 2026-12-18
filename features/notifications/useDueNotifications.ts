'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useRouter } from 'next/navigation';
import { redirectIfUnauthorized } from '@/lib/client-api';
import {
  formatJalaliDate,
  formatToman,
  getTehranIsoDate,
  toPersianDigits,
} from '@/lib/jalali';
import type { DueAlertItem } from '@/types/finance';

const ENABLED_STORAGE_KEY = 'hesabyar_browser_notif_72h_enabled';
const SENT_LOG_STORAGE_KEY = 'hesabyar_browser_notif_72h_sent';
const WINDOW_HOURS_STORAGE_KEY = 'hesabyar_due_alert_window_hours';
const SYNC_EVENT_NAME = 'hesabyar-notif-sync';

export type DueAlertWindowHours = 24 | 48 | 72;

export type BrowserNotifPermission =
  | NotificationPermission
  | 'unsupported';

interface DueNotificationsApiResponse {
  window_days: number;
  window_hours: number;
  total_count: number;
  items: DueAlertItem[];
}

function emptySubscribe() {
  return () => {};
}

function normalizeWindowHours(raw: string | number | null | undefined): DueAlertWindowHours {
  const num = Number(raw);
  if (num === 24 || num === 48 || num === 72) return num;
  return 72;
}

function readLocalEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(ENABLED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeLocalEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent(SYNC_EVENT_NAME));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function readWindowHours(): DueAlertWindowHours {
  if (typeof window === 'undefined') return 72;
  try {
    return normalizeWindowHours(window.localStorage.getItem(WINDOW_HOURS_STORAGE_KEY));
  } catch {
    return 72;
  }
}

function writeWindowHours(hours: DueAlertWindowHours): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WINDOW_HOURS_STORAGE_KEY, String(hours));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT_NAME));
  } catch {
    // Ignore storage errors
  }
}

function readSentLog(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SENT_LOG_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

function writeSentLog(log: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SENT_LOG_STORAGE_KEY, JSON.stringify(log));
  } catch {
    // Ignore storage errors
  }
}

function getPermissionState(): BrowserNotifPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

function buildDueTimingText(daysUntilDue: number): string {
  if (daysUntilDue < 0) {
    return `${toPersianDigits(Math.abs(daysUntilDue))} روز تاخیر`;
  }
  if (daysUntilDue === 0) {
    return 'سررسید امروز';
  }
  if (daysUntilDue === 1) {
    return 'سررسید فردا (۲۴ ساعت آینده)';
  }
  return `${toPersianDigits(daysUntilDue)} روز مانده (${toPersianDigits(daysUntilDue * 24)} ساعت)`;
}

function getAlertItemKey(item: DueAlertItem): string {
  return `${item.kind}:${item.id}:${item.due_date}`;
}

function subscribeClientState(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback();
  window.addEventListener(SYNC_EVENT_NAME, handler);
  window.addEventListener('storage', handler);
  window.addEventListener('focus', handler);
  return () => {
    window.removeEventListener(SYNC_EVENT_NAME, handler);
    window.removeEventListener('storage', handler);
    window.removeEventListener('focus', handler);
  };
}

function getSnapshotString(): string {
  if (typeof window === 'undefined') return 'false|unsupported|72';
  return `${readLocalEnabled()}|${getPermissionState()}|${readWindowHours()}`;
}

function getServerSnapshotString(): string {
  return 'false|unsupported|72';
}

export function useDueNotifications() {
  const router = useRouter();
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const clientSnapshot = useSyncExternalStore(
    subscribeClientState,
    getSnapshotString,
    getServerSnapshotString
  );

  const [enabledStr, permissionStr, windowHoursStr] = clientSnapshot.split('|');
  const enabled = enabledStr === 'true';
  const permission = (permissionStr || 'unsupported') as BrowserNotifPermission;
  const alertWindowHours = normalizeWindowHours(windowHoursStr);
  const windowDays = Math.max(1, Math.round(alertWindowHours / 24));
  const supported = permission !== 'unsupported';

  const [items, setItems] = useState<DueAlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'info' | 'warning';
    text: string;
  } | null>(null);

  const inFlightRef = useRef(false);

  const showSingleNotification = useCallback(
    (title: string, body: string, tag: string, targetHref = '/obligations') => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (window.Notification.permission !== 'granted') return;

      try {
        const notification = new window.Notification(title, {
          body,
          tag,
          dir: 'rtl',
          lang: 'fa',
        });
        notification.onclick = () => {
          window.focus();
          router.push(targetHref);
          notification.close();
        };
      } catch {
        // Fallback silently if environment blocks direct Notification construction
      }
    },
    [router]
  );

  const dispatchDueAlerts = useCallback(
    (
      dueItems: DueAlertItem[],
      options?: { force?: boolean; hours?: DueAlertWindowHours }
    ): number => {
      if (typeof window === 'undefined' || !('Notification' in window)) return 0;
      if (window.Notification.permission !== 'granted') return 0;

      const force = options?.force ?? false;
      const hoursLabel = toPersianDigits(options?.hours ?? readWindowHours());
      const todayIso = getTehranIsoDate();
      const sentLog = readSentLog();

      // Prune stale sent entries from previous days
      const cleanedLog: Record<string, string> = {};
      for (const [k, day] of Object.entries(sentLog)) {
        if (day === todayIso) {
          cleanedLog[k] = day;
        }
      }

      const pendingItems = force
        ? dueItems
        : dueItems.filter((item) => cleanedLog[getAlertItemKey(item)] !== todayIso);

      if (pendingItems.length === 0) {
        return 0;
      }

      const toEmitIndividually =
        pendingItems.length <= 3 ? pendingItems : pendingItems.slice(0, 2);

      for (const item of toEmitIndividually) {
        const timing = buildDueTimingText(item.days_until_due);
        const kindPrefix =
          item.kind === 'installment'
            ? 'یادآور سررسید قسط'
            : item.kind === 'check_payable'
            ? 'یادآور چک پرداختی'
            : item.kind === 'check_receivable'
            ? 'یادآور چک دریافتی'
            : item.kind === 'debt_payable'
            ? 'یادآور سررسید بدهی شخصی'
            : item.kind === 'debt_receivable'
            ? 'یادآور سررسید طلب شخصی'
            : item.kind === 'recurring_expense'
            ? 'یادآور هزینه ماهانه'
            : 'یادآور درآمد ماهانه';

        const targetHref =
          item.kind === 'recurring_expense'
            ? '/expenses'
            : item.kind === 'recurring_income'
            ? '/salary'
            : item.kind === 'debt_payable' || item.kind === 'debt_receivable'
            ? '/obligations?tab=debts'
            : '/obligations';

        showSingleNotification(
          `${kindPrefix}: ${item.title}`,
          `${timing} · مبلغ: ${formatToman(item.amount)} · تاریخ: ${formatJalaliDate(item.due_date)}`,
          `hesabyar-due-${item.kind}-${item.id}-${todayIso}`,
          targetHref
        );
      }

      if (pendingItems.length > 3) {
        const remainingCount = pendingItems.length - 2;
        showSingleNotification(
          `هشدار ${toPersianDigits(pendingItems.length)} سررسید تا ${hoursLabel} ساعت آینده`,
          `و ${toPersianDigits(remainingCount)} قسط، چک یا مورد ماهانه دیگر در انتظار بررسی است. برای مشاهده کلیک کنید.`,
          `hesabyar-due-summary-${todayIso}`,
          '/'
        );
      }

      for (const item of pendingItems) {
        cleanedLog[getAlertItemKey(item)] = todayIso;
      }
      writeSentLog(cleanedLog);

      return pendingItems.length;
    },
    [showSingleNotification]
  );

  const checkDueItems = useCallback(
    async (options?: {
      notify?: boolean;
      forceNotify?: boolean;
      overrideDays?: number;
      overrideHours?: DueAlertWindowHours;
    }) => {
      if (inFlightRef.current) return [] as DueAlertItem[];
      inFlightRef.current = true;
      const targetDays = options?.overrideDays ?? windowDays;
      const targetHours = options?.overrideHours ?? alertWindowHours;
      try {
        const res = await fetch(`/api/notifications/due?windowDays=${targetDays}`, {
          cache: 'no-store',
        });
        if (redirectIfUnauthorized(res, router)) {
          return [] as DueAlertItem[];
        }
        if (!res.ok) return [] as DueAlertItem[];
        const json = (await res.json()) as DueNotificationsApiResponse;
        const fetchedItems = Array.isArray(json.items) ? json.items : [];
        setItems(fetchedItems);

        if (options?.notify && readLocalEnabled()) {
          dispatchDueAlerts(fetchedItems, {
            force: options.forceNotify,
            hours: targetHours,
          });
        }
        return fetchedItems;
      } catch {
        return [] as DueAlertItem[];
      } finally {
        inFlightRef.current = false;
        setLoading(false);
      }
    },
    [alertWindowHours, dispatchDueAlerts, router, windowDays]
  );

  // Load whenever windowDays changes + automatic periodic 30-minute check
  useEffect(() => {
    let cancelled = false;

    fetch(`/api/notifications/due?windowDays=${windowDays}`, { cache: 'no-store' })
      .then(async (res) => {
        if (redirectIfUnauthorized(res, router)) return null;
        if (!res.ok) return null;
        return (await res.json()) as DueNotificationsApiResponse;
      })
      .then((json) => {
        if (cancelled || !json) return;
        const fetchedItems = Array.isArray(json.items) ? json.items : [];
        setItems(fetchedItems);
        if (readLocalEnabled() && getPermissionState() === 'granted') {
          dispatchDueAlerts(fetchedItems, {
            force: false,
            hours: alertWindowHours,
          });
        }
      })
      .catch(() => {
        // Silent background check error
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    const intervalId = window.setInterval(() => {
      if (readLocalEnabled() && getPermissionState() === 'granted') {
        void checkDueItems({ notify: true, forceNotify: false });
      }
    }, 30 * 60 * 1000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [alertWindowHours, checkDueItems, dispatchDueAlerts, router, windowDays]);

  const setAlertWindowHours = useCallback(
    (hours: DueAlertWindowHours) => {
      writeWindowHours(hours);
      setStatusMessage({
        type: 'info',
        text: `بازه یادآور سررسیدها روی ${toPersianDigits(hours)} ساعت آینده تنظیم شد.`,
      });
    },
    []
  );

  const enableNotifications = useCallback(async () => {
    setStatusMessage(null);

    if (!('Notification' in window)) {
      setStatusMessage({
        type: 'warning',
        text: 'مرورگر فعلی شما از قابلیت نوتیفیکیشن پشتیبانی نمی‌کند.',
      });
      return;
    }

    let currentPermission: NotificationPermission = window.Notification.permission;
    if (currentPermission === 'default') {
      currentPermission = await window.Notification.requestPermission();
    }

    if (currentPermission !== 'granted') {
      writeLocalEnabled(false);
      setStatusMessage({
        type: 'warning',
        text: 'دسترسی نوتیفیکیشن توسط مرورگر مسدود شده است. از آیکون قفل/تنظیمات کنار آدرس سایت، دسترسی Notifications را روی Allow قرار دهید.',
      });
      return;
    }

    writeLocalEnabled(true);
    const hoursLabel = toPersianDigits(alertWindowHours);
    const latestItems = await checkDueItems({ notify: false });
    const sentCount = dispatchDueAlerts(latestItems, {
      force: true,
      hours: alertWindowHours,
    });

    if (sentCount > 0) {
      setStatusMessage({
        type: 'success',
        text: `نوتیفیکیشن ${hoursLabel} ساعته فعال شد و ${toPersianDigits(sentCount)} هشدار سررسید ارسال گردید.`,
      });
    } else {
      showSingleNotification(
        `هشدار سررسید ${hoursLabel} ساعته فعال شد`,
        `از این پس چک‌ها، اقساط و یادآورهای تکرارشونده تا ${hoursLabel} ساعت آینده از طریق مرورگر به شما یادآوری می‌شوند.`,
        'hesabyar-notif-enabled',
        '/'
      );
      setStatusMessage({
        type: 'success',
        text: `نوتیفیکیشن ${hoursLabel} ساعته با موفقیت فعال شد. در حال حاضر سررسیدی در ${hoursLabel} ساعت آینده وجود ندارد.`,
      });
    }
  }, [alertWindowHours, checkDueItems, dispatchDueAlerts, showSingleNotification]);

  const disableNotifications = useCallback(() => {
    writeLocalEnabled(false);
    setStatusMessage({
      type: 'info',
      text: 'ارسال نوتیفیکیشن مرورگر غیرفعال شد.',
    });
  }, []);

  const sendManualCheckOrTest = useCallback(async () => {
    setStatusMessage(null);
    if (!('Notification' in window)) {
      setStatusMessage({
        type: 'warning',
        text: 'مرورگر شما از نوتیفیکیشن پشتیبانی نمی‌کند.',
      });
      return;
    }
    if (window.Notification.permission !== 'granted') {
      await enableNotifications();
      return;
    }

    const hoursLabel = toPersianDigits(alertWindowHours);
    const latestItems = await checkDueItems({ notify: false });
    const sentCount = dispatchDueAlerts(latestItems, {
      force: true,
      hours: alertWindowHours,
    });
    if (sentCount > 0) {
      setStatusMessage({
        type: 'success',
        text: `${toPersianDigits(sentCount)} نوتیفیکیشن سررسید ${hoursLabel} ساعت آینده ارسال شد.`,
      });
    } else {
      showSingleNotification(
        'آزمایش نوتیفیکیشن حساب‌یار',
        `نوتیفیکیشن مرورگر به‌درستی کار می‌کند. در حال حاضر چک یا قسطی تا ${hoursLabel} ساعت آینده سررسید نمی‌شود.`,
        `hesabyar-notif-test-${Date.now()}`
      );
      setStatusMessage({
        type: 'info',
        text: `نوتیفیکیشن آزمایشی ارسال شد (در حال حاضر سررسید فوری در ${hoursLabel} ساعت آینده ثبت نشده است).`,
      });
    }
  }, [alertWindowHours, checkDueItems, dispatchDueAlerts, enableNotifications, showSingleNotification]);

  return {
    isClient,
    supported,
    permission,
    enabled: enabled && permission === 'granted',
    alertWindowHours,
    setAlertWindowHours,
    items,
    loading,
    statusMessage,
    setStatusMessage,
    enableNotifications,
    disableNotifications,
    sendManualCheckOrTest,
    refreshDueItems: () => checkDueItems({ notify: true, forceNotify: false }),
  };
}
