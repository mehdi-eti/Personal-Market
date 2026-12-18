'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import {
  autoMapVaultHeaders,
  buildVaultImportPreview,
  downloadVaultExcelTemplate,
  parseVaultSpreadsheetFile,
  VAULT_IMPORT_FIELD_OPTIONS,
  type ParsedSpreadsheet,
  type VaultImportFieldKey,
} from '@/features/vault/vault-excel';
import {
  getVaultCategoryLabel,
  maskCardPreview,
} from '@/features/vault/vault-utils';
import { redirectIfUnauthorized } from '@/lib/client-api';
import type { VaultEntry } from '@/types/vault';

interface VaultImportModalProps {
  open: boolean;
  onClose: () => void;
  onVaultLocked: () => void;
  onImported: (result: {
    entries: VaultEntry[];
    importedCount: number;
    skippedCount: number;
    expiresAt?: number;
  }) => void;
}

export default function VaultImportModal({
  open,
  onClose,
  onVaultLocked,
  onImported,
}: VaultImportModalProps) {
  if (!open) return null;

  return (
    <VaultImportModalDialog
      onClose={onClose}
      onVaultLocked={onVaultLocked}
      onImported={onImported}
    />
  );
}

function VaultImportModalDialog({
  onClose,
  onVaultLocked,
  onImported,
}: Omit<VaultImportModalProps, 'open'>) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedSpreadsheet | null>(null);
  const [mapping, setMapping] = useState<VaultImportFieldKey[]>([]);
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  const [parsing, setParsing] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const previewRows = useMemo(() => {
    if (!parsed) return [];
    return buildVaultImportPreview(parsed.rows, mapping);
  }, [parsed, mapping]);

  const validRows = useMemo(
    () => previewRows.filter((r) => !r.error),
    [previewRows]
  );
  const invalidCount = previewRows.length - validRows.length;
  const hasTitleMapped = mapping.includes('title');
  const mappedColumnsCount = mapping.filter((m) => m !== 'ignore').length;

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setParsing(true);
    try {
      const result = await parseVaultSpreadsheetFile(file);
      setFileName(file.name);
      setParsed(result);
      setMapping(autoMapVaultHeaders(result.headers));
    } catch (err) {
      setParsed(null);
      setFileName(null);
      setMapping([]);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'خواندن فایل اکسل با خطا مواجه شد.'
      );
    } finally {
      setParsing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDownloadTemplate = async () => {
    if (downloadingTemplate) return;
    setDownloadingTemplate(true);
    setErrorMsg(null);
    try {
      await downloadVaultExcelTemplate();
    } catch {
      setErrorMsg('خطا در ساخت فایل نمونه اکسل.');
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleMappingChange = (colIndex: number, nextKey: VaultImportFieldKey) => {
    setMapping((prev) =>
      prev.map((current, idx) => {
        if (idx === colIndex) return nextKey;
        if (nextKey !== 'ignore' && current === nextKey) return 'ignore';
        return current;
      })
    );
  };

  const handleImportSubmit = async () => {
    if (importing || validRows.length === 0) return;
    setImporting(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/vault/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entries: validRows.map((r) => r.entry),
          skip_duplicates: skipDuplicates,
        }),
      });

      if (redirectIfUnauthorized(res, router)) {
        return;
      }
      if (res.status === 423) {
        onVaultLocked();
        return;
      }

      const data = (await res.json()) as {
        imported_count?: number;
        skipped_count?: number;
        entries?: VaultEntry[];
        expires_at?: number;
        error?: string;
      };

      if (!res.ok || !data.entries) {
        setErrorMsg(data.error || 'ورود گروهی اطلاعات به گاوصندوق ناموفق بود.');
        return;
      }

      onImported({
        entries: data.entries,
        importedCount: data.imported_count ?? validRows.length,
        skippedCount: data.skipped_count ?? 0,
        expiresAt: data.expires_at,
      });
    } catch {
      setErrorMsg('خطا در برقراری ارتباط با سرور هنگام ورود اطلاعات.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ورود رمزها و کارت‌ها از فایل اکسل"
    >
      <div className="w-full max-w-5xl rounded-2xl border border-slate-700/90 bg-slate-900 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-100">
                ورود گروهی رمزها، کارت‌ها و کدهای ریکاوری از اکسل
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                فایل نمونه دارای سرتیترهای فارسی، ۴ نمونه آماده و برگه «راهنمای پر کردن» است
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* File Upload & Template Actions */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs sm:text-sm font-semibold text-slate-100">
                {fileName ? `فایل انتخاب‌شده: ${fileName}` : 'انتخاب فایل اکسل (.xlsx یا .csv)'}
              </div>
              <p className="text-[11px] text-slate-400 leading-5">
                حداکثر ۵۰۰ ردیف تا ۵ مگابایت · تمامی اطلاعات پس از ورود به صورت رمزنگاری و هش‌شده در دیتابیس ذخیره می‌شوند
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                disabled={downloadingTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                <span>
                  {downloadingTemplate ? 'در حال ساخت...' : 'دانلود فایل نمونه استاندارد'}
                </span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  void handleFileChange(file);
                }}
                className="hidden"
                id="vault-excel-file-input"
              />
              <label
                htmlFor="vault-excel-file-input"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>{parsing ? 'در حال خواندن...' : fileName ? 'تغییر فایل' : 'انتخاب فایل اکسل'}</span>
              </label>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-800/70 bg-rose-950/45 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {parsed && (
            <>
              {/* Column Mapping Controls */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-200 tabular-nums">
                    تطبیق ستون‌های فایل اکسل ({mappedColumnsCount} از {parsed.headers.length} ستون متصل شده)
                  </div>
                  {!hasTitleMapped && (
                    <span className="text-[11px] text-amber-300">
                      حداقل یکی از ستون‌ها باید به «عنوان رکورد» متصل شود
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {parsed.headers.map((header, colIdx) => {
                    const currentField = mapping[colIdx] ?? 'ignore';
                    const isMapped = currentField !== 'ignore';
                    return (
                      <div
                        key={`${colIdx}-${header}`}
                        className={`rounded-lg border p-2.5 space-y-1.5 ${
                          isMapped
                            ? 'border-teal-500/35 bg-slate-950/85'
                            : 'border-slate-800 bg-slate-950/50'
                        }`}
                      >
                        <div
                          className="text-[11px] font-medium text-slate-400 truncate"
                          title={header}
                        >
                          ستون اکسل: <span className="text-slate-100">{header}</span>
                        </div>
                        <select
                          aria-label={`تطبیق ستون ${header}`}
                          value={currentField}
                          onChange={(e) =>
                            handleMappingChange(
                              colIdx,
                              e.target.value as VaultImportFieldKey
                            )
                          }
                          className="w-full min-h-[36px] rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                        >
                          {VAULT_IMPORT_FIELD_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Preview Summary & Options */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{validRows.length} ردیف معتبر آماده ثبت</span>
                  </span>
                  {invalidCount > 0 && (
                    <>
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-amber-300">
                        {invalidCount} ردیف بدون عنوان (نادیده گرفته می‌شود)
                      </span>
                    </>
                  )}
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-950 text-teal-500 focus:ring-teal-500"
                  />
                  <span>رد کردن موارد تکراری موجود در گاوصندوق (بر اساس هش)</span>
                </label>
              </div>

              {/* Preview Table */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-900/95 text-slate-400 border-b border-slate-800 sticky top-0">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">ردیف</th>
                      <th className="px-3 py-2.5 font-medium">عنوان</th>
                      <th className="px-3 py-2.5 font-medium">مدل / دسته‌بندی</th>
                      <th className="px-3 py-2.5 font-medium">بانک / سرویس</th>
                      <th className="px-3 py-2.5 font-medium">نام کاربری / کارت</th>
                      <th className="px-3 py-2.5 font-medium">اطلاعات محرمانه</th>
                      <th className="px-3 py-2.5 font-medium">وضعیت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {previewRows.map((row) => {
                      const secretParts: string[] = [];
                      if (row.entry.secret_password) secretParts.push('رمز عبور');
                      if (row.entry.pin_code) secretParts.push('پین');
                      if (row.entry.cvv2) secretParts.push('CVV2');
                      if (row.entry.recovery_codes) {
                        const codeCount = row.entry.recovery_codes
                          .split('\n')
                          .filter(Boolean).length;
                        secretParts.push(`${codeCount} کد ریکاوری`);
                      }

                      return (
                        <tr
                          key={row.rowNumber}
                          className={
                            row.error
                              ? 'bg-rose-950/20 text-slate-400'
                              : 'hover:bg-slate-900/50 text-slate-200'
                          }
                        >
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-400">
                            {row.rowNumber}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-100 max-w-[170px] truncate">
                            {row.entry.title || '—'}
                          </td>
                          <td className="px-3 py-2 text-slate-300 whitespace-nowrap">
                            {getVaultCategoryLabel(row.entry.category)}
                          </td>
                          <td className="px-3 py-2 text-slate-300 max-w-[130px] truncate">
                            {row.entry.service_name || '—'}
                          </td>
                          <td
                            dir="ltr"
                            className="px-3 py-2 font-mono tabular-nums text-slate-300 text-left max-w-[160px] truncate"
                          >
                            {row.entry.username ||
                              (row.entry.card_number
                                ? maskCardPreview(row.entry.card_number)
                                : row.entry.backup_contact || '—')}
                          </td>
                          <td className="px-3 py-2 text-slate-300 tabular-nums whitespace-nowrap">
                            {secretParts.length > 0 ? secretParts.join(' · ') : '—'}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {row.error ? (
                              <span className="text-rose-300">{row.error}</span>
                            ) : row.warning ? (
                              <span className="text-amber-300">{row.warning}</span>
                            ) : (
                              <span className="text-emerald-300">آماده ثبت</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/60 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-700 text-xs sm:text-sm font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            بستن
          </button>
          <button
            type="button"
            disabled={importing || validRows.length === 0}
            onClick={handleImportSubmit}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-xs sm:text-sm font-semibold text-white hover:bg-teal-500 disabled:opacity-50 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>
              {importing
                ? 'در حال رمزنگاری و ثبت...'
                : `ورود ${validRows.length} رکورد به گاوصندوق`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
