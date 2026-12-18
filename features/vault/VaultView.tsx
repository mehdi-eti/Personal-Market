'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Globe,
  KeyRound,
  Landmark,
  Lock,
  Pencil,
  Plus,
  Search,
  Server,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Star,
  Timer,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useAppShellPage } from '@/components/layout/AppShell';
import VaultEntryModal from '@/features/vault/VaultEntryModal';
import VaultImportModal from '@/features/vault/VaultImportModal';
import VaultLockScreen from '@/features/vault/VaultLockScreen';
import {
  formatCardNumberDisplay,
  formatCountdownMmSs,
  getSafeExternalHref,
  getVaultCategoryLabel,
  maskCardPreview,
  normalizeDigits,
} from '@/features/vault/vault-utils';
import { redirectIfUnauthorized } from '@/lib/client-api';
import {
  VAULT_CATEGORIES,
  type VaultCategory,
  type VaultEntry,
  type VaultEntryInput,
  type VaultStatusResponse,
} from '@/types/vault';

interface VaultViewProps {
  initialTotpEnabled: boolean;
}

type CategoryFilter = 'all' | VaultCategory;
type SortMode = 'recent' | 'favorite' | 'title';

function CategoryIcon({
  category,
  className = 'w-4 h-4',
}: {
  category: VaultCategory;
  className?: string;
}) {
  switch (category) {
    case 'bank_card':
      return <CreditCard className={className} />;
    case 'bank_account':
      return <Landmark className={className} />;
    case 'social_account':
      return <Share2 className={className} />;
    case 'website':
      return <Globe className={className} />;
    case 'app':
      return <Smartphone className={className} />;
    case 'recovery_codes':
      return <ShieldAlert className={className} />;
    case 'crypto_wallet':
      return <Wallet className={className} />;
    case 'server':
      return <Server className={className} />;
    case 'other':
    default:
      return <KeyRound className={className} />;
  }
}

