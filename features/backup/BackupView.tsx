'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  FileUp,
  History,
  KeyRound,
  Lock,
  LockOpen,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useAppShellPage } from '@/components/layout/AppShell';
import {
  evaluatePasswordStrength,
  generateStrongPassword,
} from '@/features/vault/vault-utils';
import { redirectIfUnauthorized } from '@/lib/client-api';
import {
  formatJalaliDateTime,
  formatNumberFa,
  getTehranIsoDate,
} from '@/lib/jalali';
import type {
  AppBackupPayload,
  AutoBackupFrequency,
  AutoBackupOverview,
  AutoBackupSnapshot,
  AutoBackupTriggerType,
  BackupStats,
  EncryptedBackupEnvelope,
  PriceSyncMeta,
} from '@/types/finance';
import type { VaultStatusResponse } from '@/types/vault';

interface BackupStatusResponse {
  stats: BackupStats;
  sync_meta: PriceSyncMeta;
  auto_backup: AutoBackupOverview;
}

type PendingRestoreFile =
  | {
      kind: 'plain';
      fileName: string;
      fileSizeBytes: number;
      payload: AppBackupPayload;
      exportedAt: string;
      includesVault: boolean;
      counts: BackupStats;
    }
  | {
      kind: 'encrypted_locked';
      fileName: string;
      fileSizeBytes: number;
      envelope: EncryptedBackupEnvelope;
      exportedAt: string;
      includesVault: boolean;
    }
  | {
      kind: 'encrypted_unlocked';
      fileName: string;
      fileSizeBytes: number;
      envelope: EncryptedBackupEnvelope;
      password: string;
      exportedAt: string;
      includesVault: boolean;
      counts: BackupStats;
    };

const STAT_DISPLAY_GROUPS: Array<{
  key: string;
  label: string;
  getValue: (stats: BackupStats) => number;
  highlight?: boolean;
}> = [
  { key: 'assets', label: 'دارایی‌ها', getValue: (s) => s.assets },
  {
    key: 'bank_accounts',
    label: 'حساب‌های بانکی',
    getValue: (s) => s.bank_accounts ?? 0,
  },
  {
    key: 'account_transactions',
    label: 'تراکنش‌های بانکی',
    getValue: (s) => s.account_transactions ?? 0,
  },
  {
    key: 'installments_checks',
    label: 'اقساط، چک و قرض‌ها',
    getValue: (s) => s.installments + s.checks + (s.personal_debts ?? 0),
  },
  {
    key: 'recurring',
    label: 'تراکنش‌های تکراری',
    getValue: (s) =>
      (s.recurring_transactions ?? 0) + (s.recurring_income_entries ?? 0),
  },
  {
    key: 'tasks',
    label: 'کارها و لیست‌ها',
    getValue: (s) => (s.tasks ?? 0) + (s.task_lists ?? 0),
  },
  {
    key: 'vault_entries',
    label: 'گاوصندوق رمزها',
    getValue: (s) => s.vault_entries ?? 0,
    highlight: true,
  },
  {
    key: 'price_history_settings',
    label: 'قیمت و تنظیمات',
    getValue: (s) => s.price_history + s.app_settings + s.asset_sales,
  },
];

const FREQUENCY_OPTIONS: Array<{
  value: AutoBackupFrequency;
  label: string;
}> = [
  { value: 'daily', label: 'روزانه (هر ۱ روز)' },
  { value: 'every_3_days', label: 'هر ۳ روز یک‌بار' },
  { value: 'weekly', label: 'هفتگی (هر ۷ روز)' },
  { value: 'monthly', label: 'ماهانه (هر ۳۰ روز)' },
];

const RETENTION_OPTIONS = [2, 3, 5, 7, 10, 15, 20, 30];

