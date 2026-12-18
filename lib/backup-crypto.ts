import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { deriveServerSubkey } from '@/lib/vault-crypto';
import type { AppBackupPayload, EncryptedBackupEnvelope } from '@/types/finance';

const PASSWORD_ENVELOPE_FORMAT = 'hesabyar-encrypted-backup';
const PASSWORD_ENVELOPE_AAD = Buffer.from('hesabyar-encrypted-backup:v1', 'utf8');

const SERVER_AUTO_FORMAT = 'hesabyar-server-auto-backup';
const SERVER_AUTO_AAD = Buffer.from('hesabyar-server-auto-backup:v1', 'utf8');

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_DK_LEN = 32;

export class BackupCryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupCryptoError';
  }
}

export interface ServerAutoBackupEnvelope {
  app: 'hesabyar';
  format: 'hesabyar-server-auto-backup';
  version: 1;
  cipher: 'aes-256-gcm';
  iv: string;
  tag: string;
  ciphertext: string;
  includes_vault: boolean;
  exported_at: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isEncryptedBackupEnvelope(
  raw: unknown
): raw is EncryptedBackupEnvelope {
  if (!isPlainObject(raw)) return false;
  return (
    raw.app === 'hesabyar' &&
    raw.format === PASSWORD_ENVELOPE_FORMAT &&
    raw.version === 1
  );
}

export function encryptBackupWithPassword(
  payload: AppBackupPayload,
  password: string
): EncryptedBackupEnvelope {
  if (typeof password !== 'string' || password.length < 6) {
    throw new BackupCryptoError('رمز عبور فایل بکاپ باید حداقل ۶ کاراکتر باشد.');
  }
  if (password.length > 256) {
    throw new BackupCryptoError('طول رمز عبور فایل بکاپ بیش از حد مجاز است.');
  }

  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, SCRYPT_DK_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(PASSWORD_ENVELOPE_AAD);

  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    app: 'hesabyar',
    format: PASSWORD_ENVELOPE_FORMAT,
    version: 1,
    cipher: 'aes-256-gcm',
    kdf: 'scrypt',
    kdf_params: {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      salt: salt.toString('hex'),
      dkLen: SCRYPT_DK_LEN,
    },
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    ciphertext: encrypted.toString('base64'),
    includes_vault: Boolean(
      payload.data.vault_entries && payload.data.vault_entries.length > 0
    ),
    exported_at: payload.exported_at,
  };
}

export function decryptBackupWithPassword(
  rawEnvelope: unknown,
  password: string
): unknown {
  if (!isEncryptedBackupEnvelope(rawEnvelope)) {
    throw new BackupCryptoError('فرمت فایل بکاپ رمزنگاری‌شده معتبر نیست.');
  }
  if (typeof password !== 'string' || password.length === 0) {
    throw new BackupCryptoError('برای باز کردن فایل بکاپ رمزنگاری‌شده، وارد کردن رمز عبور الزامی است.');
  }

  const env = rawEnvelope;
  if (
    env.cipher !== 'aes-256-gcm' ||
    env.kdf !== 'scrypt' ||
    !isPlainObject(env.kdf_params)
  ) {
    throw new BackupCryptoError('الگوریتم رمزنگاری این فایل پشتیبانی نمی‌شود.');
  }

  const { N, r, p, salt, dkLen } = env.kdf_params;
  if (
    !Number.isInteger(N) ||
    N < 1024 ||
    N > 65536 ||
    !Number.isInteger(r) ||
    r < 1 ||
    r > 16 ||
    !Number.isInteger(p) ||
    p < 1 ||
    p > 4 ||
    dkLen !== 32 ||
    typeof salt !== 'string' ||
    !/^[0-9a-f]{32,64}$/i.test(salt) ||
    typeof env.iv !== 'string' ||
    !/^[0-9a-f]{24}$/i.test(env.iv) ||
    typeof env.tag !== 'string' ||
    !/^[0-9a-f]{32}$/i.test(env.tag) ||
    typeof env.ciphertext !== 'string' ||
    env.ciphertext.length === 0
  ) {
    throw new BackupCryptoError('ساختار پارامترهای امنیتی فایل بکاپ نامعتبر است.');
  }

  try {
    const saltBuf = Buffer.from(salt, 'hex');
    const ivBuf = Buffer.from(env.iv, 'hex');
    const tagBuf = Buffer.from(env.tag, 'hex');
    const cipherBuf = Buffer.from(env.ciphertext, 'base64');

    const key = crypto.scryptSync(password, saltBuf, dkLen, {
      N,
      r,
      p,
      maxmem: 128 * 1024 * 1024,
    });

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, ivBuf);
    decipher.setAAD(PASSWORD_ENVELOPE_AAD);
    decipher.setAuthTag(tagBuf);

    const decrypted = Buffer.concat([
      decipher.update(cipherBuf),
      decipher.final(),
    ]);

    return JSON.parse(decrypted.toString('utf8')) as unknown;
  } catch {
    throw new BackupCryptoError(
      'رمز عبور اشتباه است یا فایل بکاپ خراب و دستکاری شده است.'
    );
  }
}

export function encryptServerAutoBackup(
  db: Database.Database,
  payload: AppBackupPayload
): ServerAutoBackupEnvelope {
  const key = deriveServerSubkey(db, 'hesabyar-auto-backup-aes-256-gcm-v1');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(SERVER_AUTO_AAD);

  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    app: 'hesabyar',
    format: SERVER_AUTO_FORMAT,
    version: 1,
    cipher: 'aes-256-gcm',
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    ciphertext: encrypted.toString('base64'),
    includes_vault: Boolean(
      payload.data.vault_entries && payload.data.vault_entries.length > 0
    ),
    exported_at: payload.exported_at,
  };
}

export function decryptServerAutoBackup(
  db: Database.Database,
  rawEnvelope: unknown
): unknown {
  if (
    !isPlainObject(rawEnvelope) ||
    rawEnvelope.app !== 'hesabyar' ||
    rawEnvelope.format !== SERVER_AUTO_FORMAT ||
    rawEnvelope.version !== 1 ||
    rawEnvelope.cipher !== 'aes-256-gcm' ||
    typeof rawEnvelope.iv !== 'string' ||
    !/^[0-9a-f]{24}$/i.test(rawEnvelope.iv) ||
    typeof rawEnvelope.tag !== 'string' ||
    !/^[0-9a-f]{32}$/i.test(rawEnvelope.tag) ||
    typeof rawEnvelope.ciphertext !== 'string'
  ) {
    throw new BackupCryptoError('ساختار فایل بکاپ خودکار سرور نامعتبر است.');
  }

  try {
    const key = deriveServerSubkey(db, 'hesabyar-auto-backup-aes-256-gcm-v1');
    const ivBuf = Buffer.from(rawEnvelope.iv, 'hex');
    const tagBuf = Buffer.from(rawEnvelope.tag, 'hex');
    const cipherBuf = Buffer.from(rawEnvelope.ciphertext, 'base64');

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, ivBuf);
    decipher.setAAD(SERVER_AUTO_AAD);
    decipher.setAuthTag(tagBuf);

    const decrypted = Buffer.concat([
      decipher.update(cipherBuf),
      decipher.final(),
    ]);

    return JSON.parse(decrypted.toString('utf8')) as unknown;
  } catch {
    throw new BackupCryptoError(
      'رمزگشایی فایل بکاپ خودکار سرور ناموفق بود. ممکن است کلید سرور تغییر کرده باشد.'
    );
  }
}
