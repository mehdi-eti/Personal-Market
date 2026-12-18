'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Smartphone,
  Timer,
  Unlock,
} from 'lucide-react';
import { redirectIfUnauthorized } from '@/lib/client-api';
import { useRouter } from 'next/navigation';

interface VaultLockScreenProps {
  totpEnabled: boolean;
  expiredNotice?: boolean;
  onUnlocked: (payload: { expiresAt: number; totpEnabled: boolean }) => void;
}

export default function VaultLockScreen({
  totpEnabled,
  expiredNotice = false,
  onUnlocked,
}: VaultLockScreenProps) {
  const router = useRouter();
  const [method, setMethod] = useState<'totp' | 'password'>(
    totpEnabled ? 'totp' : 'password'
  );
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeMethod = totpEnabled ? method : 'password';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (activeMethod === 'totp' && !code.trim()) {
      setError('لطفاً کد ۶ رقمی برنامه Authenticator را وارد کنید.');
      return;
    }
    if (activeMethod === 'password' && !password) {
      setError('لطفاً رمز عبور حساب کاربری خود را وارد کنید.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/vault/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          activeMethod === 'totp'
            ? { method: 'totp', code: code.trim() }
            : { method: 'password', password }
        ),
      });

      if (redirectIfUnauthorized(res, router)) {
        return;
      }

      const data = (await res.json()) as {
        unlocked?: boolean;
        expires_at?: number;
        totp_enabled?: boolean;
        error?: string;
      };

      if (!res.ok || !data.unlocked || typeof data.expires_at !== 'number') {
        setError(
          data.error ||
            (activeMethod === 'totp'
              ? 'کد ۶ رقمی Authenticator صحیح نیست.'
              : 'رمز عبور واردشده نادرست است.')
        );
        return;
      }

      setCode('');
      setPassword('');
      onUnlocked({
        expiresAt: data.expires_at,
        totpEnabled: Boolean(data.totp_enabled ?? totpEnabled),
      });
    } catch {
      setError('خطا در برقراری ارتباط با سرور برای بازگشایی قفل.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[65vh] flex items-center justify-center py-6 px-2">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-7 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-teal-500/12 border border-teal-500/30 flex items-center justify-center text-teal-400 shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-50">
              گاوصندوق رمزها قفل است
            </h2>
            <p className="text-xs text-slate-400 leading-5">
              {totpEnabled
                ? 'برای مشاهده رمزهای بانکی، کارت‌ها و حساب‌های مهم، کد ۶ رقمی برنامه Authenticator یا رمز عبور حساب را وارد کنید.'
                : 'برای مشاهده رمزهای بانکی، کارت‌ها و حساب‌های مهم، رمز عبور حساب کاربری خود را وارد کنید.'}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-slate-300">
          <Timer className="w-4 h-4 text-teal-400 shrink-0" />
          <span>
            پس از بازگشایی، دسترسی به تمامی رمزها به مدت <strong className="text-slate-100 font-semibold">۵ دقیقه</strong> فعال است و سپس به‌صورت خودکار قفل می‌شود.
          </span>
        </div>

        {expiredNotice && (
          <div
            role="status"
            className="rounded-xl border border-amber-700/60 bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              مهلت ۵ دقیقه‌ای مشاهده رمزها به پایان رسید و گاوصندوق برای امنیت بیشتر دوباره قفل شد.
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-700/60 bg-rose-950/45 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {totpEnabled && (
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-950 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMethod('totp');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeMethod === 'totp'
                  ? 'bg-slate-800 text-teal-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span>کد Authenticator</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMethod('password');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeMethod === 'password'
                  ? 'bg-slate-800 text-teal-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>رمز عبور حساب</span>
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {activeMethod === 'totp' ? (
            <div>
              <label
                htmlFor="vault-unlock-totp"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                کد ۶ رقمی برنامه Authenticator
              </label>
              <input
                id="vault-unlock-totp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                dir="ltr"
                maxLength={8}
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-center font-mono text-2xl tracking-[0.4em] text-slate-100 placeholder:font-mono placeholder:text-xl placeholder:tracking-[0.4em] placeholder:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                required
              />
            </div>
          ) : (
            <div>
              <label
                htmlFor="vault-unlock-password"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                رمز عبور حساب کاربری
              </label>
              <div className="relative">
                <input
                  id="vault-unlock-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  dir="ltr"
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="رمز عبور خود را وارد کنید"
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 pl-10 text-sm text-slate-100 placeholder:text-slate-500 placeholder:text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-60 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <Unlock className="w-4 h-4 shrink-0" />
            <span>
              {submitting ? 'در حال بررسی...' : 'بازگشایی گاوصندوق (۵ دقیقه)'}
            </span>
          </button>
        </form>

        {!totpEnabled && (
          <div className="pt-2 border-t border-slate-800/80 flex items-center gap-2 text-[11px] text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>
              پیشنهاد: برای امنیت دوچندان، از منوی «امنیت و تغییر رمز عبور» برنامه Authenticator را فعال کنید.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
