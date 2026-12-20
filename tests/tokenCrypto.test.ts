import crypto from 'node:crypto';
import { describe, it, expect } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  isEncryptedV1,
  resolveEncryptionKey,
} from '../api/_crypto';

describe('api/_crypto (IMP-03)', () => {
  const validKey = crypto.randomBytes(32);

  it('encrypts and decrypts using v1:iv:tag:ciphertext with random IVs', () => {
    const plain = 'refresh_token_example_value';
    const c1 = encryptSecret(plain, validKey);
    const c2 = encryptSecret(plain, validKey);
    expect(isEncryptedV1(c1)).toBe(true);
    expect(c1).not.toBe(c2);
    expect(decryptSecret(c1, validKey)).toBe(plain);
    expect(decryptSecret(c2, validKey)).toBe(plain);
  });

  it('fails closed on tampered ciphertext or plaintext legacy values', () => {
    const c = encryptSecret('secret', validKey);
    const parts = c.split(':');
    parts[3] = Buffer.from('tampered').toString('base64');
    expect(() => decryptSecret(parts.join(':'), validKey)).toThrow();
    expect(() => decryptSecret('plaintext-legacy-token', validKey)).toThrow();
    expect(() => decryptSecret('enc:v1:abc:def:ghi', validKey)).toThrow();
  });

  it('fails closed when encryption key is missing or not 32 bytes', () => {
    const prev = process.env.TEST_MISSING_KEY;
    delete process.env.TEST_MISSING_KEY;
    expect(() => resolveEncryptionKey('TEST_MISSING_KEY')).toThrow();
    process.env.TEST_MISSING_KEY = 'too-short';
    expect(() => resolveEncryptionKey('TEST_MISSING_KEY')).toThrow();
    process.env.TEST_MISSING_KEY = validKey.toString('hex');
    expect(resolveEncryptionKey('TEST_MISSING_KEY').length).toBe(32);
    if (prev !== undefined) process.env.TEST_MISSING_KEY = prev;
    else delete process.env.TEST_MISSING_KEY;
  });
});
