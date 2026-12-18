import crypto from 'node:crypto';
import type Database from 'better-sqlite3';

const ENCRYPTED_PREFIX = 'enc:v1:';
const HASH_PREFIX = 'hmac:v1:';

interface DerivedVaultKeys {
  aesKey: Buffer;
  hmacKey: Buffer;
}

function getOrCreateMasterKeyBytes(db: Database.Database): Buffer {
  const envKey = process.env.VAULT_ENCRYPTION_KEY?.trim();
  if (envKey && envKey.length >= 16) {
    return crypto.createHash('sha256').update(envKey, 'utf8').digest();
  }

  const row = db
    .prepare('SELECT id, vault_key_secret FROM auth_users ORDER BY id ASC LIMIT 1')
    .get() as { id: number; vault_key_secret?: string | null } | undefined;

  if (row?.vault_key_secret && /^[0-9a-f]{64}$/i.test(row.vault_key_secret)) {
    return Buffer.from(row.vault_key_secret, 'hex');
  }

  const generatedHex = crypto.randomBytes(32).toString('hex');
  if (row) {
    db.prepare(
      `UPDATE auth_users
       SET vault_key_secret = ?
       WHERE id = ? AND (vault_key_secret IS NULL OR vault_key_secret = '')`
    ).run(generatedHex, row.id);

    const updated = db
      .prepare('SELECT vault_key_secret FROM auth_users WHERE id = ?')
      .get(row.id) as { vault_key_secret?: string | null } | undefined;

    if (updated?.vault_key_secret && /^[0-9a-f]{64}$/i.test(updated.vault_key_secret)) {
      return Buffer.from(updated.vault_key_secret, 'hex');
    }
  }

  return Buffer.from(generatedHex, 'hex');
}

export function deriveServerSubkey(
  db: Database.Database,
  infoLabel: string
): Buffer {
  const ikm = getOrCreateMasterKeyBytes(db);
  const salt = Buffer.from('hesabyar-vault-subkeys-salt', 'utf8');
  return Buffer.from(
    crypto.hkdfSync('sha256', ikm, salt, Buffer.from(infoLabel, 'utf8'), 32)
  );
}

function deriveVaultKeys(db: Database.Database): DerivedVaultKeys {
  const aesKey = deriveServerSubkey(db, 'aes-256-gcm-v1');
  const hmacKey = deriveServerSubkey(db, 'hmac-sha256-v1');

  return { aesKey, hmacKey };
}

export function isEncryptedVaultValue(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(ENCRYPTED_PREFIX);
}

export function encryptVaultField(
  db: Database.Database,
  plaintext: string | null | undefined
): string | null {
  if (plaintext === undefined || plaintext === null || plaintext.length === 0) {
    return null;
  }
  if (isEncryptedVaultValue(plaintext)) {
    return plaintext;
  }

  const { aesKey } = deriveVaultKeys(db);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return `${ENCRYPTED_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptVaultField(
  db: Database.Database,
  stored: string | null | undefined
): string | null {
  if (stored === undefined || stored === null || stored.length === 0) {
    return null;
  }
  if (!stored.startsWith(ENCRYPTED_PREFIX)) {
    // Graceful fallback for legacy plaintext rows before migration
    return stored;
  }

  const payload = stored.slice(ENCRYPTED_PREFIX.length);
  const parts = payload.split(':');
  if (parts.length !== 3) {
    return null;
  }

  const [ivHex, tagHex, cipherHex] = parts;
  if (!ivHex || !tagHex || !cipherHex) {
    return null;
  }

  try {
    const { aesKey } = deriveVaultKeys(db);
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const ciphertext = Buffer.from(cipherHex, 'hex');

    const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function hashVaultFingerprint(
  db: Database.Database,
  parts: Array<string | null | undefined>
): string {
  const { hmacKey } = deriveVaultKeys(db);
  const normalized = parts.map((p) => (p ?? '').trim()).join('\u001f');
  const digest = crypto
    .createHmac('sha256', hmacKey)
    .update(normalized, 'utf8')
    .digest('hex');
  return `${HASH_PREFIX}${digest}`;
}
