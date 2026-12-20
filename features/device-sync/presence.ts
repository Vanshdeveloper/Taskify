import {
  AUTO_SYNC_COOLDOWN_MS,
  PRESENCE_OFFLINE_TIMEOUT_MS,
  type SyncConnectionState,
} from './types';

export interface PeerPresenceEntry {
  lastHeartbeatAt: number;
  online: boolean;
  lastAutoSyncAt: number;
}

/**
 * Determines whether a peer should currently be displayed as online.
 */
export function isPeerCurrentlyOnline(
  entry: PeerPresenceEntry | undefined,
  now = Date.now(),
  timeoutMs = PRESENCE_OFFLINE_TIMEOUT_MS
): boolean {
  if (!entry || !entry.online) return false;
  return now - entry.lastHeartbeatAt <= timeoutMs;
}

/**
 * Decides whether receiving a presence packet should trigger an automatic
 * catch-up sync without waiting for the user to tap Sync.
 */
export function shouldTriggerAutoSync(params: {
  wasOnline: boolean;
  peerPendingChanges: number;
  localPendingChanges: number;
  lastAutoSyncAt: number;
  now?: number;
  cooldownMs?: number;
}): boolean {
  const now = params.now ?? Date.now();
  const cooldownMs = params.cooldownMs ?? AUTO_SYNC_COOLDOWN_MS;
  if (now - params.lastAutoSyncAt < cooldownMs) return false;
  if (!params.wasOnline) return true;
  if (params.peerPendingChanges > 0) return true;
  if (params.localPendingChanges > 0) return true;
  return false;
}

/**
 * Concise, human-readable status line for Settings / Inspector rows.
 */
export function formatDeviceSyncSummary(params: {
  isPaired: boolean;
  peerCount: number;
  onlineCount: number;
  pendingChanges: number;
  state: SyncConnectionState;
}): string {
  if (!params.isPaired) {
    return 'Sync phone, tablet, or PC';
  }
  if (params.state === 'syncing') {
    return 'Syncing...';
  }
  if (params.onlineCount > 0) {
    if (params.peerCount > 1 && params.onlineCount < params.peerCount) {
      return `${params.onlineCount}/${params.peerCount} online`;
    }
    return `${params.onlineCount} online`;
  }
  if (params.pendingChanges > 0) {
    return `Offline · ${params.pendingChanges} waiting`;
  }
  return 'Offline';
}

/**
 * Builds a deduplicated, prioritized list of candidate LAN endpoints so a device
 * can recover automatically if its saved IP went stale after a router DHCP change.
 */
export function collectEndpointCandidates(values: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const cleaned = (raw ?? '').trim();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
  }
  return out;
}

/**
 * Detects a zombie/half-open mobile WebSocket: claims OPEN but has received
 * zero frames past `staleMs` while the peer appears offline.
 */
export function shouldForceSocketRecycle(params: {
  lanConnected: boolean;
  hasOnlinePeer: boolean;
  lastSocketActivityAt: number;
  now?: number;
  staleMs?: number;
}): boolean {
  if (!params.lanConnected || params.hasOnlinePeer) return false;
  const now = params.now ?? Date.now();
  const staleMs = params.staleMs ?? 20_000;
  return now - params.lastSocketActivityAt > staleMs;
}
