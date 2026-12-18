'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  UserCheck,
  X,
} from 'lucide-react';
import { redirectIfUnauthorized } from '@/lib/client-api';
import TotpQrCode from '@/features/auth/TotpQrCode';
import {
  evaluatePasswordStrength,
  generateStrongPassword,
} from '@/features/vault/vault-utils';

interface AccountSecurityModalProps {
  open: boolean;
  onClose: () => void;
}

type ModalTab = 'credentials' | 'authenticator';

export default function AccountSecurityModal({
  open,
  onClose,
}: AccountSecurityModalProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<ModalTab>('credentials');

  // Password & username update state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);

  // Server security & TOTP status
  const [hasPersistentSecret, setHasPersistentSecret] = useState<boolean | null>(
    null
  );
  const [totpEnabled, setTotpEnabled] = useState<boolean | null>(null);

  // Authenticator setup / re-register state
  const [setupSecret, setSetupSecret] = useState<string | null>(null);
  const [setupUri, setSetupUri] = useState<string | null>(null);
  const [setupCode, setSetupCode] = useState('');
  const [loadingSetupQr, setLoadingSetupQr] = useState(false);

  // Authenticator disable state
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const resetMessages = () => {
    setError(null);
    setSuccessMsg(null);
  };

  const handleClose = () => {
    resetMessages();
    setSetupSecret(null);
    setSetupUri(null);
    setSetupCode('');
    setShowDisableForm(false);
    setDisablePassword('');
    setDisableCode('');
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    fetch('/api/auth/me', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          authenticated?: boolean;
          totp_enabled?: boolean;
          has_persistent_session_secret?: boolean;
        };
      })
      .then((json) => {
        if (cancelled || !json) return;
        if (typeof json.has_persistent_session_secret === 'boolean') {
          setHasPersistentSecret(json.has_persistent_session_secret);
        }
        if (typeof json.totp_enabled === 'boolean') {
          setTotpEnabled(json.totp_enabled);
        }
      })
      .catch(() => {
        // Ignore silent status check error
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setError(null);
        setSuccessMsg(null);
        onClose();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    resetMessages();

    try {
      const res = await fetch('/api/auth/setup-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          current_password: currentPassword,
          new_username: newUsername.trim(),
          new_password: newPassword,
          confirm_password: confirmPassword,
        }),
      });

      if (redirectIfUnauthorized(res, router)) {
        return;
      }

      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        setError(json.error || 'تغییر نام کاربری و رمز عبور انجام نشد.');
        return;
      }

      setCurrentPassword('');
      setNewUsername('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg(
        'نام کاربری و رمز عبور جدید با موفقیت ثبت شد و نشست فعلی به‌روزرسانی گردید.'
      );
      router.refresh();
    } catch {
      setError('خطا در ارتباط با سرور هنگام تغییر اطلاعات ورود.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartTotpSetup = async () => {
    if (loadingSetupQr || submitting) return;
    resetMessages();
    setShowDisableForm(false);
    setLoadingSetupQr(true);

    try {
      const res = await fetch('/api/auth/totp/setup', { method: 'POST' });
      if (redirectIfUnauthorized(res, router)) {
        return;
      }
      const json = (await res.json()) as {
        secret?: string;
        otpauth_uri?: string;
        error?: string;
      };
      if (!res.ok || !json.secret || !json.otpauth_uri) {
        setError(json.error || 'تولید کد راه‌اندازی Authenticator انجام نشد.');
        return;
      }
      setSetupSecret(json.secret);
      setSetupUri(json.otpauth_uri);
      setSetupCode('');
    } catch {
      setError('خطا در ارتباط با سرور برای تولید کلید Authenticator.');
    } finally {
      setLoadingSetupQr(false);
    }
  };

  const handleVerifyTotpSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    resetMessages();

    try {
      const res = await fetch('/api/auth/totp/verify-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: setupCode }),
      });

      if (redirectIfUnauthorized(res, router)) {
        return;
      }

      const json = (await res.json()) as {
        success?: boolean;
        totp_enabled?: boolean;
        error?: string;
      };
      if (!res.ok || !json.success) {
        setError(json.error || 'کد ۶ رقمی تایید نشد.');
        return;
      }

      setTotpEnabled(true);
      setSetupSecret(null);
      setSetupUri(null);
      setSetupCode('');
      setSuccessMsg(
        'برنامه Authenticator با موفقیت ثبت و فعال شد. در ورودهای بعدی پس از رمز عبور، کد ۶ رقمی نیز دریافت می‌شود.'
      );
      router.refresh();
    } catch {
      setError('خطا در ارتباط با سرور هنگام تایید Authenticator.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisableTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    resetMessages();

    try {
      const res = await fetch('/api/auth/totp/disable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          current_password: disablePassword,
          code: disableCode,
        }),
      });

      if (redirectIfUnauthorized(res, router)) {
        return;
      }

      const json = (await res.json()) as {
        success?: boolean;
        totp_enabled?: boolean;
        error?: string;
      };
      if (!res.ok || !json.success) {
        setError(json.error || 'غیرفعال‌سازی Authenticator انجام نشد.');
        return;
      }

      setTotpEnabled(false);
      setShowDisableForm(false);
      setDisablePassword('');
      setDisableCode('');
      setSuccessMsg('ورود دومرحله‌ای با Authenticator غیرفعال شد.');
      router.refresh();
    } catch {
      setError('خطا در ارتباط با سرور هنگام غیرفعال‌سازی Authenticator.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="تنظیمات امنیتی، تغییر رمز عبور و Authenticator"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-700/90 bg-slate-900 shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-100">
                امنیت حساب و ورود دومرحله‌ای
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                مدیریت نام کاربری، رمز عبور و برنامه Authenticator
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-950/80 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setActiveTab('credentials');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 px-3 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'credentials'
                  ? 'bg-slate-800 text-teal-300 shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>نام کاربری و رمز</span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setActiveTab('authenticator');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 px-3 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'authenticator'
                  ? 'bg-slate-800 text-teal-300 shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Authenticator</span>
              {totpEnabled !== null && (
                <span
                  className={`inline-block w-2 h-2 rounded-full ${
                    totpEnabled ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
              )}
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {/* Session Secret Persistence Status */}
          {hasPersistentSecret !== null && activeTab === 'credentials' && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
                hasPersistentSecret
                  ? 'border-emerald-800/60 bg-emerald-950/30 text-emerald-200'
                  : 'border-amber-800/60 bg-amber-950/30 text-amber-200'
              }`}
            >
              {hasPersistentSecret ? (
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              )}
              <div className="leading-relaxed">
                <div className="font-semibold">
                  {hasPersistentSecret
                    ? 'کلید امضای نشست پایدار فعال است'
                    : 'کلید امضای نشست در حافظه موقت سرور قرار دارد'}
                </div>
                <div className="text-[11px] opacity-90 mt-0.5">
                  {hasPersistentSecret
                    ? 'متغیر محیطی SESSION_SECRET روی سرور تنظیم شده و نشست شما پس از ری‌استارت سرور هم حفظ می‌شود.'
                    : 'برای حفظ نشست پس از ری‌استارت کامل سرور، مقدار SESSION_SECRET (حداقل ۱۶ کاراکتر) را در تنظیمات محرمانه محیط اجرا وارد کنید.'}
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-800/70 bg-rose-950/50 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="rounded-lg border border-emerald-800/70 bg-emerald-950/40 p-3 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {activeTab === 'credentials' ? (
            <form onSubmit={handleCredentialsSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="sec-current-password"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  رمز عبور فعلی
                </label>
                <div className="relative">
                  <input
                    id="sec-current-password"
                    type={showPasswords ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    dir="ltr"
                    placeholder="رمز عبور فعلی خود را وارد کنید"
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 pl-10 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((p) => !p)}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                    aria-label="نمایش یا مخفی کردن رمز عبور"
                  >
                    {showPasswords ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="sec-new-username"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  نام کاربری جدید
                </label>
                <div className="relative">
                  <input
                    id="sec-new-username"
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    autoComplete="username"
                    dir="ltr"
                    placeholder="حداقل ۳ کاراکتر بدون فاصله"
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                    required
                  />
                  <UserCheck className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="sec-new-password"
                        className="block text-xs font-medium text-slate-300"
                      >
                        رمز عبور جدید
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const generated = generateStrongPassword(14);
                          setNewPassword(generated);
                          setConfirmPassword(generated);
                          setShowPasswords(true);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-400 hover:text-teal-300 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>پیشنهاد رمز قوی</span>
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="sec-new-password"
                        type={showPasswords ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        autoComplete="new-password"
                        dir="ltr"
                        placeholder="حداقل ۶ کاراکتر"
                        className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                        required
                      />
                      <Lock className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="sec-confirm-password"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      تکرار رمز عبور جدید
                    </label>
                    <input
                      id="sec-confirm-password"
                      type={showPasswords ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      dir="ltr"
                      placeholder="تکرار رمز جدید"
                      className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                      required
                    />
                  </div>
                </div>

                {/* Live Password Strength Meter & Security Parameters */}
                {(() => {
                  const strength = evaluatePasswordStrength(newPassword);
                  const hasMin6 = newPassword.length >= 6;
                  const hasMin8 = newPassword.length >= 8;
                  const hasMixedCase =
                    /[a-z]/.test(newPassword) && /[A-Z]/.test(newPassword);
                  const hasDigit = /\d/.test(newPassword);
                  const hasSpecial = /[^a-zA-Z0-9\s]/.test(newPassword);
                  const differsFromUsername =
                    newPassword.length > 0 &&
                    (!newUsername.trim() ||
                      newPassword.trim().toLowerCase() !==
                        newUsername.trim().toLowerCase());
                  const hasConfirm = confirmPassword.length > 0;
                  const passwordsMatch =
                    hasConfirm && newPassword === confirmPassword;

                  const criteria = [
                    {
                      key: 'len',
                      label: hasMin8
                        ? 'حداقل ۸ کاراکتر (رعایت شده)'
                        : hasMin6
                        ? 'حداقل ۸ کاراکتر توصیه می‌شود (حداقل مجاز ۶)'
                        : 'حداقل ۸ کاراکتر (حداقل مجاز ۶)',
                      met: hasMin8,
                      partial: !hasMin8 && hasMin6,
                    },
                    {
                      key: 'case',
                      label: 'حروف بزرگ و کوچک انگلیسی (A-Z / a-z)',
                      met: hasMixedCase,
                      partial: false,
                    },
                    {
                      key: 'digit',
                      label: 'شامل عدد (0 تا 9)',
                      met: hasDigit,
                      partial: false,
                    },
                    {
                      key: 'special',
                      label: 'شامل کاراکتر خاص (!@#$...)',
                      met: hasSpecial,
                      partial: false,
                    },
                    {
                      key: 'user',
                      label: 'متفاوت از نام کاربری',
                      met: differsFromUsername,
                      partial: false,
                    },
                  ];

                  const strengthTextColor =
                    strength.score === 0
                      ? 'text-slate-400'
                      : strength.score === 1
                      ? 'text-rose-300'
                      : strength.score === 2
                      ? 'text-amber-300'
                      : 'text-emerald-300';

                  return (
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-slate-300">
                          ارزیابی قدرت رمز عبور
                        </span>
                        <span className={`font-semibold ${strengthTextColor}`}>
                          {strength.score === 0
                            ? 'رمز عبور وارد نشده'
                            : strength.label}
                        </span>
                      </div>

                      <div
                        className="grid grid-cols-4 gap-1.5 h-1.5"
                        aria-hidden="true"
                      >
                        {[1, 2, 3, 4].map((step) => (
                          <span
                            key={step}
                            className={`rounded-full transition-colors ${
                              strength.score >= step
                                ? strength.score <= 1
                                  ? 'bg-rose-500'
                                  : strength.score === 2
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                                : 'bg-slate-800'
                            }`}
                          />
                        ))}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                        {criteria.map((item) => (
                          <div
                            key={item.key}
                            className={`flex items-center gap-1.5 text-[11px] ${
                              item.met
                                ? 'text-emerald-300'
                                : item.partial
                                ? 'text-amber-300'
                                : 'text-slate-400'
                            }`}
                          >
                            {item.met ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <Circle className="w-3 h-3 text-slate-600 shrink-0" />
                            )}
                            <span className="leading-4">{item.label}</span>
                          </div>
                        ))}

                        {hasConfirm && (
                          <div
                            className={`flex items-center gap-1.5 text-[11px] ${
                              passwordsMatch
                                ? 'text-emerald-300'
                                : 'text-rose-300'
                            }`}
                          >
                            {passwordsMatch ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                            )}
                            <span className="leading-4">
                              {passwordsMatch
                                ? 'تکرار رمز عبور مطابقت دارد'
                                : 'تکرار رمز عبور مطابقت ندارد'}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-xs sm:text-sm font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  بستن
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-xs sm:text-sm font-semibold text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{submitting ? 'در حال ذخیره...' : 'ذخیره اطلاعات ورود'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {/* Authenticator Status Card */}
              <div
                className={`rounded-xl border px-3.5 py-3 text-xs flex items-start gap-2.5 ${
                  totpEnabled
                    ? 'border-emerald-800/60 bg-emerald-950/30 text-emerald-200'
                    : 'border-slate-800 bg-slate-950/70 text-slate-300'
                }`}
              >
                {totpEnabled ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <Smartphone className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                )}
                <div className="leading-relaxed">
                  <div className="font-semibold">
                    {totpEnabled
                      ? 'ورود دومرحله‌ای با Authenticator فعال است'
                      : 'ورود با Authenticator هنوز فعال نشده است'}
                  </div>
                  <div className="text-[11px] opacity-90 mt-0.5">
                    {totpEnabled
                      ? 'در هر ورود، پس از تایید نام کاربری و رمز عبور، کد ۶ رقمی از برنامه Authenticator درخواست می‌شود.'
                      : 'با ثبت برنامه Authenticator (مانند Google Authenticator)، ورود به حساب شما به کد ۶ رقمی لحظه‌ای نیز نیاز خواهد داشت.'}
                  </div>
                </div>
              </div>

              {/* QR Registration / Re-Registration Flow */}
              {setupSecret && setupUri ? (
                <form onSubmit={handleVerifyTotpSetup} className="space-y-3.5">
                  <TotpQrCode secret={setupSecret} otpauthUri={setupUri} />

                  <div>
                    <label
                      htmlFor="modal-totp-verify"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      کد ۶ رقمی نمایش‌داده‌شده در برنامه Authenticator
                    </label>
                    <input
                      id="modal-totp-verify"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      dir="ltr"
                      maxLength={8}
                      value={setupCode}
                      onChange={(e) => setSetupCode(e.target.value)}
                      placeholder="123456"
                      className="w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-center font-mono text-lg tracking-[0.35em] text-slate-100 placeholder:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                      required
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setSetupSecret(null);
                        setSetupUri(null);
                        setSetupCode('');
                        resetMessages();
                      }}
                      className="px-3.5 py-2 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      انصراف
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-xs sm:text-sm font-semibold text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{submitting ? 'در حال تایید...' : 'تایید و ثبت نهایی'}</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={handleStartTotpSetup}
                    disabled={loadingSetupQr || submitting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-60 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white cursor-pointer"
                  >
                    {totpEnabled ? (
                      <RefreshCw className="w-4 h-4" />
                    ) : (
                      <QrCode className="w-4 h-4" />
                    )}
                    <span>
                      {loadingSetupQr
                        ? 'در حال تولید کد QR...'
                        : totpEnabled
                        ? 'ثبت مجدد / تغییر کلید Authenticator'
                        : 'ساخت کد QR و فعال‌سازی Authenticator'}
                    </span>
                  </button>

                  {totpEnabled && !showDisableForm && (
                    <button
                      type="button"
                      onClick={() => {
                        resetMessages();
                        setShowDisableForm(true);
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-rose-800/60 bg-rose-950/30 hover:bg-rose-950/50 px-4 py-2.5 text-xs font-medium text-rose-200 cursor-pointer"
                    >
                      <ShieldOff className="w-3.5 h-3.5" />
                      <span>غیرفعال‌سازی ورود با Authenticator</span>
                    </button>
                  )}
                </div>
              )}

              {/* Disable TOTP Form */}
              {totpEnabled && showDisableForm && !setupSecret && (
                <form
                  onSubmit={handleDisableTotp}
                  className="rounded-xl border border-rose-800/50 bg-rose-950/20 p-4 space-y-3"
                >
                  <div className="text-xs font-semibold text-rose-200">
                    تایید هویت برای غیرفعال‌سازی Authenticator
                  </div>
                  <div>
                    <label
                      htmlFor="disable-totp-password"
                      className="block text-[11px] font-medium text-slate-300 mb-1"
                    >
                      رمز عبور فعلی
                    </label>
                    <input
                      id="disable-totp-password"
                      type="password"
                      value={disablePassword}
                      onChange={(e) => setDisablePassword(e.target.value)}
                      autoComplete="current-password"
                      dir="ltr"
                      placeholder="رمز عبور فعلی"
                      className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                      required
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="disable-totp-code"
                      className="block text-[11px] font-medium text-slate-300 mb-1"
                    >
                      کد ۶ رقمی فعلی Authenticator
                    </label>
                    <input
                      id="disable-totp-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      dir="ltr"
                      maxLength={8}
                      value={disableCode}
                      onChange={(e) => setDisableCode(e.target.value)}
                      placeholder="123456"
                      className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-center font-mono text-base tracking-[0.35em] text-slate-100 placeholder:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                      required
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowDisableForm(false);
                        setDisablePassword('');
                        setDisableCode('');
                        resetMessages();
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      انصراف
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
                    >
                      <ShieldOff className="w-3.5 h-3.5" />
                      <span>{submitting ? 'در حال انجام...' : 'غیرفعال‌سازی'}</span>
                    </button>
                  </div>
                </form>
              )}

              {!setupSecret && (
                <div className="flex justify-end pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-4 py-2 rounded-lg border border-slate-700 text-xs sm:text-sm font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    بستن
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
