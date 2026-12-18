'use client';

import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  VAULT_CATEGORIES,
  type VaultCategory,
  type VaultCustomField,
  type VaultEntry,
  type VaultEntryInput,
} from '@/types/vault';
import {
  DEFAULT_FIELD_LABELS,
  DEFAULT_FIELD_PLACEHOLDERS,
  VAULT_MODEL_SPECS,
  type VaultStandardFieldKey,
} from '@/features/vault/vault-model-config';
import {
  evaluatePasswordStrength,
  generateStrongPassword,
} from '@/features/vault/vault-utils';

interface VaultEntryModalProps {
  open: boolean;
  editingEntry: VaultEntry | null;
  saving: boolean;
  errorMsg: string | null;
  onClose: () => void;
  onSubmit: (payload: VaultEntryInput) => Promise<void>;
}

export default function VaultEntryModal({
  open,
  editingEntry,
  saving,
  errorMsg,
  onClose,
  onSubmit,
}: VaultEntryModalProps) {
  if (!open) return null;

  return (
    <VaultEntryModalDialog
      key={editingEntry ? `edit-${editingEntry.id}` : 'new-entry'}
      editingEntry={editingEntry}
      saving={saving}
      errorMsg={errorMsg}
      onClose={onClose}
      onSubmit={onSubmit}
    />
  );
}

