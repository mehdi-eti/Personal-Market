'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Coins,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  User,
  UserCheck,
  Wallet,
} from 'lucide-react';
import TotpQrCode from '@/features/auth/TotpQrCode';

interface LoginViewProps {
  initialMustChangeCredentials?: boolean;
  initialRequiresTotp?: boolean;
}

type AuthStep = 'login' | 'totp-login' | 'setup' | 'totp-setup';

export default function LoginView({
  initialMustChangeCredentials = false,
  initialRequiresTotp = false,
}: LoginViewProps) {
  const router = useRouter();
  const [step, setStep] = useState<AuthStep>(
    initialMustChangeCredentials
      ? 'setup'
      : initialRequiresTotp
      ? 'totp-login'
      : 'login'
  );

  // Login form state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // TOTP verification state (step 2 of login)
  const [loginOtpCode, setLoginOtpCode] = useState('');

  // Mandatory first-login credential change state
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Post-setup Authenticator registration state
  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [setupOtpCode, setSetupOtpCode] = useState('');
  const [loadingQr, setLoadingQr] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const setupChecks = useMemo(() => {
    const trimmedUser = newUsername.trim();
    const userValid =
      trimmedUser.length >= 3 &&
      trimmedUser.length <= 50 &&
      !/\s/.test(trimmedUser) &&
      trimmedUser.toLowerCase() !== 'admin';

    const passValid =
      newPassword.length >= 6 &&
      newPassword.length <= 128 &&
      newPassword.toLowerCase() !== 'admin' &&
      newPassword.toLowerCase() !== trimmedUser.toLowerCase();

    const confirmValid =
      newPassword.length >= 6 && newPassword === confirmPassword;

    return {
      userValid,
      passValid,
      confirmValid,
      allValid: userValid && passValid && confirmValid,
    };
  }, [newUsername, newPassword, confirmPassword]);

  const fetchTotpRegistrationSecret = async () => {
    setLoadingQr(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/auth/totp/setup', {
        method: 'POST',
      });
      const data = (await res.json()) as {
        secret?: string;
        otpauth_uri?: string;
        error?: string;
      };
      if (!res.ok || !data.secret || !data.otpauth_uri) {
        setErrorMsg(data.error || 'خطا در تولید کد QR برای Authenticator.');
        return;
      }
      setTotpSecret(data.secret);
      setTotpUri(data.otpauth_uri);
      setSetupOtpCode('');
    } catch {
      setErrorMsg('خطا در دریافت اطلاعات راه‌اندازی Authenticator.');
    } finally {
      setLoadingQr(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) {
      setErrorMsg('لطفاً نام کاربری و رمز عبور را وارد کنید.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: trimmedUsername,
          password,
        }),
      });
      const data = (await res.json()) as {
        authenticated?: boolean;
        requires_totp?: boolean;
        must_change_credentials?: boolean;
        error?: string;
      };

      if (!res.ok) {
        setErrorMsg(data.error || 'نام کاربری یا رمز عبور اشتباه است.');
        return;
      }

      if (data.requires_totp) {
        setPassword('');
        setLoginOtpCode('');
        setStep('totp-login');
        return;
      }

      if (data.must_change_credentials) {
        setPassword('');
        setNewUsername('');
        setNewPassword('');
        setConfirmPassword('');
        setStep('setup');
        return;
      }

      router.replace('/');
      router.refresh();
    } catch {
      setErrorMsg('خطا در برقراری ارتباط با سرور. لطفاً دوباره تلاش کنید.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTotpLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (!loginOtpCode.trim()) {
      setErrorMsg('لطفاً کد ۶ رقمی برنامه Authenticator را وارد کنید.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login/totp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: loginOtpCode }),
      });
      const data = (await res.json()) as {
        authenticated?: boolean;
        must_change_credentials?: boolean;
        challenge_expired?: boolean;
        error?: string;
      };

      if (!res.ok) {
        setErrorMsg(data.error || 'کد تایید Authenticator نامعتبر است.');
        if (data.challenge_expired) {
          setLoginOtpCode('');
          setStep('login');
        }
        return;
      }

      if (data.must_change_credentials) {
        setLoginOtpCode('');
        setStep('setup');
        return;
      }

      router.replace('/');
      router.refresh();
    } catch {
      setErrorMsg('خطا در ارتباط با سرور هنگام بررسی کد تایید.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBackFromTotpLogin = async () => {
    if (submitting) return;
    setErrorMsg(null);
    try {
      await fetch('/api/auth/login/totp', { method: 'DELETE' });
    } catch {
      // Ignore cleanup errors
    }
    setLoginOtpCode('');
    setPassword('');
    setStep('login');
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (!setupChecks.allValid) {
      setErrorMsg('لطفاً همه موارد امنیتی نام کاربری و رمز عبور جدید را رعایت کنید.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/setup-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          new_username: newUsername.trim(),
          new_password: newPassword,
          confirm_password: confirmPassword,
        }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        totp_enabled?: boolean;
        error?: string;
      };

      if (!res.ok) {
        setErrorMsg(data.error || 'خطا در ثبت نام کاربری و رمز عبور جدید.');
        return;
      }

      if (!data.totp_enabled) {
        setStep('totp-setup');
        await fetchTotpRegistrationSecret();
        return;
      }

      router.replace('/');
      router.refresh();
    } catch {
      setErrorMsg('خطا در برقراری ارتباط با سرور.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyTotpSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (!setupOtpCode.trim()) {
      setErrorMsg('لطفاً کد ۶ رقمی برنامه Authenticator را وارد کنید.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/totp/verify-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: setupOtpCode }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        error?: string;
      };

      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'تایید کد ۶ رقمی ناموفق بود.');
        return;
      }

      router.replace('/');
      router.refresh();
    } catch {
      setErrorMsg('خطا در برقراری ارتباط با سرور.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkipTotpSetup = () => {
    router.replace('/');
    router.refresh();
  };

  const handleCancelSetup = async () => {
    if (submitting) return;
    setErrorMsg(null);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors when resetting form view
    }
    setUsername('');
    setPassword('');
    setNewUsername('');
    setNewPassword('');
    setConfirmPassword('');
    setStep('login');
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-slate-950 text-slate-100 flex items-center justify-center px-4 py-8 sm:px-6 lg:px-8">
      {/* Atmospheric Financial Vault Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 82% 18%, rgba(20, 184, 166, 0.14), transparent 42%), radial-gradient(circle at 18% 84%, rgba(245, 158, 11, 0.08), transparent 40%), linear-gradient(to bottom, rgba(15, 23, 42, 0.4), rgba(2, 6, 23, 0.95))',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.035]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="relative z-10 w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl border border-slate-800/90 bg-slate-900/80 backdrop-blur-xl shadow-2xl overflow-hidden"
      >
        {/* Brand & Vault Overview Column (Right side in RTL) */}
        <div className="lg:col-span-6 flex flex-col justify-between p-6 sm:p-8 bg-gradient-to-b from-slate-900/95 via-slate-900/90 to-slate-950/95 border-b lg:border-b-0 lg:border-l border-slate-800/80">
          <div className="space-y-6">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-teal-500/12 border border-teal-500/30 flex items-center justify-center text-teal-400 shrink-0 shadow-sm">
                <Wallet className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-50">
                  حساب‌یار شخصی
                </h1>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                  مدیریت یکپارچه دارایی، اقساط، چک و سود و زیان
                </p>
              </div>
            </div>

            <div className="h-px bg-slate-800/80" />

            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-800/80 border border-slate-700/70 flex items-center justify-center text-teal-400 shrink-0 mt-0.5">
                  <Coins className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-200">
                    پایش لحظه‌ای سبد دارایی
                  </h2>
                  <p className="text-xs text-slate-400 leading-5 mt-0.5">
                    ارزش‌گذاری خودکار طلا، سکه، ارز، رمزارز و نقدینگی با داده‌های مرجع بازار
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-800/80 border border-slate-700/70 flex items-center justify-center text-amber-400 shrink-0 mt-0.5">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-200">
                    کنترل اقساط، چک‌ها و سود خالص
                  </h2>
                  <p className="text-xs text-slate-400 leading-5 mt-0.5">
                    یادآوری سررسیدهای نزدیک و محاسبه دقیق خالص ثروت و بازدهی هر دارایی
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-800/80 border border-slate-700/70 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-200">
                    تایید دومرحله‌ای با Authenticator
                  </h2>
                  <p className="text-xs text-slate-400 leading-5 mt-0.5">
                    امکان اتصال برنامه Authenticator برای ورود دو مرحله‌ای با کد یک‌بارمصرف ۶ رقمی
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-slate-800/80 flex items-center gap-2.5 text-xs text-slate-400">
            <Lock className="w-3.5 h-3.5 text-teal-400 shrink-0" />
            <span>دسترسی به داشبورد و گزارش‌ها فقط با احراز هویت معتبر امکان‌پذیر است.</span>
          </div>
        </div>

        {/* Interactive Form Column (Left side in RTL) */}
        <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-center bg-slate-900/50">
          <AnimatePresence mode="wait">
            {step === 'login' && (
              <motion.div
                key="login-step"
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.22 }}
                className="w-full max-w-sm mx-auto space-y-6"
              >
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-teal-400">
                    <KeyRound className="w-4 h-4" />
                    <span>ورود امن به پنل شخصی</span>
                  </div>
                  <h2 className="text-2xl font-bold text-slate-50">
                    خوش آمدید
                  </h2>
                  <p className="text-sm text-slate-400">
                    برای دسترسی به حساب‌یار، نام کاربری و رمز عبور خود را وارد کنید.
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/40 bg-rose-950/45 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-username"
                      className="block text-xs font-medium text-slate-300"
                    >
                      نام کاربری
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-username"
                        name="username"
                        type="text"
                        autoComplete="username"
                        dir="ltr"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="نام کاربری"
                        className="w-full rounded-xl border border-slate-700/80 bg-slate-950/75 pr-10 pl-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 placeholder:text-right focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/25 transition-colors"
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-medium text-slate-300"
                    >
                      رمز عبور
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-password"
                        name="password"
                        type={showLoginPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        dir="ltr"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="رمز عبور"
                        className="w-full rounded-xl border border-slate-700/80 bg-slate-950/75 pr-10 pl-11 py-3 text-sm text-slate-100 placeholder:text-slate-500 placeholder:text-right focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/25 transition-colors"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((v) => !v)}
                        aria-label={showLoginPassword ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
                        className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                      >
                        {showLoginPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-60 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-teal-950/40 transition-colors cursor-pointer"
                  >
                    <span>{submitting ? 'در حال بررسی...' : 'ورود به برنامه'}</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </form>
              </motion.div>
            )}

            {step === 'totp-login' && (
              <motion.div
                key="totp-login-step"
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.22 }}
                className="w-full max-w-sm mx-auto space-y-5"
              >
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-teal-400">
                    <Smartphone className="w-4 h-4" />
                    <span>مرحله دوم تایید هویت</span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-50">
                    کد برنامه Authenticator
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-400 leading-6">
                    نام کاربری و رمز عبور شما تایید شد. لطفاً کد ۶ رقمی نمایش‌داده‌شده در برنامه Authenticator را وارد کنید.
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/40 bg-rose-950/45 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <form onSubmit={handleTotpLoginSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-totp-code"
                      className="block text-xs font-medium text-slate-300"
                    >
                      کد ۶ رقمی یک‌بارمصرف
                    </label>
                    <input
                      id="login-totp-code"
                      name="totp_code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      dir="ltr"
                      maxLength={8}
                      autoFocus
                      value={loginOtpCode}
                      onChange={(e) => setLoginOtpCode(e.target.value)}
                      placeholder="123456"
                      className="w-full rounded-xl border border-slate-700/80 bg-slate-950/85 px-4 py-3.5 text-center font-mono text-2xl tracking-[0.45em] text-slate-100 placeholder:text-slate-600 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/25 transition-colors"
                      required
                    />
                  </div>

                  <div className="space-y-2.5 pt-1">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-60 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-teal-950/40 transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>{submitting ? 'در حال تایید کد...' : 'تایید کد و ورود'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleBackFromTotpLogin}
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/60 hover:bg-slate-800/80 px-4 py-2.5 text-xs font-medium text-slate-300 transition-colors cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      <span>بازگشت به ورود با نام کاربری و رمز عبور</span>
                    </button>
                  </div>
                </form>
              </motion.div>
            )}

            {step === 'setup' && (
              <motion.div
                key="setup-step"
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.22 }}
                className="w-full max-w-sm mx-auto space-y-5"
              >
                <div className="space-y-2">
                  <div className="rounded-xl border border-amber-500/35 bg-amber-950/35 px-4 py-3 text-xs sm:text-sm text-amber-200 flex items-start gap-2.5">
                    <KeyRound className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-amber-100">
                        تغییر اجباری اطلاعات ورود اولیه
                      </div>
                      <p className="text-xs text-amber-200/85 mt-0.5 leading-5">
                        برای ورود اولیه لازم است نام کاربری و رمز عبور جدید خود را تنظیم کنید؛ در مرحله بعد می‌توانید برنامه Authenticator را هم ثبت نمایید.
                      </p>
                    </div>
                  </div>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/40 bg-rose-950/45 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <form onSubmit={handleSetupSubmit} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-username"
                      className="block text-xs font-medium text-slate-300"
                    >
                      نام کاربری جدید
                    </label>
                    <div className="relative">
                      <UserCheck className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="setup-username"
                        name="new_username"
                        type="text"
                        autoComplete="username"
                        dir="ltr"
                        value={newUsername}
                        onChange={(e) => setNewUsername(e.target.value)}
                        placeholder="مثلاً نام کاربری اختصاصی شما"
                        className="w-full rounded-xl border border-slate-700/80 bg-slate-950/75 pr-10 pl-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 placeholder:text-right focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/25 transition-colors"
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-password"
                      className="block text-xs font-medium text-slate-300"
                    >
                      رمز عبور جدید
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="setup-password"
                        name="new_password"
                        type={showNewPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        dir="ltr"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="حداقل ۶ کاراکتر"
                        className="w-full rounded-xl border border-slate-700/80 bg-slate-950/75 pr-10 pl-11 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 placeholder:text-right focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/25 transition-colors"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((v) => !v)}
                        aria-label={showNewPassword ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
                        className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                      >
                        {showNewPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-confirm-password"
                      className="block text-xs font-medium text-slate-300"
                    >
                      تکرار رمز عبور جدید
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="setup-confirm-password"
                        name="confirm_password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        dir="ltr"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="تکرار رمز عبور جدید"
                        className="w-full rounded-xl border border-slate-700/80 bg-slate-950/75 pr-10 pl-11 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 placeholder:text-right focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/25 transition-colors"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        aria-label={showConfirmPassword ? 'مخفی کردن تکرار رمز عبور' : 'نمایش تکرار رمز عبور'}
                        className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Validation Checklist */}
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2 text-xs">
                    <div
                      className={`flex items-center gap-2 ${
                        setupChecks.userValid ? 'text-emerald-300' : 'text-slate-400'
                      }`}
                    >
                      {setupChecks.userValid ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      )}
                      <span>نام کاربری جدید بین ۳ تا ۵۰ کاراکتر، بدون فاصله و غیر از «admin» باشد</span>
                    </div>
                    <div
                      className={`flex items-center gap-2 ${
                        setupChecks.passValid ? 'text-emerald-300' : 'text-slate-400'
                      }`}
                    >
                      {setupChecks.passValid ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      )}
                      <span>رمز عبور جدید حداقل ۶ کاراکتر، متفاوت از نام کاربری و غیر از «admin» باشد</span>
                    </div>
                    <div
                      className={`flex items-center gap-2 ${
                        setupChecks.confirmValid ? 'text-emerald-300' : 'text-slate-400'
                      }`}
                    >
                      {setupChecks.confirmValid ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      )}
                      <span>تکرار رمز عبور جدید مطابقت داشته باشد</span>
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-1">
                    <button
                      type="submit"
                      disabled={submitting || !setupChecks.allValid}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-teal-950/40 transition-colors cursor-pointer"
                    >
                      <span>
                        {submitting ? 'در حال ذخیره‌سازی...' : 'ذخیره اطلاعات جدید و ادامه'}
                      </span>
                      <ArrowLeft className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={handleCancelSetup}
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/60 hover:bg-slate-800/80 px-4 py-2.5 text-xs font-medium text-slate-300 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>بازگشت به صفحه ورود</span>
                    </button>
                  </div>
                </form>
              </motion.div>
            )}

            {step === 'totp-setup' && (
              <motion.div
                key="totp-setup-step"
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.22 }}
                className="w-full max-w-sm mx-auto space-y-4"
              >
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400">
                    <ShieldCheck className="w-4 h-4" />
                    <span>ثبت برنامه Authenticator</span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-50">
                    فعال‌سازی ورود دومرحله‌ای
                  </h2>
                  <p className="text-xs text-slate-400 leading-5">
                    نام کاربری و رمز عبور جدید ذخیره شد. برای امنیت بیشتر، کد QR زیر را در Google Authenticator یا برنامه مشابه اسکن کنید و کد ۶ رقمی را برای ثبت نهایی وارد نمایید.
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/40 bg-rose-950/45 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {loadingQr ? (
                  <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-8 text-center text-xs text-slate-400">
                    در حال آماده‌سازی کد QR اختصاصی...
                  </div>
                ) : totpSecret && totpUri ? (
                  <TotpQrCode secret={totpSecret} otpauthUri={totpUri} />
                ) : (
                  <button
                    type="button"
                    onClick={fetchTotpRegistrationSecret}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-950/70 hover:bg-slate-800 px-4 py-3 text-xs font-medium text-slate-200 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>تلاش مجدد برای دریافت کد QR</span>
                  </button>
                )}

                <form onSubmit={handleVerifyTotpSetup} className="space-y-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-totp-code"
                      className="block text-xs font-medium text-slate-300"
                    >
                      کد ۶ رقمی تایید از برنامه Authenticator
                    </label>
                    <input
                      id="setup-totp-code"
                      name="setup_totp_code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      dir="ltr"
                      maxLength={8}
                      value={setupOtpCode}
                      onChange={(e) => setSetupOtpCode(e.target.value)}
                      placeholder="123456"
                      className="w-full rounded-xl border border-slate-700/80 bg-slate-950/85 px-4 py-2.5 text-center font-mono text-xl tracking-[0.4em] text-slate-100 placeholder:text-slate-600 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/25 transition-colors"
                      required
                    />
                  </div>

                  <div className="space-y-2 pt-1">
                    <button
                      type="submit"
                      disabled={submitting || !totpSecret}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-teal-950/40 transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {submitting ? 'در حال ثبت نهایی...' : 'تایید کد و تکمیل راه‌اندازی'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSkipTotpSetup}
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/60 hover:bg-slate-800/80 px-4 py-2 text-xs font-medium text-slate-300 transition-colors cursor-pointer"
                    >
                      <span>فعلاً رد شدن و ورود به برنامه (امکان فعال‌سازی بعدی در امنیت حساب)</span>
                    </button>
                  </div>
                </form>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}
