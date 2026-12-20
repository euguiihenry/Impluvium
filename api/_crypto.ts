import crypto from 'node:crypto';

declare const process: { env: Record<string, string | undefined> };

const CURRENT_VERSION = 'v1';

/**
 * Parses and strictly validates a 32-byte AES-256 encryption key from env.
 * Accepts 64-char hex or base64 decoding to exactly 32 bytes.
 * Fails closed (throws) when missing or invalid.
 */
export function resolveEncryptionKey(envName = 'GOOGLE_TOKEN_ENCRYPTION_KEY'): Buffer {
  const raw = (process.env[envName] || '').trim();
  if (!raw) {
    throw new Error(`${envName} não configurada.`);
  }

  let key: Buffer | null = null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    key = Buffer.from(raw, 'hex');
  } else {
    const decoded = Buffer.from(raw, 'base64');
    if (decoded.length === 32) {
      key = decoded;
    }
  }

  if (!key || key.length !== 32) {
    throw new Error(`${envName} inválida: esperado 32 bytes (hex de 64 chars ou base64).`);
  }
  return key;
}

/**
 * Encrypts a secret using AES-256-GCM with a random 12-byte IV.
 * Output format: `v1:<iv_b64>:<tag_b64>:<ciphertext_b64>`.
 */
export function encryptSecret(plaintext: string, keyOverride?: Buffer): string {
  const key = keyOverride ?? resolveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${CURRENT_VERSION}:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypts a `v1:<iv_b64>:<tag_b64>:<ciphertext_b64>` secret.
 * Also rejects plaintext tokens (no silent fallback).
 */
export function decryptSecret(stored: string, keyOverride?: Buffer): string {
  const trimmed = stored.trim();
  const parts = trimmed.split(':');
  if (parts.length !== 4 || parts[0] !== CURRENT_VERSION) {
    throw new Error('Formato de segredo criptografado inválido ou legado não migrado.');
  }
  const key = keyOverride ?? resolveEncryptionKey();
  const [, ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(dataB64, 'base64');
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('Parâmetros AES-GCM inválidos.');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

export function isEncryptedV1(value: string | null | undefined): boolean {
  if (!value) return false;
  const parts = value.trim().split(':');
  return parts.length === 4 && parts[0] === CURRENT_VERSION;
}