function createEmptyCustomField(): VaultCustomField {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `cf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    label: '',
    value: '',
    is_secret: false,
  };
}

const INPUT_CLASS =
  'w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-xs placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500';

const MONO_INPUT_CLASS =
  'w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-slate-100 placeholder:text-xs placeholder:text-slate-500 placeholder:text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500';

function VaultEntryModalDialog({
  editingEntry,
  saving,
  errorMsg,
  onClose,
  onSubmit,
}: Omit<VaultEntryModalProps, 'open'>) {
  const initialCategory = editingEntry?.category ?? 'bank_card';
  const [title, setTitle] = useState(editingEntry?.title ?? '');
  const [category, setCategory] = useState<VaultCategory>(initialCategory);
  const [serviceName, setServiceName] = useState(
    editingEntry?.service_name ?? ''
  );
  const [url, setUrl] = useState(editingEntry?.url ?? '');
  const [username, setUsername] = useState(editingEntry?.username ?? '');
  const [secretPassword, setSecretPassword] = useState(
    editingEntry?.secret_password ?? ''
  );
  const [pinCode, setPinCode] = useState(editingEntry?.pin_code ?? '');
  const [cardNumber, setCardNumber] = useState(
    editingEntry?.card_number ?? ''
  );
  const [iban, setIban] = useState(editingEntry?.iban ?? '');
  const [accountNumber, setAccountNumber] = useState(
    editingEntry?.account_number ?? ''
  );
  const [cvv2, setCvv2] = useState(editingEntry?.cvv2 ?? '');
  const [expiryDate, setExpiryDate] = useState(
    editingEntry?.expiry_date ?? ''
  );
  const [recoveryCodes, setRecoveryCodes] = useState(
    editingEntry?.recovery_codes ?? ''
  );
  const [backupContact, setBackupContact] = useState(
    editingEntry?.backup_contact ?? ''
  );
  const [notes, setNotes] = useState(editingEntry?.notes ?? '');
  const [customFields, setCustomFields] = useState<VaultCustomField[]>(
    () => editingEntry?.custom_fields ?? []
  );
  const [isFavorite, setIsFavorite] = useState(
    editingEntry?.is_favorite === 1
  );

  const [showPassword, setShowPassword] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [revealedCustomIds, setRevealedCustomIds] = useState<
    Record<string, boolean>
  >({});

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const spec = VAULT_MODEL_SPECS[category];
  const selectedMeta = VAULT_CATEGORIES.find((c) => c.value === category);
  const strength = evaluatePasswordStrength(secretPassword);

  const fieldValueMap: Record<VaultStandardFieldKey, string> = {
    card_number: cardNumber,
    cvv2,
    expiry_date: expiryDate,
    account_number: accountNumber,
    iban,
    username,
    secret_password: secretPassword,
    pin_code: pinCode,
    backup_contact: backupContact,
    url,
    recovery_codes: recoveryCodes,
    notes,
  };

  // Show only model-specific fields + any already-filled legacy fields so data is never hidden
  const activeFieldSet = new Set<VaultStandardFieldKey>(spec.fields);
  (Object.keys(fieldValueMap) as VaultStandardFieldKey[]).forEach((key) => {
    if (fieldValueMap[key].trim().length > 0) {
      activeFieldSet.add(key);
    }
  });

  const hasCardTriplet =
    activeFieldSet.has('card_number') ||
    activeFieldSet.has('cvv2') ||
    activeFieldSet.has('expiry_date');
  const hasBankPair =
    activeFieldSet.has('account_number') || activeFieldSet.has('iban');

  const getFieldLabel = (key: VaultStandardFieldKey) =>
    spec.fieldLabels?.[key] ?? DEFAULT_FIELD_LABELS[key];

  const getFieldPlaceholder = (key: VaultStandardFieldKey) =>
    spec.fieldPlaceholders?.[key] ?? DEFAULT_FIELD_PLACEHOLDERS[key];

  const handleAddCustomField = () => {
    setCustomFields((prev) => [...prev, createEmptyCustomField()]);
  };

  const handleUpdateCustomField = (
    id: string,
    patch: Partial<VaultCustomField>
  ) => {
    setCustomFields((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleRemoveCustomField = (id: string) => {
    setCustomFields((prev) => prev.filter((item) => item.id !== id));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const cleanCustomFields = customFields
      .map((field) => ({
        ...field,
        label: field.label.trim(),
      }))
      .filter((field) => field.label.length > 0 || field.value.trim().length > 0);

    await onSubmit({
      title: title.trim(),
      category,
      service_name: serviceName.trim() || null,
      url: url.trim() || null,
      username: username.trim() || null,
      secret_password: secretPassword || null,
      pin_code: pinCode || null,
      card_number: cardNumber.trim() || null,
      iban: iban.trim() || null,
      account_number: accountNumber.trim() || null,
      cvv2: cvv2.trim() || null,
      expiry_date: expiryDate.trim() || null,
      recovery_codes: recoveryCodes.trim() || null,
      backup_contact: backupContact.trim() || null,
      custom_fields: cleanCustomFields,
      notes: notes.trim() || null,
      is_favorite: isFavorite,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label={
        editingEntry
          ? 'ویرایش رکورد گاوصندوق'
          : 'افزودن رکورد جدید به گاوصندوق'
      }
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-700/90 bg-slate-900 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-100">
                {editingEntry
                  ? 'ویرایش رکورد گاوصندوق'
                  : 'افزودن اطلاعات جدید به گاوصندوق'}
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                فیلدها متناسب با قالب انتخاب‌شده نمایش داده می‌شوند و تمام مقادیر رمزنگاری می‌شوند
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

        <form onSubmit={handleFormSubmit} className="p-5 space-y-4 overflow-y-auto">
          {errorMsg && (
            <div className="rounded-lg border border-rose-800/70 bg-rose-950/50 p-3 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Model / Category Selector */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-300">
              مدل و قالب نگهداری اطلاعات
            </span>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 sm:gap-1.5">
              {VAULT_CATEGORIES.map((cat) => (
                <button
                  key={cat.value}
                  type="button"
                  onClick={() => setCategory(cat.value)}
                  className={`min-h-[44px] sm:min-h-0 flex items-center justify-center sm:inline-flex px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg text-xs font-medium border text-center leading-snug break-words sm:whitespace-nowrap transition-colors cursor-pointer ${
                    category === cat.value
                      ? 'bg-teal-500/15 border-teal-500/50 text-teal-100 sm:text-teal-200 ring-1 ring-inset ring-teal-500/30 sm:ring-0'
                      : 'bg-slate-950/80 sm:bg-slate-950/70 border-slate-800 text-slate-200 sm:text-slate-400 hover:text-slate-100 sm:hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            {selectedMeta && (
              <p className="text-[11px] text-slate-400">{selectedMeta.hint}</p>
            )}
          </div>

          {/* Core Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="vault-title"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                عنوان رکورد <span className="text-rose-400">*</span>
              </label>
              <input
                id="vault-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={spec.titlePlaceholder}
                className={INPUT_CLASS}
                required
              />
            </div>

            <div>
              <label
                htmlFor="vault-service"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                {spec.serviceLabel}
              </label>
              <input
                id="vault-service"
                type="text"
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                placeholder={spec.servicePlaceholder}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          {/* Card Triplet (Card Number, CVV2, Expiry) */}
          {hasCardTriplet && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              {activeFieldSet.has('card_number') && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="vault-card-number"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    {getFieldLabel('card_number')}
                  </label>
                  <input
                    id="vault-card-number"
                    type="text"
                    dir="ltr"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    placeholder={getFieldPlaceholder('card_number')}
                    className={MONO_INPUT_CLASS}
                  />
                </div>
              )}
              {activeFieldSet.has('cvv2') && (
                <div>
                  <label
                    htmlFor="vault-cvv2"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    {getFieldLabel('cvv2')}
                  </label>
                  <input
                    id="vault-cvv2"
                    type="text"
                    dir="ltr"
                    value={cvv2}
                    onChange={(e) => setCvv2(e.target.value)}
                    placeholder={getFieldPlaceholder('cvv2')}
                    className={MONO_INPUT_CLASS}
                  />
                </div>
              )}
              {activeFieldSet.has('expiry_date') && (
                <div>
                  <label
                    htmlFor="vault-expiry"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    {getFieldLabel('expiry_date')}
                  </label>
                  <input
                    id="vault-expiry"
                    type="text"
                    dir="ltr"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    placeholder={getFieldPlaceholder('expiry_date')}
                    className={MONO_INPUT_CLASS}
                  />
                </div>
              )}
            </div>
          )}

          {/* Account & IBAN */}
          {hasBankPair && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {activeFieldSet.has('account_number') && (
                <div>
                  <label
                    htmlFor="vault-account-number"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    {getFieldLabel('account_number')}
                  </label>
                  <input
                    id="vault-account-number"
                    type="text"
                    dir="ltr"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    placeholder={getFieldPlaceholder('account_number')}
                    className={MONO_INPUT_CLASS}
                  />
                </div>
              )}
              {activeFieldSet.has('iban') && (
                <div>
                  <label
                    htmlFor="vault-iban"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    {getFieldLabel('iban')}
                  </label>
                  <input
                    id="vault-iban"
                    type="text"
                    dir="ltr"
                    value={iban}
                    onChange={(e) => setIban(e.target.value)}
                    placeholder={getFieldPlaceholder('iban')}
                    className={MONO_INPUT_CLASS}
                  />
                </div>
              )}
            </div>
          )}

          {/* Username & URL / Backup Contact */}
          {(activeFieldSet.has('username') ||
            activeFieldSet.has('url') ||
            activeFieldSet.has('backup_contact')) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {activeFieldSet.has('username') && (
                <div>
                  <label
                    htmlFor="vault-username"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    {getFieldLabel('username')}
                  </label>
                  <input
                    id="vault-username"
                    type="text"
                    dir="ltr"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={getFieldPlaceholder('username')}
                    className={MONO_INPUT_CLASS}
                  />
                </div>
              )}

              {activeFieldSet.has('backup_contact') && (
                <div>
                  <label
                    htmlFor="vault-backup-contact"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    {getFieldLabel('backup_contact')}
                  </label>
                  <input
                    id="vault-backup-contact"
                    type="text"
                    dir="ltr"
                    value={backupContact}
                    onChange={(e) => setBackupContact(e.target.value)}
                    placeholder={getFieldPlaceholder('backup_contact')}
                    className={MONO_INPUT_CLASS}
                  />
                </div>
              )}

              {activeFieldSet.has('url') && (
                <div
                  className={
                    activeFieldSet.has('username') &&
                    activeFieldSet.has('backup_contact')
                      ? 'sm:col-span-2'
                      : ''
                  }
                >
                  <label
                    htmlFor="vault-url"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    {getFieldLabel('url')}
                  </label>
                  <input
                    id="vault-url"
                    type="text"
                    dir="ltr"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder={getFieldPlaceholder('url')}
                    className={MONO_INPUT_CLASS}
                  />
                </div>
              )}
            </div>
          )}

          {/* Password */}
          {activeFieldSet.has('secret_password') && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="vault-password"
                  className="block text-xs font-medium text-slate-300"
                >
                  {getFieldLabel('secret_password')}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setSecretPassword(generateStrongPassword(16));
                    setShowPassword(true);
                  }}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-teal-400 hover:text-teal-300 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>ساخت رمز تصادفی قوی</span>
                </button>
              </div>
              <div className="relative">
                <input
                  id="vault-password"
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  value={secretPassword}
                  onChange={(e) => setSecretPassword(e.target.value)}
                  placeholder={getFieldPlaceholder('secret_password')}
                  className={`${MONO_INPUT_CLASS} pl-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {secretPassword && (
                <div className="flex items-center gap-2 text-[11px]">
                  <div className="flex-1 grid grid-cols-4 gap-1 h-1.5">
                    {[1, 2, 3, 4].map((step) => (
                      <span
                        key={step}
                        className={`rounded-full ${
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
                  <span className="text-slate-400 whitespace-nowrap">
                    قدرت رمز: {strength.label}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* PIN */}
          {activeFieldSet.has('pin_code') && (
            <div>
              <label
                htmlFor="vault-pin"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                {getFieldLabel('pin_code')}
              </label>
              <div className="relative">
                <input
                  id="vault-pin"
                  type={showPin ? 'text' : 'password'}
                  dir="ltr"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  placeholder={getFieldPlaceholder('pin_code')}
                  className={`${MONO_INPUT_CLASS} pl-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPin((p) => !p)}
                  aria-label={showPin ? 'مخفی کردن پین' : 'نمایش پین'}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showPin ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Recovery Codes */}
          {activeFieldSet.has('recovery_codes') && (
            <div>
              <label
                htmlFor="vault-recovery-codes"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                {getFieldLabel('recovery_codes')}
              </label>
              <textarea
                id="vault-recovery-codes"
                rows={
                  category === 'recovery_codes' || category === 'crypto_wallet'
                    ? 4
                    : 3
                }
                dir="ltr"
                value={recoveryCodes}
                onChange={(e) => setRecoveryCodes(e.target.value)}
                placeholder={getFieldPlaceholder('recovery_codes')}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs sm:text-sm font-mono text-slate-100 placeholder:text-xs placeholder:text-slate-500 placeholder:text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
              />
            </div>
          )}

          {/* Dynamic Custom Fields with Secret Toggle */}
          <div className="pt-2 border-t border-slate-800/80 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200">
                فیلدهای سفارشی دلخواه
              </span>
              <button
                type="button"
                onClick={handleAddCustomField}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950/80 hover:bg-slate-800 text-xs font-medium text-teal-300 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن فیلد</span>
              </button>
            </div>

            {customFields.length > 0 && (
              <div className="space-y-2">
                {customFields.map((field, idx) => {
                  const isRevealed = Boolean(revealedCustomIds[field.id]);
                  return (
                    <div
                      key={field.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <div className="sm:col-span-4">
                        <input
                          type="text"
                          aria-label={`عنوان فیلد سفارشی ${idx + 1}`}
                          value={field.label}
                          onChange={(e) =>
                            handleUpdateCustomField(field.id, {
                              label: e.target.value,
                            })
                          }
                          placeholder="نام فیلد (مثلاً سوال امنیتی)"
                          className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-xs placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                        />
                      </div>

                      <div className="sm:col-span-5 relative">
                        <input
                          type={
                            field.is_secret && !isRevealed ? 'password' : 'text'
                          }
                          dir={field.is_secret ? 'ltr' : 'auto'}
                          aria-label={`مقدار فیلد سفارشی ${idx + 1}`}
                          value={field.value}
                          onChange={(e) =>
                            handleUpdateCustomField(field.id, {
                              value: e.target.value,
                            })
                          }
                          placeholder="مقدار فیلد"
                          className={`w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-xs placeholder:text-slate-500 placeholder:text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                            field.is_secret ? 'font-mono pl-8' : ''
                          }`}
                        />
                        {field.is_secret && (
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedCustomIds((prev) => ({
                                ...prev,
                                [field.id]: !prev[field.id],
                              }))
                            }
                            aria-label={isRevealed ? 'مخفی کردن مقدار' : 'نمایش مقدار'}
                            className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                          >
                            {isRevealed ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      <div className="sm:col-span-3 flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateCustomField(field.id, {
                              is_secret: !field.is_secret,
                            })
                          }
                          aria-pressed={field.is_secret}
                          title={
                            field.is_secret
                              ? 'این فیلد محرمانه (Secret) است و به صورت مخفی نمایش داده می‌شود'
                              : 'فیلد معمولی (برای محرمانه کردن کلیک کنید)'
                          }
                          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-2.5 min-h-[38px] rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            field.is_secret
                              ? 'border-amber-500/45 bg-amber-500/12 text-amber-300'
                              : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {field.is_secret ? (
                            <>
                              <Lock className="w-3 h-3 shrink-0" />
                              <span>محرمانه</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3 h-3 shrink-0" />
                              <span>معمولی</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleRemoveCustomField(field.id)}
                          aria-label="حذف فیلد"
                          className="p-2 min-h-[38px] rounded-lg border border-slate-800 text-slate-400 hover:text-rose-300 hover:border-rose-800/60 hover:bg-rose-950/30 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Notes */}
          {activeFieldSet.has('notes') && (
            <div>
              <label
                htmlFor="vault-notes"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                {getFieldLabel('notes')}
              </label>
              <textarea
                id="vault-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={getFieldPlaceholder('notes')}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-xs placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setIsFavorite((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                isFavorite
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Star
                className={`w-3.5 h-3.5 ${isFavorite ? 'fill-amber-400 text-amber-400' : ''}`}
              />
              <span>مورد برگزیده</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-700 text-xs sm:text-sm font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-teal-600 text-xs sm:text-sm font-semibold text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
              >
                {saving
                  ? 'در حال ذخیره...'
                  : editingEntry
                  ? 'ذخیره تغییرات'
                  : 'ثبت در گاوصندوق'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