function getTriggerBadge(trigger: AutoBackupTriggerType): {
  label: string;
  className: string;
} {
  switch (trigger) {
    case 'scheduled':
      return {
        label: 'خودکار دوره‌ای',
        className: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
      };
    case 'manual_snapshot':
      return {
        label: 'اسنپ‌شات فوری',
        className: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
      };
    case 'pre_restore':
      return {
        label: 'ایمنی پیش از بازیابی',
        className: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      };
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseBackupFile(
  rawText: string,
  fileName: string,
  fileSizeBytes: number
): PendingRestoreFile {
  const parsed = JSON.parse(rawText) as unknown;
  if (!isPlainObject(parsed)) {
    throw new Error('ساختار فایل انتخاب‌شده معتبر نیست.');
  }

  if (
    parsed.app === 'hesabyar' &&
    parsed.format === 'hesabyar-encrypted-backup' &&
    parsed.version === 1
  ) {
    const env = parsed as unknown as EncryptedBackupEnvelope;
    return {
      kind: 'encrypted_locked',
      fileName,
      fileSizeBytes,
      envelope: env,
      exportedAt: typeof env.exported_at === 'string' ? env.exported_at : '',
      includesVault: Boolean(env.includes_vault),
    };
  }

  const obj = parsed as Partial<AppBackupPayload>;
  if (obj.app !== 'hesabyar' || (obj.version !== 1 && obj.version !== 2) || !obj.data) {
    throw new Error('این فایل یک بکاپ معتبر از برنامه حساب‌یار نیست.');
  }

  const d = obj.data;
  const requiredKeys = [
    'asset_categories',
    'assets',
    'asset_sales',
    'installments',
    'checks',
    'price_history',
    'app_settings',
  ] as const;

  for (const key of requiredKeys) {
    if (!Array.isArray(d[key])) {
      throw new Error(`بخش «${key}» در فایل بکاپ یافت نشد.`);
    }
  }

  const counts: BackupStats = {
    asset_categories: d.asset_categories.length,
    assets: d.assets.length,
    asset_sales: d.asset_sales.length,
    installments: d.installments.length,
    checks: d.checks.length,
    price_history: d.price_history.length,
    app_settings: d.app_settings.length,
    bank_accounts: Array.isArray(d.bank_accounts) ? d.bank_accounts.length : 0,
    bank_transfers: Array.isArray(d.bank_transfers) ? d.bank_transfers.length : 0,
    account_transactions: Array.isArray(d.account_transactions)
      ? d.account_transactions.length
      : 0,
    recurring_transactions: Array.isArray(d.recurring_transactions)
      ? d.recurring_transactions.length
      : 0,
    recurring_occurrences: Array.isArray(d.recurring_occurrences)
      ? d.recurring_occurrences.length
      : 0,
    recurring_income_entries: Array.isArray(d.recurring_income_entries)
      ? d.recurring_income_entries.length
      : 0,
    task_lists: Array.isArray(d.task_lists) ? d.task_lists.length : 0,
    tasks: Array.isArray(d.tasks) ? d.tasks.length : 0,
    vault_entries: Array.isArray(d.vault_entries) ? d.vault_entries.length : 0,
  };

  return {
    kind: 'plain',
    fileName,
    fileSizeBytes,
    payload: obj as AppBackupPayload,
    exportedAt: obj.exported_at ?? '',
    includesVault: Boolean(obj.includes_vault) || counts.vault_entries > 0,
    counts,
  };
}

function getStrengthColor(score: 0 | 1 | 2 | 3 | 4): string {
  switch (score) {
    case 1:
      return 'bg-rose-500';
    case 2:
      return 'bg-amber-500';
    case 3:
      return 'bg-sky-500';
    case 4:
      return 'bg-emerald-500';
    default:
      return 'bg-slate-700';
  }
}

export default function BackupView() {
  const router = useRouter();
  const [status, setStatus] = useState<BackupStatusResponse | null>(null);
  const [vaultStatus, setVaultStatus] = useState<VaultStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Export state
  const [exportEncrypted, setExportEncrypted] = useState(true);
  const [exportIncludeVault, setExportIncludeVault] = useState(true);
  const [exportPassword, setExportPassword] = useState('');
  const [exportPasswordConfirm, setExportPasswordConfirm] = useState('');
  const [showExportPassword, setShowExportPassword] = useState(false);
  const [copiedGeneratedPass, setCopiedGeneratedPass] = useState(false);
  const [downloading, setDownloading] = useState(false);

  // Restore state
  const [restoring, setRestoring] = useState(false);
  const [decryptingPreview, setDecryptingPreview] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [pendingFile, setPendingFile] = useState<PendingRestoreFile | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [showRestorePassword, setShowRestorePassword] = useState(false);
  const [restoreDecryptError, setRestoreDecryptError] = useState<string | null>(null);

  // Auto-backup config form state
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [autoFrequency, setAutoFrequency] = useState<AutoBackupFrequency>('daily');
  const [autoRetention, setAutoRetention] = useState(7);
  const [autoIncludeVault, setAutoIncludeVault] = useState(true);
  const [savingAutoConfig, setSavingAutoConfig] = useState(false);
  const [creatingSnapshot, setCreatingSnapshot] = useState(false);

  // Snapshot row action state
  const [confirmRestoreId, setConfirmRestoreId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [busySnapshotId, setBusySnapshotId] = useState<number | null>(null);

  // Snapshot encrypted download modal
  const [snapshotDownloadTarget, setSnapshotDownloadTarget] =
    useState<AutoBackupSnapshot | null>(null);
  const [snapshotDownloadPass, setSnapshotDownloadPass] = useState('');
  const [snapshotDownloadIncludeVault, setSnapshotDownloadIncludeVault] =
    useState(true);
  const [showSnapshotDownloadPass, setShowSnapshotDownloadPass] = useState(false);
  const [downloadingSnapshot, setDownloadingSnapshot] = useState(false);

  // Inline Vault Unlock modal (when exporting vault while locked)
  const [vaultUnlockOpen, setVaultUnlockOpen] = useState(false);
  const [vaultUnlockMethod, setVaultUnlockMethod] = useState<'password' | 'totp'>(
    'password'
  );
  const [vaultUnlockInput, setVaultUnlockInput] = useState('');
  const [vaultUnlocking, setVaultUnlocking] = useState(false);
  const [vaultUnlockError, setVaultUnlockError] = useState<string | null>(null);

  const [actionNotice, setActionNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const syncAutoFormFromOverview = useCallback((overview: AutoBackupOverview) => {
    setAutoEnabled(overview.config.enabled);
    setAutoFrequency(overview.config.frequency);
    setAutoRetention(overview.config.retention_count);
    setAutoIncludeVault(overview.config.include_vault);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [statsRes, vaultRes] = await Promise.all([
        fetch('/api/backup?mode=stats', { cache: 'no-store' }),
        fetch('/api/vault/status', { cache: 'no-store' }),
      ]);
      if (redirectIfUnauthorized(statsRes, router)) return;
      if (!statsRes.ok) throw new Error('Failed');

      const json = (await statsRes.json()) as BackupStatusResponse;
      setError(null);
      setStatus(json);
      if (json.auto_backup) {
        syncAutoFormFromOverview(json.auto_backup);
      }

      if (vaultRes.ok) {
        const vJson = (await vaultRes.json()) as VaultStatusResponse;
        setVaultStatus(vJson);
        setVaultUnlockMethod(vJson.totp_enabled ? 'totp' : 'password');
      }
    } catch {
      setError('خطا در دریافت آمار و وضعیت بکاپ');
    } finally {
      setLoading(false);
    }
  }, [router, syncAutoFormFromOverview]);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      fetch('/api/backup?mode=stats', { cache: 'no-store' }),
      fetch('/api/vault/status', { cache: 'no-store' }),
    ])
      .then(async ([statsRes, vaultRes]) => {
        if (cancelled) return;
        if (redirectIfUnauthorized(statsRes, router)) return;
        if (!statsRes.ok) throw new Error('Failed');

        const json = (await statsRes.json()) as BackupStatusResponse;
        if (cancelled) return;
        setError(null);
        setStatus(json);
        if (json.auto_backup) {
          syncAutoFormFromOverview(json.auto_backup);
        }

        if (vaultRes.ok) {
          const vJson = (await vaultRes.json()) as VaultStatusResponse;
          if (cancelled) return;
          setVaultStatus(vJson);
          setVaultUnlockMethod(vJson.totp_enabled ? 'totp' : 'password');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('خطا در دریافت آمار و وضعیت بکاپ');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [router, syncAutoFormFromOverview]);

  const handleGenerateExportPassword = () => {
    const generated = generateStrongPassword(16);
    setExportPassword(generated);
    setExportPasswordConfirm(generated);
    setShowExportPassword(true);
    setCopiedGeneratedPass(false);
  };

  const handleCopyExportPassword = async () => {
    if (!exportPassword) return;
    try {
      await navigator.clipboard.writeText(exportPassword);
      setCopiedGeneratedPass(true);
      setTimeout(() => setCopiedGeneratedPass(false), 2000);
    } catch {
      // Clipboard may be blocked in restricted contexts
    }
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadBackup = async () => {
    if (downloading) return;
    setActionNotice(null);

    const hasVaultRecords = (status?.stats.vault_entries ?? 0) > 0;

    if (exportEncrypted) {
      if (exportPassword.length < 6) {
        setActionNotice({
          type: 'error',
          text: 'برای قفل‌گذاری فایل بکاپ، رمز عبوری با حداقل ۶ کاراکتر وارد کنید.',
        });
        return;
      }
      if (exportPassword !== exportPasswordConfirm) {
        setActionNotice({
          type: 'error',
          text: 'رمز عبور بکاپ و تکرار آن یکسان نیستند.',
        });
        return;
      }
      if (exportIncludeVault && hasVaultRecords && vaultStatus && !vaultStatus.unlocked) {
        setVaultUnlockError(null);
        setVaultUnlockInput('');
        setVaultUnlockOpen(true);
        return;
      }
    }

    setDownloading(true);
    try {
      const res = await fetch('/api/backup/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          encrypted: exportEncrypted,
          include_vault: exportEncrypted ? exportIncludeVault : false,
          password: exportEncrypted ? exportPassword : undefined,
        }),
      });

      if (res.status === 423) {
        setVaultUnlockError(null);
        setVaultUnlockInput('');
        setVaultUnlockOpen(true);
        return;
      }
      if (redirectIfUnauthorized(res, router)) return;

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || 'خطا در تهیه فایل بکاپ');
      }

      const blob = await res.blob();
      const datePart = getTehranIsoDate();
      const fallbackName = exportEncrypted
        ? `hesabyar-backup-${datePart}.hybackup`
        : `hesabyar-backup-${datePart}.json`;
      const serverFileName = res.headers.get('X-Backup-Filename') || fallbackName;
      triggerBlobDownload(blob, serverFileName);

      setActionNotice({
        type: 'success',
        text: exportEncrypted
          ? 'فایل بکاپ کامل با رمز عبور شما رمزنگاری (AES-256) و دانلود شد.'
          : 'فایل بکاپ JSON ساده (بدون رمزهای گاوصندوق) ساخته و دانلود شد.',
      });
    } catch (err) {
      setActionNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'دریافت فایل بکاپ با خطا مواجه شد.',
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (vaultUnlocking) return;
    setVaultUnlocking(true);
    setVaultUnlockError(null);
    try {
      const bodyPayload =
        vaultUnlockMethod === 'totp'
          ? { method: 'totp', code: vaultUnlockInput.trim() }
          : { method: 'password', password: vaultUnlockInput };

      const res = await fetch('/api/vault/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as {
        unlocked?: boolean;
        expires_at?: number | null;
        remaining_seconds?: number;
        totp_enabled?: boolean;
        error?: string;
      };
      if (!res.ok || !json.unlocked) {
        setVaultUnlockError(json.error || 'احراز هویت ناموفق بود.');
        return;
      }

      setVaultStatus({
        unlocked: true,
        expires_at: json.expires_at ?? null,
        remaining_seconds: json.remaining_seconds ?? 300,
        totp_enabled: Boolean(json.totp_enabled),
      });
      setVaultUnlockOpen(false);
      setVaultUnlockInput('');
      setActionNotice({
        type: 'success',
        text: 'قفل گاوصندوق برای ۵ دقیقه باز شد؛ اکنون می‌توانید بکاپ رمزنگاری‌شده را دانلود کنید.',
      });
    } catch {
      setVaultUnlockError('خطا در ارتباط با سرور برای باز کردن گاوصندوق.');
    } finally {
      setVaultUnlocking(false);
    }
  };

  const handleReadFile = async (file: File) => {
    setActionNotice(null);
    setRestorePassword('');
    setRestoreDecryptError(null);
    try {
      const text = await file.text();
      const parsed = parseBackupFile(text, file.name, file.size);
      setPendingFile(parsed);
    } catch (err) {
      setPendingFile(null);
      setActionNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'خواندن فایل بکاپ ناموفق بود.',
      });
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleReadFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleReadFile(file);
    }
  };

  const handleDecryptAndPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingFile || pendingFile.kind !== 'encrypted_locked' || decryptingPreview) {
      return;
    }
    if (!restorePassword) {
      setRestoreDecryptError('رمز عبور فایل بکاپ را وارد کنید.');
      return;
    }

    setDecryptingPreview(true);
    setRestoreDecryptError(null);
    try {
      const res = await fetch('/api/backup/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          encrypted_backup: pendingFile.envelope,
          password: restorePassword,
        }),
      });
      if (redirectIfUnauthorized(res, router)) return;

      const json = (await res.json()) as {
        error?: string;
        exported_at?: string;
        includes_vault?: boolean;
        counts?: BackupStats;
      };
      if (!res.ok || !json.counts) {
        setRestoreDecryptError(json.error || 'رمزگشایی فایل بکاپ ناموفق بود.');
        return;
      }

      setPendingFile({
        kind: 'encrypted_unlocked',
        fileName: pendingFile.fileName,
        fileSizeBytes: pendingFile.fileSizeBytes,
        envelope: pendingFile.envelope,
        password: restorePassword,
        exportedAt: json.exported_at ?? pendingFile.exportedAt,
        includesVault: Boolean(json.includes_vault),
        counts: json.counts,
      });
    } catch {
      setRestoreDecryptError('خطا در ارتباط با سرور هنگام رمزگشایی فایل.');
    } finally {
      setDecryptingPreview(false);
    }
  };

  const handleApplyRestore = async () => {
    if (
      !pendingFile ||
      pendingFile.kind === 'encrypted_locked' ||
      restoring
    ) {
      return;
    }

    setRestoring(true);
    setActionNotice(null);
    try {
      const bodyPayload =
        pendingFile.kind === 'encrypted_unlocked'
          ? {
              encrypted_backup: pendingFile.envelope,
              password: pendingFile.password,
            }
          : {
              backup: pendingFile.payload,
            };

      const res = await fetch('/api/backup/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      if (redirectIfUnauthorized(res, router)) return;

      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
      };
      if (!res.ok || !json.success) {
        setActionNotice({
          type: 'error',
          text: json.error || 'بازگردانی فایل بکاپ انجام نشد.',
        });
        return;
      }

      setPendingFile(null);
      setRestorePassword('');
      await loadAll();
      setActionNotice({
        type: 'success',
        text: 'فایل بکاپ با موفقیت اعمال و بازگردانی شد. یک نسخه ایمنی از وضعیت قبلی نیز در تاریخچه ذخیره گردید.',
      });
    } catch {
      setActionNotice({
        type: 'error',
        text: 'خطا در ارتباط با سرور هنگام بازگردانی بکاپ.',
      });
    } finally {
      setRestoring(false);
    }
  };

  const handleSaveAutoConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingAutoConfig) return;
    setSavingAutoConfig(true);
    setActionNotice(null);
    try {
      const res = await fetch('/api/backup/auto', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: autoEnabled,
          frequency: autoFrequency,
          retention_count: autoRetention,
          include_vault: autoIncludeVault,
        }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as AutoBackupOverview & { error?: string };
      if (!res.ok || !json.config) {
        setActionNotice({
          type: 'error',
          text: json.error || 'ذخیره تنظیمات بکاپ خودکار ناموفق بود.',
        });
        return;
      }
      setStatus((prev) => (prev ? { ...prev, auto_backup: json } : prev));
      syncAutoFormFromOverview(json);
      setActionNotice({
        type: 'success',
        text: 'تنظیمات بکاپ خودکار و سقف نگهداری نسخه‌ها ذخیره شد.',
      });
    } catch {
      setActionNotice({
        type: 'error',
        text: 'خطا در ارتباط با سرور برای ذخیره تنظیمات.',
      });
    } finally {
      setSavingAutoConfig(false);
    }
  };

  const handleCreateSnapshotNow = async () => {
    if (creatingSnapshot) return;
    setCreatingSnapshot(true);
    setActionNotice(null);
    try {
      const res = await fetch('/api/backup/auto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as {
        overview?: AutoBackupOverview;
        error?: string;
      };
      if (!res.ok || !json.overview) {
        setActionNotice({
          type: 'error',
          text: json.error || 'ایجاد اسنپ‌شات فوری انجام نشد.',
        });
        return;
      }
      const nextOverview = json.overview;
      setStatus((prev) => (prev ? { ...prev, auto_backup: nextOverview } : prev));
      syncAutoFormFromOverview(nextOverview);
      setActionNotice({
        type: 'success',
        text: 'یک اسنپ‌شات رمزنگاری‌شده جدید از کل داده‌ها در سرور ذخیره شد.',
      });
    } catch {
      setActionNotice({
        type: 'error',
        text: 'خطا در ایجاد اسنپ‌شات بکاپ.',
      });
    } finally {
      setCreatingSnapshot(false);
    }
  };

  const handleRestoreSnapshot = async (snapshotId: number) => {
    if (busySnapshotId !== null) return;
    setBusySnapshotId(snapshotId);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/backup/auto/${snapshotId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore' }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        stats?: BackupStats;
        auto_backup?: AutoBackupOverview;
      };
      if (!res.ok || !json.success) {
        setActionNotice({
          type: 'error',
          text: json.error || 'بازیابی از این نسخه پشتیبان انجام نشد.',
        });
        return;
      }
      setConfirmRestoreId(null);
      await loadAll();
      setActionNotice({
        type: 'success',
        text: 'اطلاعات برنامه با موفقیت از نسخه پشتیبان انتخاب‌شده بازیابی شد.',
      });
    } catch {
      setActionNotice({
        type: 'error',
        text: 'خطا در بازیابی نسخه پشتیبان.',
      });
    } finally {
      setBusySnapshotId(null);
    }
  };

  const handleDeleteSnapshot = async (snapshotId: number) => {
    if (busySnapshotId !== null) return;
    setBusySnapshotId(snapshotId);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/backup/auto/${snapshotId}`, {
        method: 'DELETE',
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        auto_backup?: AutoBackupOverview;
      };
      if (!res.ok || !json.success) {
        setActionNotice({
          type: 'error',
          text: json.error || 'حذف نسخه پشتیبان ناموفق بود.',
        });
        return;
      }
      setConfirmDeleteId(null);
      if (json.auto_backup) {
        const nextOverview = json.auto_backup;
        setStatus((prev) =>
          prev ? { ...prev, auto_backup: nextOverview } : prev
        );
      }
      setActionNotice({
        type: 'success',
        text: 'نسخه پشتیبان انتخاب‌شده از سرور حذف شد.',
      });
    } catch {
      setActionNotice({
        type: 'error',
        text: 'خطا در ارتباط با سرور هنگام حذف نسخه.',
      });
    } finally {
      setBusySnapshotId(null);
    }
  };

  const handleDownloadSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshotDownloadTarget || downloadingSnapshot) return;

    if (snapshotDownloadPass.length < 6) {
      setActionNotice({
        type: 'error',
        text: 'رمز عبور فایل بکاپ باید حداقل ۶ کاراکتر باشد.',
      });
      return;
    }

    if (
      snapshotDownloadTarget.includes_vault &&
      snapshotDownloadIncludeVault &&
      vaultStatus &&
      !vaultStatus.unlocked
    ) {
      setVaultUnlockError(null);
      setVaultUnlockInput('');
      setVaultUnlockOpen(true);
      return;
    }

    setDownloadingSnapshot(true);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/backup/auto/${snapshotDownloadTarget.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'download',
          password: snapshotDownloadPass,
          include_vault: snapshotDownloadIncludeVault,
        }),
      });

      if (res.status === 423) {
        setVaultUnlockError(null);
        setVaultUnlockInput('');
        setVaultUnlockOpen(true);
        return;
      }
      if (redirectIfUnauthorized(res, router)) return;

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || 'دانلود نسخه پشتیبان ناموفق بود.');
      }

      const blob = await res.blob();
      const serverFileName =
        res.headers.get('X-Backup-Filename') ||
        `hesabyar-snapshot-${snapshotDownloadTarget.backup_date}.hybackup`;
      triggerBlobDownload(blob, serverFileName);

      setSnapshotDownloadTarget(null);
      setSnapshotDownloadPass('');
      setActionNotice({
        type: 'success',
        text: 'نسخه پشتیبان انتخاب‌شده با رمز عبور شما قفل و دانلود شد.',
      });
    } catch (err) {
      setActionNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'خطا در دانلود نسخه پشتیبان.',
      });
    } finally {
      setDownloadingSnapshot(false);
    }
  };

  const totalRecords = status
    ? Object.values(status.stats).reduce((sum, n) => sum + (n ?? 0), 0)
    : 0;
  const exportStrength = evaluatePasswordStrength(exportPassword);
  const snapshotDownloadStrength = evaluatePasswordStrength(snapshotDownloadPass);
  const autoOverview = status?.auto_backup;
  const hasVaultData = (status?.stats.vault_entries ?? 0) > 0;

  useAppShellPage({
    title: 'پشتیبان‌گیری رمزنگاری‌شده و بکاپ خودکار',
    subtitle:
      'رمزنگاری فایل پشتیبان با رمز عبور، محافظت از گاوصندوق رمزها و نگهداری خودکار چند نسخه آخر',
    syncMeta: status?.sync_meta,
    onRefreshComplete: () => void loadAll(),
  });

  return (
    <>
      {error && (
        <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {actionNotice && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between gap-3 ${
            actionNotice.type === 'success'
              ? 'border-emerald-800/70 bg-emerald-950/50 text-emerald-200'
              : 'border-rose-800/70 bg-rose-950/50 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            )}
            <span>{actionNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="p-1 rounded-md hover:bg-slate-800/60 cursor-pointer"
            aria-label="بستن پیام"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Current Database Summary */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-teal-400" />
            <h2 className="text-sm sm:text-base font-semibold text-slate-100">
              وضعیت فعلی داده‌های ذخیره‌شده
            </h2>
          </div>
          {!loading && (
            <span className="text-xs text-slate-400 tabular-nums">
              مجموع {formatNumberFa(totalRecords)} رکورد در دیتابیس محلی
            </span>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {Array.from({ length: 8 }, (_, idx) => (
              <div
                key={idx}
                className="h-16 rounded-lg bg-slate-800/70 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {STAT_DISPLAY_GROUPS.map((item) => (
              <div
                key={item.key}
                className={`rounded-lg border px-3 py-2.5 ${
                  item.highlight
                    ? 'border-teal-500/35 bg-teal-950/25'
                    : 'border-slate-800 bg-slate-950/60'
                }`}
              >
                <div className="text-xs text-slate-400 truncate flex items-center gap-1">
                  {item.highlight && (
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                  )}
                  <span className="truncate">{item.label}</span>
                </div>
                <div className="text-lg font-bold text-slate-100 tabular-nums mt-1">
                  {formatNumberFa(status ? item.getValue(status.stats) : 0)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Export & Restore Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Export Backup */}
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-slate-100">
                <Lock className="w-4 h-4 text-teal-400" />
                <h2 className="text-base font-bold">دریافت فایل بکاپ کامل</h2>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md border border-teal-500/30 bg-teal-500/10 px-2 py-0.5 text-[11px] font-medium text-teal-300">
                <ShieldCheck className="w-3 h-3" />
                AES-256-GCM
              </span>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 rounded-lg bg-slate-950 border border-slate-800">
              <button
                type="button"
                onClick={() => setExportEncrypted(true)}
                className={`min-h-[40px] px-3 py-2 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  exportEncrypted
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/70'
                }`}
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>رمزنگاری‌شده با رمز (پیشنهادی)</span>
              </button>
              <button
                type="button"
                onClick={() => setExportEncrypted(false)}
                className={`min-h-[40px] px-3 py-2 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  !exportEncrypted
                    ? 'bg-slate-700 text-slate-50 shadow-sm'
                    : 'text-slate-400 hover:bg-slate-800/70'
                }`}
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>JSON ساده (بدون گاوصندوق)</span>
              </button>
            </div>

            {exportEncrypted ? (
              <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-200">
                    رمز عبور قفل فایل بکاپ (حداقل ۶ کاراکتر)
                  </label>
                  <div className="flex items-center gap-1.5">
                    {exportPassword && (
                      <button
                        type="button"
                        onClick={() => void handleCopyExportPassword()}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700 cursor-pointer"
                      >
                        {copiedGeneratedPass ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span>کپی شد</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>کپی رمز</span>
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleGenerateExportPassword}
                      className="inline-flex items-center gap-1 rounded-md border border-teal-500/35 bg-teal-500/10 px-2 py-1 text-[11px] font-medium text-teal-300 hover:bg-teal-500/20 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>پیشنهاد رمز قوی</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="relative">
                    <input
                      type={showExportPassword ? 'text' : 'password'}
                      value={exportPassword}
                      onChange={(e) => setExportPassword(e.target.value)}
                      placeholder="رمز عبور بکاپ..."
                      dir="ltr"
                      autoComplete="new-password"
                      className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowExportPassword((prev) => !prev)}
                      aria-label={showExportPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      {showExportPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <input
                    type={showExportPassword ? 'text' : 'password'}
                    value={exportPasswordConfirm}
                    onChange={(e) => setExportPasswordConfirm(e.target.value)}
                    placeholder="تکرار رمز عبور..."
                    dir="ltr"
                    autoComplete="new-password"
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
                  />
                </div>

                {exportPassword.length > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">قدرت رمز فایل پشتیبان:</span>
                      <span className="font-medium text-slate-200">
                        {exportStrength.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1 h-1.5">
                      {[1, 2, 3, 4].map((lvl) => (
                        <div
                          key={lvl}
                          className={`rounded-full ${
                            exportStrength.score >= lvl
                              ? getStrengthColor(exportStrength.score)
                              : 'bg-slate-800'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={exportIncludeVault}
                      onChange={(e) => setExportIncludeVault(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-teal-500 focus:ring-teal-500/40"
                    />
                    <span>گنجاندن اطلاعات گاوصندوق رمزها (Vault)</span>
                  </label>

                  {hasVaultData && exportIncludeVault && vaultStatus && (
                    vaultStatus.unlocked ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                        <LockOpen className="w-3.5 h-3.5" />
                        گاوصندوق باز است
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setVaultUnlockError(null);
                          setVaultUnlockInput('');
                          setVaultUnlockOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>باز کردن قفل گاوصندوق</span>
                      </button>
                    )
                  )}
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  این رمز در سرور ذخیره نمی‌شود؛ پس از دانلود با پسوند{' '}
                  <span className="font-mono text-slate-300" dir="ltr">
                    .hybackup
                  </span>{' '}
                  در جای امن نگهداری کنید تا هنگام بازیابی قابل رمزگشایی باشد.
                </p>
              </div>
            ) : (
              <div className="space-y-3 rounded-lg border border-amber-800/50 bg-amber-950/25 p-3.5 text-xs text-amber-200 leading-relaxed">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    فایل بکاپ ساده با فرمت{' '}
                    <span className="font-mono" dir="ltr">
                      .json
                    </span>{' '}
                    بدون رمز عبور ساخته می‌شود و برای محافظت از اطلاعات محرمانه،{' '}
                    <strong className="font-semibold text-amber-100">
                      رکوردهای گاوصندوق رمزها در این حالت خروجی گرفته نمی‌شوند.
                    </strong>
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleDownloadBackup()}
            disabled={downloading}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {exportEncrypted ? (
              <Lock className="w-4 h-4 shrink-0" />
            ) : (
              <Download className="w-4 h-4 shrink-0" />
            )}
            <span>
              {downloading
                ? 'در حال رمزنگاری و آماده‌سازی بکاپ...'
                : exportEncrypted
                ? 'دانلود فایل بکاپ رمزنگاری‌شده'
                : 'دانلود فایل بکاپ JSON ساده'}
            </span>
          </button>
        </div>

        {/* Restore Backup */}
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-slate-100">
              <RotateCcw className="w-4 h-4 text-amber-400" />
              <h2 className="text-base font-bold">بازگردانی و اعمال فایل بکاپ</h2>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              فایل بکاپ رمزنگاری‌شده (
              <span className="font-mono text-slate-200" dir="ltr">
                .hybackup
              </span>
              ) یا ساده (
              <span className="font-mono text-slate-200" dir="ltr">
                .json
              </span>
              ) را انتخاب کنید تا ابتدا رمزگشایی و بررسی شود.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".hybackup,.json,application/json"
              onChange={handleFileInputChange}
              className="hidden"
            />

            {!pendingFile ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`rounded-lg border border-dashed p-6 text-center transition-colors ${
                  dragActive
                    ? 'border-teal-400 bg-teal-950/30'
                    : 'border-slate-700 bg-slate-950/50'
                }`}
              >
                <FileUp className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                <p className="text-xs sm:text-sm text-slate-300 mb-3">
                  فایل بکاپ را اینجا رها کنید یا از دستگاه خود انتخاب نمایید
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs sm:text-sm font-medium text-slate-100 hover:bg-slate-700 cursor-pointer"
                >
                  <FileUp className="w-4 h-4" />
                  <span>انتخاب فایل بکاپ</span>
                </button>
              </div>
            ) : pendingFile.kind === 'encrypted_locked' ? (
              <form
                onSubmit={handleDecryptAndPreview}
                className="rounded-lg border border-teal-500/40 bg-slate-950/80 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md border border-teal-500/35 bg-teal-500/15 px-2 py-0.5 text-[11px] font-medium text-teal-300">
                        <Lock className="w-3 h-3" />
                        فایل بکاپ رمزنگاری‌شده
                      </span>
                      {pendingFile.includesVault && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                          <ShieldCheck className="w-3 h-3" />
                          شامل گاوصندوق
                        </span>
                      )}
                    </div>
                    <div
                      className="text-sm font-semibold text-slate-100 truncate mt-1.5"
                      dir="ltr"
                    >
                      {pendingFile.fileName}
                    </div>
                    <div className="text-xs text-slate-400 tabular-nums mt-0.5">
                      {pendingFile.exportedAt
                        ? `تاریخ بکاپ: ${formatJalaliDateTime(pendingFile.exportedAt)} · `
                        : ''}
                      حجم:{' '}
                      {formatNumberFa(
                        Math.max(1, Math.round(pendingFile.fileSizeBytes / 1024))
                      )}{' '}
                      کیلوبایت
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingFile(null);
                      setRestorePassword('');
                      setRestoreDecryptError(null);
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                    title="لغو فایل انتخاب‌شده"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <label className="block text-xs text-slate-300">
                    برای رمزگشایی و مشاهده محتوای این بکاپ، رمز عبور آن را وارد کنید:
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showRestorePassword ? 'text' : 'password'}
                        value={restorePassword}
                        onChange={(e) => {
                          setRestorePassword(e.target.value);
                          setRestoreDecryptError(null);
                        }}
                        placeholder="رمز عبور فایل بکاپ..."
                        dir="ltr"
                        className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRestorePassword((prev) => !prev)}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                        aria-label="نمایش یا مخفی کردن رمز"
                      >
                        {showRestorePassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={decryptingPreview}
                      className="min-h-[42px] px-4 py-2 rounded-lg bg-teal-600 text-xs sm:text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Unlock className="w-4 h-4" />
                      <span>
                        {decryptingPreview ? 'در حال رمزگشایی...' : 'رمزگشایی و بررسی'}
                      </span>
                    </button>
                  </div>
                  {restoreDecryptError && (
                    <div className="text-xs text-rose-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                      <span>{restoreDecryptError}</span>
                    </div>
                  )}
                </div>
              </form>
            ) : (
              <div className="rounded-lg border border-slate-700 bg-slate-950/70 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      {pendingFile.kind === 'encrypted_unlocked' && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          <LockOpen className="w-3 h-3" />
                          رمزگشایی و تایید شد
                        </span>
                      )}
                      {pendingFile.includesVault && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                          <ShieldCheck className="w-3 h-3" />
                          شامل گاوصندوق رمزها
                        </span>
                      )}
                    </div>
                    <div
                      className="text-sm font-semibold text-slate-100 truncate"
                      dir="ltr"
                    >
                      {pendingFile.fileName}
                    </div>
                    <div className="text-xs text-slate-400 tabular-nums mt-0.5">
                      تاریخ بکاپ:{' '}
                      {pendingFile.exportedAt
                        ? formatJalaliDateTime(pendingFile.exportedAt)
                        : 'نامشخص'}{' '}
                      · حجم:{' '}
                      {formatNumberFa(
                        Math.max(1, Math.round(pendingFile.fileSizeBytes / 1024))
                      )}{' '}
                      کیلوبایت
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingFile(null);
                      setRestorePassword('');
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                    title="لغو فایل انتخاب‌شده"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 text-xs pt-2 border-t border-slate-800 tabular-nums">
                  {STAT_DISPLAY_GROUPS.map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 text-slate-300"
                    >
                      <span className="text-slate-400 truncate">{item.label}:</span>
                      <span className="font-semibold text-slate-100">
                        {formatNumberFa(item.getValue(pendingFile.counts))}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="rounded-md border border-amber-800/60 bg-amber-950/40 px-3 py-2 text-xs text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                  <span>
                    پیش از جایگزینی داده‌ها، یک اسنپ‌شات ایمنی خودکار از وضعیت فعلی ذخیره می‌شود.
                    {!pendingFile.includesVault &&
                      ' (چون این فایل فاقد گاوصندوق است، رمزهای فعلی گاوصندوق دست‌نخورده باقی می‌مانند.)'}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {pendingFile && pendingFile.kind !== 'encrypted_locked' ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleApplyRestore()}
                  disabled={restoring}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-amber-500 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>
                    {restoring ? 'در حال بازگردانی...' : 'اعمال و بازگردانی بکاپ'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingFile(null);
                    setRestorePassword('');
                  }}
                  disabled={restoring}
                  className="min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  لغو
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-100 hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <FileUp className="w-4 h-4 shrink-0" />
                <span>
                  {pendingFile?.kind === 'encrypted_locked'
                    ? 'انتخاب فایل دیگر'
                    : 'انتخاب و اعمال فایل بکاپ'}
                </span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Periodic Auto-Backup & Version Retention */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CalendarClock className="w-5 h-5 text-teal-400" />
              <h2 className="text-base font-bold text-slate-100">
                بکاپ خودکار دوره‌ای و نگهداری چند نسخه آخر
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                  autoOverview?.config.enabled
                    ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
              >
                {autoOverview?.config.enabled ? 'فعال' : 'غیرفعال'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-400">
              نسخه‌های پشتیبان دوره‌ای به‌صورت خودکار با رمزنگاری AES-256-GCM در سرور ذخیره شده و نسخه‌های قدیمی‌تر از سقف انتخابی پاک می‌شوند.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleCreateSnapshotNow()}
            disabled={creatingSnapshot}
            className="min-h-[42px] px-4 py-2 rounded-lg border border-teal-500/40 bg-teal-500/10 text-xs sm:text-sm font-medium text-teal-200 hover:bg-teal-500/20 disabled:opacity-60 inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <History className="w-4 h-4" />
            <span>
              {creatingSnapshot
                ? 'در حال ذخیره اسنپ‌شات...'
                : 'گرفتن بکاپ فوری در تاریخچه'}
            </span>
          </button>
        </div>

        {/* Auto-backup configuration form */}
        <form
          onSubmit={handleSaveAutoConfig}
          className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end"
        >
          <div className="space-y-1.5">
            <span className="block text-xs text-slate-400">وضعیت زمان‌بندی</span>
            <label className="min-h-[42px] rounded-lg border border-slate-700/80 bg-slate-900 px-3 py-2 flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-xs sm:text-sm text-slate-200">
                بکاپ خودکار فعال باشد
              </span>
              <input
                type="checkbox"
                checked={autoEnabled}
                onChange={(e) => setAutoEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 bg-slate-800 text-teal-500 focus:ring-teal-500/40"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="auto-backup-freq"
              className="block text-xs text-slate-400"
            >
              دوره زمانی تهیه بکاپ
            </label>
            <select
              id="auto-backup-freq"
              value={autoFrequency}
              onChange={(e) =>
                setAutoFrequency(e.target.value as AutoBackupFrequency)
              }
              className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-100 focus:border-teal-500 focus:outline-none"
            >
              {FREQUENCY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="auto-backup-retention"
              className="block text-xs text-slate-400"
            >
              تعداد نسخه‌های نگهداری‌شده
            </label>
            <select
              id="auto-backup-retention"
              value={autoRetention}
              onChange={(e) => setAutoRetention(Number(e.target.value))}
              className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-100 focus:border-teal-500 focus:outline-none tabular-nums"
            >
              {RETENTION_OPTIONS.map((count) => (
                <option key={count} value={count}>
                  نگهداری {formatNumberFa(count)} نسخه آخر
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs text-slate-400">پوشش گاوصندوق رمزها</span>
            <label className="min-h-[42px] rounded-lg border border-slate-700/80 bg-slate-900 px-3 py-2 flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-xs sm:text-sm text-slate-200">
                شامل گاوصندوق (رمزنگاری‌شده)
              </span>
              <input
                type="checkbox"
                checked={autoIncludeVault}
                onChange={(e) => setAutoIncludeVault(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 bg-slate-800 text-teal-500 focus:ring-teal-500/40"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={savingAutoConfig}
            className="min-h-[42px] w-full rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 px-4 py-2 text-xs sm:text-sm font-medium text-slate-100 disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4 text-teal-400" />
            <span>{savingAutoConfig ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}</span>
          </button>
        </form>

        {/* Auto-backup status meta */}
        {autoOverview && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400 px-1 tabular-nums">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <span>
                آخرین بکاپ خودکار:{' '}
                <strong className="text-slate-200 font-medium">
                  {autoOverview.config.last_backup_at
                    ? formatJalaliDateTime(autoOverview.config.last_backup_at)
                    : 'هنوز ثبت نشده'}
                </strong>
              </span>
              <span>
                تعداد نسخه‌های ذخیره‌شده:{' '}
                <strong className="text-slate-200 font-medium">
                  {formatNumberFa(autoOverview.snapshots.length)} از{' '}
                  {formatNumberFa(autoOverview.config.retention_count)} نسخه
                </strong>
              </span>
              <span>
                حجم کل آرشیو:{' '}
                <strong className="text-slate-200 font-medium">
                  {formatNumberFa(
                    Math.max(
                      autoOverview.snapshots.length > 0 ? 1 : 0,
                      Math.round(autoOverview.total_storage_bytes / 1024)
                    )
                  )}{' '}
                  کیلوبایت
                </strong>
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-emerald-300/90">
              <ShieldCheck className="w-3.5 h-3.5" />
              تمام نسخه‌های سرور به صورت رمزنگاری‌شده نگهداری می‌شوند
            </span>
          </div>
        )}

        {/* Snapshots History */}
        {!autoOverview || autoOverview.snapshots.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/40 p-6 text-center text-xs sm:text-sm text-slate-400">
            هنوز نسخه پشتیبانی در تاریخچه ذخیره نشده است. با زدن دکمه «گرفتن بکاپ فوری» یا فعال بودن زمان‌بندی دوره‌ای، آخرین نسخه‌ها اینجا نگهداری می‌شوند.
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-right text-sm">
                <thead className="bg-slate-950/80 text-xs text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4 font-medium">نوع بکاپ</th>
                    <th className="py-3 px-4 font-medium">زمان ذخیره</th>
                    <th className="py-3 px-4 font-medium">تعداد رکورد</th>
                    <th className="py-3 px-4 font-medium">امنیت و حجم</th>
                    <th className="py-3 px-4 font-medium text-left">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 bg-slate-900">
                  {autoOverview.snapshots.map((snap) => {
                    const badge = getTriggerBadge(snap.trigger_type);
                    const isBusy = busySnapshotId === snap.id;
                    return (
                      <tr key={snap.id} className="hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <div className="flex flex-col gap-1">
                            <span
                              className={`inline-flex w-fit items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                            {snap.notes && (
                              <span className="text-xs text-slate-400 truncate max-w-[240px]">
                                {snap.notes}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-200 tabular-nums whitespace-nowrap">
                          {formatJalaliDateTime(snap.created_at)}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold text-slate-200 tabular-nums">
                          {formatNumberFa(snap.total_records)} رکورد
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-300">
                              <Lock className="w-3 h-3" />
                              AES-256
                            </span>
                            {snap.includes_vault && (
                              <span className="inline-flex items-center gap-1 rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-sky-300">
                                <ShieldCheck className="w-3 h-3" />
                                گاوصندوق
                              </span>
                            )}
                            <span className="text-slate-400">
                              {formatNumberFa(
                                Math.max(1, Math.round(snap.size_bytes / 1024))
                              )}{' '}
                              KB
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSnapshotDownloadTarget(snap);
                                setSnapshotDownloadPass('');
                                setSnapshotDownloadIncludeVault(snap.includes_vault);
                                setShowSnapshotDownloadPass(false);
                              }}
                              disabled={isBusy}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5 text-teal-400" />
                              <span>دانلود قفل‌دار</span>
                            </button>

                            {confirmRestoreId === snap.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleRestoreSnapshot(snap.id)}
                                  disabled={isBusy}
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-medium text-white cursor-pointer"
                                >
                                  {isBusy ? 'در حال بازیابی...' : 'تایید بازیابی'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRestoreId(null)}
                                  className="px-2 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                                >
                                  انصراف
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  setConfirmRestoreId(snap.id);
                                }}
                                disabled={isBusy}
                                className="px-2.5 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-xs text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>بازیابی</span>
                              </button>
                            )}

                            {confirmDeleteId === snap.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteSnapshot(snap.id)}
                                  disabled={isBusy}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white cursor-pointer"
                                >
                                  حذف
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                                >
                                  لغو
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmRestoreId(null);
                                  setConfirmDeleteId(snap.id);
                                }}
                                disabled={isBusy}
                                aria-label="حذف نسخه"
                                className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:border-rose-800/60 hover:bg-rose-950/40 hover:text-rose-300 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked snapshot cards */}
            <div className="md:hidden space-y-3">
              {autoOverview.snapshots.map((snap) => {
                const badge = getTriggerBadge(snap.trigger_type);
                const isBusy = busySnapshotId === snap.id;
                return (
                  <div
                    key={snap.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <div className="text-xs text-slate-200 tabular-nums">
                          {formatJalaliDateTime(snap.created_at)}
                        </div>
                      </div>
                      <div className="text-left text-xs tabular-nums">
                        <div className="font-semibold text-slate-100">
                          {formatNumberFa(snap.total_records)} رکورد
                        </div>
                        <div className="text-slate-400">
                          {formatNumberFa(
                            Math.max(1, Math.round(snap.size_bytes / 1024))
                          )}{' '}
                          KB
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-300">
                        <Lock className="w-3 h-3" />
                        رمزنگاری‌شده در سرور
                      </span>
                      {snap.includes_vault && (
                        <span className="inline-flex items-center gap-1 rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-sky-300">
                          <ShieldCheck className="w-3 h-3" />
                          شامل گاوصندوق
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => {
                          setSnapshotDownloadTarget(snap);
                          setSnapshotDownloadPass('');
                          setSnapshotDownloadIncludeVault(snap.includes_vault);
                          setShowSnapshotDownloadPass(false);
                        }}
                        disabled={isBusy}
                        className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-xs text-slate-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-teal-400" />
                        <span>دانلود</span>
                      </button>

                      {confirmRestoreId === snap.id ? (
                        <button
                          type="button"
                          onClick={() => void handleRestoreSnapshot(snap.id)}
                          disabled={isBusy}
                          className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-600 text-xs font-medium text-white cursor-pointer"
                        >
                          {isBusy ? '...' : 'تایید بازیابی'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            setConfirmRestoreId(snap.id);
                          }}
                          disabled={isBusy}
                          className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 text-xs text-amber-300 inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>بازیابی</span>
                        </button>
                      )}

                      {confirmDeleteId === snap.id ? (
                        <button
                          type="button"
                          onClick={() => void handleDeleteSnapshot(snap.id)}
                          disabled={isBusy}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg bg-rose-600 text-xs font-medium text-white cursor-pointer"
                        >
                          تایید حذف
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmRestoreId(null);
                            setConfirmDeleteId(snap.id);
                          }}
                          disabled={isBusy}
                          aria-label="حذف"
                          className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-800 text-slate-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Modal: Encrypted Download of Auto-Backup Snapshot */}
      {snapshotDownloadTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-slate-100">
                <Lock className="w-4 h-4 text-teal-400" />
                <h3 className="text-base font-bold">
                  دانلود رمزنگاری‌شده نسخه پشتیبان
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSnapshotDownloadTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed tabular-nums">
              نسخه تاریخ{' '}
              <span className="text-slate-200 font-medium">
                {formatJalaliDateTime(snapshotDownloadTarget.created_at)}
              </span>{' '}
              با رمز عبور دلخواه شما قفل شده و با فرمت{' '}
              <span className="font-mono text-slate-300" dir="ltr">
                .hybackup
              </span>{' '}
              دانلود می‌شود.
            </p>

            <form onSubmit={handleDownloadSnapshot} className="space-y-3.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-300">
                    رمز عبور فایل (حداقل ۶ کاراکتر)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setSnapshotDownloadPass(generateStrongPassword(16));
                      setShowSnapshotDownloadPass(true);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-teal-300 hover:text-teal-200 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>تولید رمز قوی</span>
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showSnapshotDownloadPass ? 'text' : 'password'}
                    value={snapshotDownloadPass}
                    onChange={(e) => setSnapshotDownloadPass(e.target.value)}
                    placeholder="رمز عبور قفل فایل..."
                    dir="ltr"
                    required
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSnapshotDownloadPass((p) => !p)}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showSnapshotDownloadPass ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {snapshotDownloadPass.length > 0 && (
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>قدرت رمز:</span>
                    <span className="text-slate-200">
                      {snapshotDownloadStrength.label}
                    </span>
                  </div>
                )}
              </div>

              {snapshotDownloadTarget.includes_vault && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={snapshotDownloadIncludeVault}
                    onChange={(e) =>
                      setSnapshotDownloadIncludeVault(e.target.checked)
                    }
                    className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-teal-500"
                  />
                  <span>شامل رکوردهای گاوصندوق رمزها باشد</span>
                </label>
              )}

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={downloadingSnapshot}
                  className="flex-1 min-h-[42px] rounded-lg bg-teal-600 hover:bg-teal-500 text-sm font-medium text-white disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {downloadingSnapshot
                      ? 'در حال رمزنگاری...'
                      : 'رمزنگاری و دانلود'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSnapshotDownloadTarget(null)}
                  className="min-h-[42px] px-4 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  انصراف
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Inline Vault Unlock for Exporting Vault Secrets */}
      {vaultUnlockOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-slate-100">
                <ShieldCheck className="w-5 h-5 text-teal-400" />
                <h3 className="text-base font-bold">
                  تایید دسترسی به گاوصندوق رمزها
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setVaultUnlockOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              برای گنجاندن رمزهای محرمانه گاوصندوق در فایل خروجی، لطفاً هویت خود را تایید کنید (باز شدن ۵ دقیقه‌ای گاوصندوق).
            </p>

            {vaultStatus?.totp_enabled && (
              <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-slate-950 border border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setVaultUnlockMethod('totp');
                    setVaultUnlockInput('');
                    setVaultUnlockError(null);
                  }}
                  className={`py-2 rounded-md text-xs font-medium cursor-pointer ${
                    vaultUnlockMethod === 'totp'
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  کد Authenticator
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVaultUnlockMethod('password');
                    setVaultUnlockInput('');
                    setVaultUnlockError(null);
                  }}
                  className={`py-2 rounded-md text-xs font-medium cursor-pointer ${
                    vaultUnlockMethod === 'password'
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  رمز ورود حساب
                </button>
              </div>
            )}

            <form onSubmit={handleUnlockVault} className="space-y-3">
              <input
                type={vaultUnlockMethod === 'totp' ? 'text' : 'password'}
                value={vaultUnlockInput}
                onChange={(e) => setVaultUnlockInput(e.target.value)}
                placeholder={
                  vaultUnlockMethod === 'totp'
                    ? 'کد ۶ رقمی Authenticator...'
                    : 'رمز عبور حساب کاربری...'
                }
                dir="ltr"
                autoFocus
                className="w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
              />

              {vaultUnlockError && (
                <div className="text-xs text-rose-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>{vaultUnlockError}</span>
                </div>
              )}

              <div className="flex items-center gap-2.5">
                <button
                  type="submit"
                  disabled={vaultUnlocking}
                  className="flex-1 min-h-[42px] rounded-lg bg-teal-600 hover:bg-teal-500 text-sm font-medium text-white disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Unlock className="w-4 h-4" />
                  <span>{vaultUnlocking ? 'در حال بررسی...' : 'تایید و باز کردن'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVaultUnlockOpen(false)}
                  className="min-h-[42px] px-4 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  انصراف
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