export default function VaultView({ initialTotpEnabled }: VaultViewProps) {
  const router = useRouter();

  useAppShellPage({
    title: 'گاوصندوق رمزها و اطلاعات حساس',
    subtitle:
      'ذخیره رمزهای بانکی، کارت‌ها و حساب‌های مهم با قفل امنیتی خودکار ۵ دقیقه‌ای',
  });

  const [checkingStatus, setCheckingStatus] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [totpEnabled, setTotpEnabled] = useState(initialTotpEnabled);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [expiredNotice, setExpiredNotice] = useState(false);

  const [entries, setEntries] = useState<VaultEntry[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [entriesError, setEntriesError] = useState<string | null>(null);

  // Filter, search & selection
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // Per-field secret visibility & clipboard feedback
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Modal & delete confirmation
  const [modalOpen, setModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importBanner, setImportBanner] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<VaultEntry | null>(null);
  const [savingEntry, setSavingEntry] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const lockVaultLocally = useCallback((showExpiredNotice: boolean) => {
    setUnlocked(false);
    setExpiresAt(null);
    setEntries([]);
    setSelectedId(null);
    setRevealedKeys({});
    setModalOpen(false);
    setImportModalOpen(false);
    setImportBanner(null);
    setEditingEntry(null);
    setDeleteConfirmId(null);
    setExpiredNotice(showExpiredNotice);
  }, []);

  const fetchEntries = useCallback(async () => {
    setLoadingEntries(true);
    setEntriesError(null);
    try {
      const res = await fetch('/api/vault/entries', { cache: 'no-store' });
      if (redirectIfUnauthorized(res, router)) {
        return;
      }
      if (res.status === 423) {
        lockVaultLocally(true);
        return;
      }
      const data = (await res.json()) as {
        entries?: VaultEntry[];
        expires_at?: number;
        error?: string;
      };
      if (!res.ok) {
        setEntriesError(data.error || 'خطا در بارگذاری اطلاعات گاوصندوق.');
        return;
      }
      const list = data.entries ?? [];
      setEntries(list);
      if (typeof data.expires_at === 'number') {
        setExpiresAt(data.expires_at);
        setNowMs(Date.now());
      }
      setSelectedId((prev) => {
        if (prev && list.some((item) => item.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch {
      setEntriesError('خطا در برقراری ارتباط با سرور برای دریافت رمزها.');
    } finally {
      setLoadingEntries(false);
    }
  }, [lockVaultLocally, router]);

  useEffect(() => {
    let active = true;

    fetch('/api/vault/status', { cache: 'no-store' })
      .then(async (res) => {
        if (redirectIfUnauthorized(res, router)) return null;
        if (!res.ok) return null;
        return (await res.json()) as VaultStatusResponse;
      })
      .then((status) => {
        if (!active || !status) return;
        setTotpEnabled(Boolean(status.totp_enabled));
        if (status.unlocked && status.expires_at) {
          setUnlocked(true);
          setExpiresAt(status.expires_at);
          setNowMs(Date.now());
          void fetchEntries();
        } else {
          setUnlocked(false);
          setExpiresAt(null);
        }
      })
      .catch(() => {
        // Keep locked state on error
      })
      .finally(() => {
        if (active) setCheckingStatus(false);
      });

    return () => {
      active = false;
    };
  }, [fetchEntries, router]);

  // Live 5-minute countdown & auto-lock on expiry
  useEffect(() => {
    if (!unlocked || expiresAt === null) return;

    const timerId = window.setInterval(() => {
      const current = Date.now();
      if (current >= expiresAt) {
        window.clearInterval(timerId);
        void fetch('/api/vault/lock', { method: 'POST' }).catch(() => {});
        lockVaultLocally(true);
        return;
      }
      setNowMs(current);
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [unlocked, expiresAt, lockVaultLocally]);

  const remainingSeconds = useMemo(() => {
    if (!unlocked || expiresAt === null) return 0;
    return Math.max(0, Math.ceil((expiresAt - nowMs) / 1000));
  }, [unlocked, expiresAt, nowMs]);

  const filteredEntries = useMemo(() => {
    const q = normalizeDigits(searchQuery.trim().toLowerCase());
    const result = entries.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (favoritesOnly && item.is_favorite !== 1) {
        return false;
      }
      if (!q) return true;

      const searchableFields = [
        item.title,
        item.service_name,
        item.username,
        item.backup_contact,
        item.card_number,
        item.iban,
        item.account_number,
        item.url,
        item.notes,
        getVaultCategoryLabel(item.category),
        ...(item.custom_fields ?? []).flatMap((f) => [f.label, f.value]),
      ]
        .filter(Boolean)
        .map((val) => normalizeDigits(String(val).toLowerCase()));

      return searchableFields.some((val) => val.includes(q));
    });

    return [...result].sort((a, b) => {
      if (sortMode === 'title') {
        return a.title.localeCompare(b.title, 'fa');
      }
      if (sortMode === 'favorite') {
        if (b.is_favorite !== a.is_favorite) return b.is_favorite - a.is_favorite;
      }
      return b.updated_at.localeCompare(a.updated_at);
    });
  }, [entries, searchQuery, categoryFilter, favoritesOnly, sortMode]);

  const activeEntry = useMemo(() => {
    if (filteredEntries.length === 0) return null;
    return (
      filteredEntries.find((item) => item.id === selectedId) ?? filteredEntries[0]
    );
  }, [filteredEntries, selectedId]);

  const handleManualLock = async () => {
    try {
      await fetch('/api/vault/lock', { method: 'POST' });
    } catch {
      // Lock client view regardless
    }
    lockVaultLocally(false);
  };

  const handleUnlocked = ({
    expiresAt: nextExpiresAt,
    totpEnabled: nextTotpEnabled,
  }: {
    expiresAt: number;
    totpEnabled: boolean;
  }) => {
    setUnlocked(true);
    setExpiresAt(nextExpiresAt);
    setNowMs(Date.now());
    setTotpEnabled(nextTotpEnabled);
    setExpiredNotice(false);
    void fetchEntries();
  };

  const toggleReveal = (key: string) => {
    setRevealedKeys((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const copyToClipboard = async (key: string, value: string | null) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard permission failure
    }
  };

  const handleSaveEntry = async (payload: VaultEntryInput) => {
    setSavingEntry(true);
    setModalError(null);
    try {
      const isEdit = Boolean(editingEntry);
      const endpoint = isEdit
        ? `/api/vault/entries/${editingEntry!.id}`
        : '/api/vault/entries';
      const method = isEdit ? 'PATCH' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (redirectIfUnauthorized(res, router)) {
        return;
      }
      if (res.status === 423) {
        lockVaultLocally(true);
        return;
      }

      const data = (await res.json()) as {
        entry?: VaultEntry;
        expires_at?: number;
        error?: string;
      };

      if (!res.ok || !data.entry) {
        setModalError(data.error || 'ذخیره اطلاعات انجام نشد.');
        return;
      }

      if (typeof data.expires_at === 'number') {
        setExpiresAt(data.expires_at);
        setNowMs(Date.now());
      }

      const saved = data.entry;
      setEntries((prev) =>
        isEdit
          ? prev.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...prev]
      );
      setSelectedId(saved.id);
      setModalOpen(false);
      setEditingEntry(null);
    } catch {
      setModalError('خطا در برقراری ارتباط با سرور هنگام ذخیره‌سازی.');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleToggleFavorite = async (entry: VaultEntry) => {
    const nextFav = entry.is_favorite !== 1;
    try {
      const res = await fetch(`/api/vault/entries/${entry.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_favorite: nextFav }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      if (res.status === 423) {
        lockVaultLocally(true);
        return;
      }
      const data = (await res.json()) as { entry?: VaultEntry };
      if (res.ok && data.entry) {
        setEntries((prev) =>
          prev.map((item) => (item.id === data.entry!.id ? data.entry! : item))
        );
      }
    } catch {
      // Ignore silent favorite error
    }
  };

  const handleDeleteEntry = async (id: number) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/vault/entries/${id}`, {
        method: 'DELETE',
      });
      if (redirectIfUnauthorized(res, router)) return;
      if (res.status === 423) {
        lockVaultLocally(true);
        return;
      }
      if (res.ok) {
        setEntries((prev) => {
          const next = prev.filter((item) => item.id !== id);
          if (selectedId === id) {
            setSelectedId(next[0]?.id ?? null);
          }
          return next;
        });
        setDeleteConfirmId(null);
      }
    } catch {
      // Ignore silent delete error
    } finally {
      setDeletingId(null);
    }
  };

  if (checkingStatus) {
    return (
      <div className="min-h-[55vh] flex items-center justify-center">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4 animate-pulse">
          <div className="h-6 w-48 rounded bg-slate-800" />
          <div className="h-4 w-full rounded bg-slate-800/70" />
          <div className="h-11 w-full rounded-xl bg-slate-800" />
        </div>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <VaultLockScreen
        totpEnabled={totpEnabled}
        expiredNotice={expiredNotice}
        onUnlocked={handleUnlocked}
      />
    );
  }

  const isExpiringSoon = remainingSeconds <= 60;
  const safeUrl = activeEntry ? getSafeExternalHref(activeEntry.url) : null;

  return (
    <div className="space-y-4">
      {/* Vault Control & Countdown Header */}
      <div className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-200 font-semibold">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>گاوصندوق باز است</span>
          </div>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <div
            className={`inline-flex items-center gap-1.5 font-mono tabular-nums font-medium ${
              isExpiringSoon ? 'text-amber-300' : 'text-teal-300'
            }`}
          >
            <Timer className="w-3.5 h-3.5 shrink-0" />
            <span>قفل خودکار تا: {formatCountdownMmSs(remainingSeconds)}</span>
          </div>
          <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-400 tabular-nums hidden sm:inline">
            {entries.length} رکورد ثبت‌شده
          </span>
        </div>

        <div className="w-full sm:w-auto grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:shrink-0">
          <button
            type="button"
            onClick={handleManualLock}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[42px] sm:min-h-[40px] rounded-lg border border-slate-700 bg-slate-950/70 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>قفل فوری</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setImportBanner(null);
              setImportModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[42px] sm:min-h-[40px] rounded-lg border border-slate-700 bg-slate-950/70 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-teal-400 shrink-0" />
            <span>ورود از اکسل</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingEntry(null);
              setModalError(null);
              setModalOpen(true);
            }}
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[42px] sm:min-h-[40px] rounded-lg bg-teal-600 hover:bg-teal-500 text-xs sm:text-sm font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>افزودن رمز جدید</span>
          </button>
        </div>
      </div>

      {importBanner && (
        <div className="rounded-xl border border-emerald-800/70 bg-emerald-950/40 px-4 py-3 text-xs sm:text-sm text-emerald-200 flex items-center justify-between gap-3">
          <span>{importBanner}</span>
          <button
            type="button"
            onClick={() => setImportBanner(null)}
            className="text-xs underline shrink-0 cursor-pointer"
          >
            بستن
          </button>
        </div>
      )}

      {/* Search & Category Filters */}
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو در عنوان، سرویس، نام کاربری، کارت یا فیلدها..."
              className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 pr-9 pl-3 py-2 text-xs sm:text-sm text-slate-100 placeholder:text-xs placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="مرتب‌سازی"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs sm:text-sm text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
            >
              <option value="recent">جدیدترین ویرایش</option>
              <option value="favorite">برگزیده‌ها ابتدا</option>
              <option value="title">مرتب‌سازی الفبایی</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <button
              type="button"
              onClick={() => setFavoritesOnly((prev) => !prev)}
              className={`w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                favoritesOnly
                  ? 'border-amber-500/40 bg-amber-500/12 text-amber-200'
                  : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Star
                className={`w-3.5 h-3.5 shrink-0 ${
                  favoritesOnly ? 'fill-amber-400 text-amber-400' : ''
                }`}
              />
              <span>فقط موارد برگزیده</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`col-span-2 sm:col-span-1 flex items-center justify-between sm:inline-flex sm:justify-start gap-2 min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border sm:border-0 text-xs font-semibold sm:font-medium text-right transition-colors sm:whitespace-nowrap cursor-pointer ${
              categoryFilter === 'all'
                ? 'border-teal-500/45 bg-teal-500/15 text-teal-100 sm:text-teal-200 ring-1 ring-inset ring-teal-500/35'
                : 'border-slate-800 bg-slate-950/80 sm:bg-slate-950/70 text-slate-200 sm:text-slate-400 hover:text-slate-100 sm:hover:text-slate-200'
            }`}
          >
            <span>همه دسته‌ها</span>
            <span className="tabular-nums shrink-0 rounded-md sm:rounded-none bg-slate-900/90 sm:bg-transparent px-1.5 py-0.5 sm:p-0 text-[11px] sm:text-xs font-semibold sm:font-medium">
              <span className="sm:hidden">{entries.length}</span>
              <span className="hidden sm:inline">({entries.length})</span>
            </span>
          </button>
          {VAULT_CATEGORIES.map((cat) => {
            const count = entries.filter((item) => item.category === cat.value).length;
            return (
              <button
                key={cat.value}
                type="button"
                onClick={() => setCategoryFilter(cat.value)}
                className={`flex items-center justify-between sm:inline-flex sm:justify-start gap-2 min-h-[42px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border sm:border-0 text-xs font-medium text-right leading-snug transition-colors sm:whitespace-nowrap cursor-pointer ${
                  categoryFilter === cat.value
                    ? 'border-teal-500/45 bg-teal-500/15 text-teal-100 sm:text-teal-200 ring-1 ring-inset ring-teal-500/35'
                    : 'border-slate-800 bg-slate-950/80 sm:bg-slate-950/70 text-slate-200 sm:text-slate-400 hover:text-slate-100 sm:hover:text-slate-200'
                }`}
              >
                <span className="min-w-0 break-words">{cat.label}</span>
                <span className="tabular-nums shrink-0 rounded-md sm:rounded-none bg-slate-900/90 sm:bg-transparent px-1.5 py-0.5 sm:p-0 text-[11px] sm:text-xs font-semibold sm:font-medium">
                  <span className="sm:hidden">{count}</span>
                  <span className="hidden sm:inline">({count})</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {entriesError && (
        <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-4 text-xs sm:text-sm text-rose-200">
          {entriesError}
        </div>
      )}

      {/* Main Master-Detail Vault Split */}
      {loadingEntries ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3 animate-pulse">
            <div className="h-14 rounded-lg bg-slate-800" />
            <div className="h-14 rounded-lg bg-slate-800" />
            <div className="h-14 rounded-lg bg-slate-800" />
          </div>
          <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-4 animate-pulse">
            <div className="h-7 w-52 rounded bg-slate-800" />
            <div className="h-12 rounded-lg bg-slate-800/70" />
            <div className="h-12 rounded-lg bg-slate-800/70" />
          </div>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-8 sm:p-12 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-800/90 border border-slate-700 flex items-center justify-center text-teal-400">
            <KeyRound className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-100">
            {entries.length === 0
              ? 'هنوز هیچ رمز یا کارت بانکی ثبت نشده است'
              : 'موردی با جستجو یا فیلتر انتخاب‌شده پیدا نشد'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto leading-6">
            {entries.length === 0
              ? 'می‌توانید رمز ورود بانک‌ها، شماره کارت، CVV2، شبا، رمز ایمیل یا کیف پول‌های مهم خود را در این بخش ذخیره کنید.'
              : 'عبارت جستجو را تغییر دهید یا فیلتر دسته‌بندی را روی «همه» بگذارید.'}
          </p>
          {entries.length === 0 && (
            <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setEditingEntry(null);
                  setModalError(null);
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-xs sm:text-sm font-semibold text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>ثبت اولین رمز یا کارت</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setImportBanner(null);
                  setImportModalOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-700 bg-slate-950/70 hover:bg-slate-800 text-xs sm:text-sm font-medium text-slate-200 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-teal-400" />
                <span>ورود گروهی از اکسل</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Entries List (Right column in RTL) */}
          <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-900 divide-y divide-slate-800/80 max-h-[640px] overflow-y-auto">
            {filteredEntries.map((item) => {
              const isSelected = activeEntry?.id === item.id;
              const secondaryMeta = [
                getVaultCategoryLabel(item.category),
                item.service_name,
                item.username ||
                  (item.card_number ? maskCardPreview(item.card_number) : null),
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <div
                  key={item.id}
                  onClick={() => {
                    setSelectedId(item.id);
                    setDeleteConfirmId(null);
                    setRevealedKeys({});
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(item.id);
                      setDeleteConfirmId(null);
                      setRevealedKeys({});
                    }
                  }}
                  className={`w-full text-right px-4 py-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500 ${
                    isSelected
                      ? 'bg-teal-500/10'
                      : 'hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-teal-500/15 border-teal-500/40 text-teal-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}
                    >
                      <CategoryIcon category={item.category} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-100 truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-400 truncate mt-0.5 tabular-nums">
                        {secondaryMeta}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleFavorite(item);
                    }}
                    aria-label={
                      item.is_favorite === 1
                        ? 'حذف از برگزیده‌ها'
                        : 'افزودن به برگزیده‌ها'
                    }
                    className="p-2 rounded-lg text-slate-500 hover:text-amber-400 hover:bg-slate-800/70 shrink-0 cursor-pointer"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        item.is_favorite === 1
                          ? 'fill-amber-400 text-amber-400'
                          : ''
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Detail Inspector (Left column in RTL) */}
          {activeEntry && (
            <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-5">
              {/* Entry Title & Actions */}
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-800/90">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-teal-500/12 border border-teal-500/30 flex items-center justify-center text-teal-300 shrink-0">
                    <CategoryIcon
                      category={activeEntry.category}
                      className="w-5 h-5"
                    />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-slate-50 break-words">
                      {activeEntry.title}
                    </h2>
                    <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-1.5">
                      <span>{getVaultCategoryLabel(activeEntry.category)}</span>
                      {activeEntry.service_name && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{activeEntry.service_name}</span>
                        </>
                      )}
                      {activeEntry.expiry_date && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums font-mono">
                            انقضا: {activeEntry.expiry_date}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEntry(activeEntry);
                      setModalError(null);
                      setModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-slate-950/70 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>ویرایش</span>
                  </button>

                  {deleteConfirmId === activeEntry.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deletingId === activeEntry.id}
                        onClick={() => handleDeleteEntry(activeEntry.id)}
                        className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white cursor-pointer"
                      >
                        {deletingId === activeEntry.id ? 'حذف...' : 'تایید حذف'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(null)}
                        className="px-2.5 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                      >
                        لغو
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmId(activeEntry.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-900/60 bg-rose-950/30 text-xs font-medium text-rose-200 hover:bg-rose-950/60 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Structured Fields Grid */}
              <div className="space-y-3">
                {activeEntry.username && (
                  <VaultFieldRow
                    label="نام کاربری / شناسه ورود"
                    value={activeEntry.username}
                    fieldKey={`${activeEntry.id}:username`}
                    copiedKey={copiedKey}
                    onCopy={copyToClipboard}
                    monospace
                  />
                )}

                {activeEntry.secret_password && (
                  <VaultFieldRow
                    label="رمز عبور / پسورد اصلی"
                    value={activeEntry.secret_password}
                    fieldKey={`${activeEntry.id}:password`}
                    secret
                    revealed={Boolean(revealedKeys[`${activeEntry.id}:password`])}
                    onToggleReveal={toggleReveal}
                    copiedKey={copiedKey}
                    onCopy={copyToClipboard}
                    monospace
                  />
                )}

                {activeEntry.pin_code && (
                  <VaultFieldRow
                    label="پین‌کد / رمز اول یا دوم"
                    value={activeEntry.pin_code}
                    fieldKey={`${activeEntry.id}:pin`}
                    secret
                    revealed={Boolean(revealedKeys[`${activeEntry.id}:pin`])}
                    onToggleReveal={toggleReveal}
                    copiedKey={copiedKey}
                    onCopy={copyToClipboard}
                    monospace
                  />
                )}

                {activeEntry.card_number && (
                  <VaultFieldRow
                    label="شماره کارت بانکی"
                    value={formatCardNumberDisplay(activeEntry.card_number)}
                    copyRawValue={normalizeDigits(activeEntry.card_number).replace(
                      /\s+/g,
                      ''
                    )}
                    fieldKey={`${activeEntry.id}:card`}
                    copiedKey={copiedKey}
                    onCopy={copyToClipboard}
                    monospace
                  />
                )}

                {(activeEntry.cvv2 || activeEntry.expiry_date) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {activeEntry.cvv2 && (
                      <VaultFieldRow
                        label="کد امنیتی (CVV2)"
                        value={activeEntry.cvv2}
                        fieldKey={`${activeEntry.id}:cvv2`}
                        secret
                        revealed={Boolean(revealedKeys[`${activeEntry.id}:cvv2`])}
                        onToggleReveal={toggleReveal}
                        copiedKey={copiedKey}
                        onCopy={copyToClipboard}
                        monospace
                      />
                    )}
                    {activeEntry.expiry_date && (
                      <VaultFieldRow
                        label="تاریخ انقضا"
                        value={activeEntry.expiry_date}
                        fieldKey={`${activeEntry.id}:expiry`}
                        copiedKey={copiedKey}
                        onCopy={copyToClipboard}
                        monospace
                      />
                    )}
                  </div>
                )}

                {activeEntry.account_number && (
                  <VaultFieldRow
                    label="شماره حساب بانکی"
                    value={activeEntry.account_number}
                    fieldKey={`${activeEntry.id}:account`}
                    copiedKey={copiedKey}
                    onCopy={copyToClipboard}
                    monospace
                  />
                )}

                {activeEntry.iban && (
                  <VaultFieldRow
                    label="شماره شبا (IBAN)"
                    value={activeEntry.iban}
                    fieldKey={`${activeEntry.id}:iban`}
                    copiedKey={copiedKey}
                    onCopy={copyToClipboard}
                    monospace
                  />
                )}

                {activeEntry.backup_contact && (
                  <VaultFieldRow
                    label="ایمیل یا شماره بازیابی"
                    value={activeEntry.backup_contact}
                    fieldKey={`${activeEntry.id}:backup_contact`}
                    copiedKey={copiedKey}
                    onCopy={copyToClipboard}
                    monospace
                  />
                )}

                {activeEntry.recovery_codes && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/75 px-3.5 py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[11px] text-slate-400">
                        {activeEntry.category === 'crypto_wallet'
                          ? 'عبارت بازیابی (Seed Phrase) و کدهای بکاپ'
                          : 'کدهای ریکاوری و بکاپ (2FA / بازیابی)'}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            toggleReveal(`${activeEntry.id}:recovery_codes`)
                          }
                          aria-label={
                            revealedKeys[`${activeEntry.id}:recovery_codes`]
                              ? 'مخفی کردن کدهای ریکاوری'
                              : 'نمایش کدهای ریکاوری'
                          }
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          {revealedKeys[`${activeEntry.id}:recovery_codes`] ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            copyToClipboard(
                              `${activeEntry.id}:recovery_codes`,
                              activeEntry.recovery_codes
                            )
                          }
                          aria-label="کپی کدهای ریکاوری"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-slate-300 hover:text-teal-200 hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          {copiedKey === `${activeEntry.id}:recovery_codes` ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span className="text-emerald-300">کپی شد</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">کپی</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {revealedKeys[`${activeEntry.id}:recovery_codes`] ? (
                      <pre
                        dir="ltr"
                        className="text-xs sm:text-sm font-mono tabular-nums text-teal-200 whitespace-pre-wrap break-all bg-slate-900/90 border border-slate-800 rounded-lg p-3 text-left leading-6"
                      >
                        {activeEntry.recovery_codes}
                      </pre>
                    ) : (
                      <div className="text-xs font-mono text-slate-400 tabular-nums">
                        •••••••••••• (
                        {
                          activeEntry.recovery_codes
                            .split('\n')
                            .filter((line) => line.trim().length > 0).length
                        }{' '}
                        خط کد بازیابی مخفی شده)
                      </div>
                    )}
                  </div>
                )}

                {safeUrl && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/75 px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-400">آدرس ورود</div>
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        dir="ltr"
                        className="text-xs sm:text-sm font-mono text-teal-300 hover:underline truncate block mt-0.5"
                      >
                        {safeUrl}
                      </a>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(`${activeEntry.id}:url`, safeUrl)
                        }
                        aria-label="کپی آدرس"
                        className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
                      >
                        {copiedKey === `${activeEntry.id}:url` ? (
                          <Check className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="باز کردن آدرس در تب جدید"
                        className="p-2 rounded-lg text-slate-400 hover:text-teal-300 hover:bg-slate-800"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    </div>
                  </div>
                )}

                {activeEntry.custom_fields &&
                  activeEntry.custom_fields.length > 0 && (
                    <div className="space-y-2.5 pt-1">
                      <div className="text-[11px] font-medium text-slate-400">
                        فیلدهای سفارشی
                      </div>
                      {activeEntry.custom_fields.map((field) => {
                        const fieldKey = `${activeEntry.id}:custom:${field.id}`;
                        return (
                          <VaultFieldRow
                            key={field.id}
                            label={
                              field.is_secret
                                ? `${field.label} · محرمانه`
                                : field.label
                            }
                            value={field.value}
                            fieldKey={fieldKey}
                            secret={field.is_secret}
                            revealed={Boolean(revealedKeys[fieldKey])}
                            onToggleReveal={
                              field.is_secret ? toggleReveal : undefined
                            }
                            copiedKey={copiedKey}
                            onCopy={copyToClipboard}
                            monospace={field.is_secret}
                          />
                        );
                      })}
                    </div>
                  )}

                {activeEntry.notes && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/75 px-3.5 py-3 space-y-1">
                    <div className="text-[11px] text-slate-400">
                      یادداشت و توضیحات محرمانه
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200 whitespace-pre-wrap leading-6 break-words">
                      {activeEntry.notes}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <VaultEntryModal
        open={modalOpen}
        editingEntry={editingEntry}
        saving={savingEntry}
        errorMsg={modalError}
        onClose={() => {
          setModalOpen(false);
          setEditingEntry(null);
          setModalError(null);
        }}
        onSubmit={handleSaveEntry}
      />

      <VaultImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onVaultLocked={() => lockVaultLocally(true)}
        onImported={({ entries: updatedList, importedCount, skippedCount, expiresAt: nextExp }) => {
          setEntries(updatedList);
          if (typeof nextExp === 'number') {
            setExpiresAt(nextExp);
            setNowMs(Date.now());
          }
          setSelectedId((prev) => prev ?? updatedList[0]?.id ?? null);
          setImportModalOpen(false);
          const skipNote =
            skippedCount > 0 ? ` (${skippedCount} مورد تکراری رد شد)` : '';
          setImportBanner(
            `${importedCount} رکورد با موفقیت از فایل اکسل به گاوصندوق اضافه شد.${skipNote}`
          );
        }}
      />
    </div>
  );
}

interface VaultFieldRowProps {
  label: string;
  value: string;
  copyRawValue?: string;
  fieldKey: string;
  secret?: boolean;
  revealed?: boolean;
  monospace?: boolean;
  copiedKey: string | null;
  onToggleReveal?: (key: string) => void;
  onCopy: (key: string, value: string | null) => void;
}

function VaultFieldRow({
  label,
  value,
  copyRawValue,
  fieldKey,
  secret = false,
  revealed = true,
  monospace = false,
  copiedKey,
  onToggleReveal,
  onCopy,
}: VaultFieldRowProps) {
  const isCopied = copiedKey === fieldKey;
  const displayValue = secret && !revealed ? '••••••••••••' : value;

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/75 px-3.5 py-2.5 flex items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <div className="text-[11px] text-slate-400">{label}</div>
        <div
          dir={monospace ? 'ltr' : undefined}
          className={`text-sm text-slate-100 mt-0.5 break-all ${
            monospace ? 'font-mono tabular-nums text-left' : ''
          }`}
        >
          {displayValue}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {secret && onToggleReveal && (
          <button
            type="button"
            onClick={() => onToggleReveal(fieldKey)}
            aria-label={revealed ? `مخفی کردن ${label}` : `نمایش ${label}`}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {revealed ? (
              <EyeOff className="w-4 h-4" />
            ) : (
              <Eye className="w-4 h-4" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => onCopy(fieldKey, copyRawValue ?? value)}
          aria-label={`کپی ${label}`}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-slate-300 hover:text-teal-200 hover:bg-slate-800 transition-colors cursor-pointer"
        >
          {isCopied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-300">کپی شد</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">کپی</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
