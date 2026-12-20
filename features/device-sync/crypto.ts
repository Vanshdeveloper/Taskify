import type { EncryptedEnvelope } from './types';

function getWebCrypto(): Crypto {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    throw new Error('Web Crypto API is unavailable in this environment.');
  }
  return globalThis.crypto;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

export function base64ToBytes(base64: string): Uint8Array {
  if (typeof atob === 'function') {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export function generateRandomId(prefix = 'id'): string {
  const cryptoApi = getWebCrypto();
  const bytes = new Uint8Array(12);
  cryptoApi.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

/**
 * Generates a cryptographically random 6-digit pairing code (e.g. "482913").
 */
export function generateSixDigitCode(): string {
  const cryptoApi = getWebCrypto();
  const arr = new Uint32Array(1);
  cryptoApi.getRandomValues(arr);
  const num = arr[0] % 1_000_000;
  return String(num).padStart(6, '0');
}

export function generateSecretKeyBase64(): string {
  const cryptoApi = getWebCrypto();
  const raw = new Uint8Array(32); // 256-bit AES-GCM key
  cryptoApi.getRandomValues(raw);
  return bytesToBase64(raw);
}

export async function sha256Hex(input: string): Promise<string> {
  const cryptoApi = getWebCrypto();
  const data = new TextEncoder().encode(input);
  const digest = await cryptoApi.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function importAesKeyFromBase64(secretKeyBase64: string): Promise<CryptoKey> {
  const cryptoApi = getWebCrypto();
  const raw = base64ToBytes(secretKeyBase64);
  if (raw.length !== 32) {
    throw new Error('Invalid AES-256 key length.');
  }
  return cryptoApi.subtle.importKey(
    'raw',
    toArrayBuffer(raw),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Derives a temporary AES-256-GCM key from the one-time 6-digit pairing code.
 * Used exclusively during the first-time pairing handshake.
 */
export async function derivePairingKeyFromCode(code: string, saltContext = 'taskify-pair-v1'): Promise<CryptoKey> {
  const cryptoApi = getWebCrypto();
  const normalized = code.replace(/\D/g, '');
  if (normalized.length !== 6) {
    throw new Error('Pairing code must be exactly 6 digits.');
  }
  const encoder = new TextEncoder();
  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    encoder.encode(`taskify:${normalized}`),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const salt = await cryptoApi.subtle.digest('SHA-256', encoder.encode(saltContext));
  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 60_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptJsonWithKey(
  payload: unknown,
  key: CryptoKey
): Promise<{ iv: string; ciphertext: string }> {
  const cryptoApi = getWebCrypto();
  const ivBytes = new Uint8Array(12);
  cryptoApi.getRandomValues(ivBytes);
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = await cryptoApi.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(ivBytes) },
    key,
    plaintext
  );
  return {
    iv: bytesToBase64(ivBytes),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptJsonWithKey<T>(
  ivBase64: string,
  ciphertextBase64: string,
  key: CryptoKey
): Promise<T> {
  const cryptoApi = getWebCrypto();
  const iv = base64ToBytes(ivBase64);
  const ciphertext = base64ToBytes(ciphertextBase64);
  const decrypted = await cryptoApi.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext)
  );
  const json = new TextDecoder().decode(decrypted);
  return JSON.parse(json) as T;
}

export async function sealSyncEnvelope(
  roomIdHash: string,
  senderId: string,
  secretKeyBase64: string,
  message: unknown
): Promise<EncryptedEnvelope> {
  const key = await importAesKeyFromBase64(secretKeyBase64);
  const { iv, ciphertext } = await encryptJsonWithKey(message, key);
  return {
    v: 1,
    roomIdHash,
    senderId,
    iv,
    ciphertext,
    ts: Date.now(),
  };
}

export async function openSyncEnvelope<T>(
  envelope: EncryptedEnvelope,
  expectedRoomIdHash: string,
  secretKeyBase64: string
): Promise<T> {
  if (!envelope || envelope.v !== 1 || envelope.roomIdHash !== expectedRoomIdHash) {
    throw new Error('Envelope room mismatch or unsupported version.');
  }
  const key = await importAesKeyFromBase64(secretKeyBase64);
  return decryptJsonWithKey<T>(envelope.iv, envelope.ciphertext, key);
}
