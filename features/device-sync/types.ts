export type SyncEntityTable =
  | 'tasks'
  | 'habits'
  | 'habitLogs'
  | 'transactions'
  | 'scratchcards'
  | 'settings';

export type SyncPeerPlatform = 'ios' | 'android' | 'web' | 'desktop';

export type SyncConnectionState =
  | 'unpaired'
  | 'idle'
  | 'connecting'
  | 'syncing'
  | 'offline'
  | 'error';

export type InitialMergeStrategy = 'merge' | 'keep-local' | 'use-remote';

export interface SyncPeerInfo {
  id: string;
  name: string;
  platform: SyncPeerPlatform;
  roomId: string;
  endpoint?: string;
  pairedAt: number;
  lastSeenAt: number;
  lastSyncedAt?: number;
  trusted: boolean;
}

export interface SyncIdentity {
  deviceId: string;
  deviceName: string;
  platform: SyncPeerPlatform;
}

export interface SyncCredentials {
  roomId: string;
  roomIdHash: string;
  secretKeyBase64: string;
  preferredEndpoint?: string;
  createdAt: number;
}

export interface EncryptedEnvelope {
  v: 1;
  roomIdHash: string;
  senderId: string;
  iv: string;
  ciphertext: string;
  ts: number;
}

export interface SyncRecordPayload {
  id: string;
  data: Record<string, any>;
  updatedAt: number;
  deletedAt?: number;
  updatedBy?: string;
}

export interface SyncDeltaBundle {
  tasks: SyncRecordPayload[];
  habits: SyncRecordPayload[];
  habitLogs: SyncRecordPayload[];
  transactions: SyncRecordPayload[];
  scratchcards: SyncRecordPayload[];
  settings: SyncRecordPayload[];
}

export type SyncWireMessage =
  | {
      type: 'SYNC_HELLO';
      peer: Omit<SyncPeerInfo, 'roomId' | 'pairedAt' | 'trusted'>;
      since: number;
    }
  | {
      type: 'SYNC_PING';
      peer: Omit<SyncPeerInfo, 'roomId' | 'pairedAt' | 'trusted'>;
      since: number;
      pendingChanges: number;
    }
  | {
      type: 'SYNC_PONG';
      peer: Omit<SyncPeerInfo, 'roomId' | 'pairedAt' | 'trusted'>;
      since: number;
      pendingChanges: number;
    }
  | {
      type: 'SYNC_BYE';
      peerId: string;
    }
  | {
      type: 'SYNC_REQUEST_FULL';
      peerId: string;
    }
  | {
      type: 'SYNC_DELTAS';
      peer: Omit<SyncPeerInfo, 'roomId' | 'pairedAt' | 'trusted'>;
      bundle: SyncDeltaBundle;
      isFullSnapshot?: boolean;
      cursor: number;
    }
  | {
      type: 'SYNC_ACK';
      peerId: string;
      cursor: number;
    }
  | {
      type: 'SYNC_UNPAIR';
      peerId: string;
    };

export interface PairingOfferEnvelope {
  v: 1;
  kind: 'PAIR_OFFER';
  /** Public pairing channel tag derived from the 6-digit code */
  pairTag: string;
  senderId: string;
  iv: string;
  ciphertext: string;
  expiresAt: number;
}

export interface PairingOfferPayload {
  roomId: string;
  secretKeyBase64: string;
  hostPeer: {
    id: string;
    name: string;
    platform: SyncPeerPlatform;
    endpoint?: string;
  };
  issuedAt: number;
  expiresAt: number;
}

export interface PairingAcceptEnvelope {
  v: 1;
  kind: 'PAIR_ACCEPT';
  pairTag: string;
  senderId: string;
  iv: string;
  ciphertext: string;
}

export interface PairingAcceptPayload {
  joinerPeer: {
    id: string;
    name: string;
    platform: SyncPeerPlatform;
    endpoint?: string;
  };
  acceptedAt: number;
}

export interface SyncPeerStatus extends SyncPeerInfo {
  online: boolean;
}

export interface SyncStatusSnapshot {
  state: SyncConnectionState;
  isPaired: boolean;
  peers: SyncPeerStatus[];
  onlineCount: number;
  pendingChanges: number;
  lastSyncedAt: number | null;
  lastError: string | null;
  activePairingCode: string | null;
  pairingExpiresAt: number | null;
  localEndpoint: string;
  hubDisplayAddress: string;
  lanConnected: boolean;
  relayUrl: string;
  relayMode: 'websocket' | 'webdav' | null;
  relayUsername: string;
  lastRelaySyncAt: number | null;
}

/**
 * Portable user preferences safe to sync across phone, tablet, and desktop.
 * Hardware- and device-specific preferences are intentionally excluded.
 */
export const SYNCED_SETTING_KEYS: ReadonlySet<string> = new Set([
  'userName',
  'monthlyBudget',
  'currency',
  'currencyExplicit',
  'darkMode',
  'theme',
  'appAesthetic',
  'navbarHeight',
  'navbarGlass',
  'surfaceMaterial',
]);

export const DEVICE_LOCAL_SETTING_KEYS: ReadonlySet<string> = new Set([
  'hapticFeedback',
  'hapticSound',
  'hapticIntensity',
  'focusBlockedApps',
  'focusLockEnabled',
  'focusLockStrictMode',
  'focusEdgeProgress',
  'focusAutoDim',
  'focusEdgeRadius',
  'focusEdgeInset',
  'focusTileAutoStartTimer',
  'hasSeenTour',
]);

export const PAIRING_CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const PRESENCE_PING_INTERVAL_MS = 6_000; // 6s heartbeat
export const PRESENCE_OFFLINE_TIMEOUT_MS = 16_000; // 16s without heartbeat => offline
export const AUTO_SYNC_COOLDOWN_MS = 2_000; // avoid duplicate burst when both peers reconnect simultaneously
export const SYNC_BROADCAST_CHANNEL = 'taskify-local-sync';
