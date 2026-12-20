import {
  decryptJsonWithKey,
  derivePairingKeyFromCode,
  encryptJsonWithKey,
  sha256Hex,
} from './crypto';
import {
  PAIRING_CODE_TTL_MS,
  type PairingAcceptEnvelope,
  type PairingAcceptPayload,
  type PairingOfferEnvelope,
  type PairingOfferPayload,
  type SyncIdentity,
} from './types';

export function normalizeSixDigitCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, 6);
}

export function isValidSixDigitCode(input: string): boolean {
  return /^\d{6}$/.test(normalizeSixDigitCode(input));
}

export function formatSixDigitCode(code: string): string {
  const clean = normalizeSixDigitCode(code);
  if (clean.length <= 3) return clean;
  return `${clean.slice(0, 3)} ${clean.slice(3)}`;
}

/**
 * Computes a short pairing tag from the 6-digit code so devices can locate
 * each other's one-time pairing message on the local channel without revealing
 * the code directly in plaintext.
 */
export async function computePairTag(code: string): Promise<string> {
  const normalized = normalizeSixDigitCode(code);
  const full = await sha256Hex(`taskify-pair-tag:${normalized}`);
  return full.slice(0, 24);
}

export async function createPairingOfferEnvelope(
  code: string,
  roomId: string,
  secretKeyBase64: string,
  hostIdentity: SyncIdentity,
  endpoint?: string,
  ttlMs = PAIRING_CODE_TTL_MS
): Promise<PairingOfferEnvelope> {
  const now = Date.now();
  const pairTag = await computePairTag(code);
  const key = await derivePairingKeyFromCode(code);
  const payload: PairingOfferPayload = {
    roomId,
    secretKeyBase64,
    hostPeer: {
      id: hostIdentity.deviceId,
      name: hostIdentity.deviceName,
      platform: hostIdentity.platform,
      endpoint: endpoint?.trim() || undefined,
    },
    issuedAt: now,
    expiresAt: now + ttlMs,
  };
  const { iv, ciphertext } = await encryptJsonWithKey(payload, key);
  return {
    v: 1,
    kind: 'PAIR_OFFER',
    pairTag,
    senderId: hostIdentity.deviceId,
    iv,
    ciphertext,
    expiresAt: payload.expiresAt,
  };
}

export async function openPairingOfferEnvelope(
  code: string,
  envelope: PairingOfferEnvelope,
  now = Date.now()
): Promise<PairingOfferPayload> {
  if (!envelope || envelope.v !== 1 || envelope.kind !== 'PAIR_OFFER') {
    throw new Error('Invalid pairing offer.');
  }
  const expectedTag = await computePairTag(code);
  if (envelope.pairTag !== expectedTag) {
    throw new Error('Pairing code does not match this device.');
  }
  if (now > envelope.expiresAt) {
    throw new Error('This 6-digit pairing code has expired. Generate a new one.');
  }
  const key = await derivePairingKeyFromCode(code);
  const payload = await decryptJsonWithKey<PairingOfferPayload>(
    envelope.iv,
    envelope.ciphertext,
    key
  );
  if (now > payload.expiresAt) {
    throw new Error('This 6-digit pairing code has expired. Generate a new one.');
  }
  return payload;
}

export async function createPairingAcceptEnvelope(
  code: string,
  joinerIdentity: SyncIdentity,
  endpoint?: string
): Promise<PairingAcceptEnvelope> {
  const pairTag = await computePairTag(code);
  const key = await derivePairingKeyFromCode(code);
  const payload: PairingAcceptPayload = {
    joinerPeer: {
      id: joinerIdentity.deviceId,
      name: joinerIdentity.deviceName,
      platform: joinerIdentity.platform,
      endpoint: endpoint?.trim() || undefined,
    },
    acceptedAt: Date.now(),
  };
  const { iv, ciphertext } = await encryptJsonWithKey(payload, key);
  return {
    v: 1,
    kind: 'PAIR_ACCEPT',
    pairTag,
    senderId: joinerIdentity.deviceId,
    iv,
    ciphertext,
  };
}

export async function openPairingAcceptEnvelope(
  code: string,
  envelope: PairingAcceptEnvelope
): Promise<PairingAcceptPayload> {
  if (!envelope || envelope.v !== 1 || envelope.kind !== 'PAIR_ACCEPT') {
    throw new Error('Invalid pairing response.');
  }
  const expectedTag = await computePairTag(code);
  if (envelope.pairTag !== expectedTag) {
    throw new Error('Pairing response code mismatch.');
  }
  const key = await derivePairingKeyFromCode(code);
  return decryptJsonWithKey<PairingAcceptPayload>(
    envelope.iv,
    envelope.ciphertext,
    key
  );
}
