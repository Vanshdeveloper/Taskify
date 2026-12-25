import { Capacitor } from '@capacitor/core';
import { db } from '../../src/db';
import { sanitizeNoteHtml } from '../../src/utils/sanitizeHtml';
import {
  generateRandomId,
  generateSecretKeyBase64,
  generateSixDigitCode,
  openSyncEnvelope,
  sealSyncEnvelope,
  sha256Hex,
} from './crypto';
import {
  countDeltaRecords,
  createEmptyDeltaBundle,
  filterPortableSettings,
  isSyncableSettingKey,
  mergeRecord,
  toSyncPayload,
} from './merge';
import {
  computePairTag,
  createPairingAcceptEnvelope,
  createPairingOfferEnvelope,
  isValidSixDigitCode,
  normalizeSixDigitCode,
  openPairingAcceptEnvelope,
  openPairingOfferEnvelope,
} from './pairing';
import {
  CompositeLocalTransport,
  formatDisplayAddress,
  normalizeLanEndpoint,
  type TransportPacket,
} from './transport';
import {
  collectEndpointCandidates,
  isPeerCurrentlyOnline,
  shouldForceSocketRecycle,
  shouldTriggerAutoSync,
  type PeerPresenceEntry,
} from './presence';
import {
  classifyRelayUrl,
  normalizeRelayUrl,
  pullWebDavSnapshot,
  pushWebDavSnapshot,
  type RelayConfig,
} from './relay';
import {
  PAIRING_CODE_TTL_MS,
  PRESENCE_OFFLINE_TIMEOUT_MS,
  PRESENCE_PING_INTERVAL_MS,
  type EncryptedEnvelope,
  type InitialMergeStrategy,
  type PairingOfferEnvelope,
  type SyncConnectionState,
  type SyncCredentials,
  type SyncDeltaBundle,
  type SyncEntityTable,
  type SyncIdentity,
  type SyncPeerInfo,
  type SyncPeerPlatform,
  type SyncPeerStatus,
  type SyncStatusSnapshot,
  type SyncWireMessage,
} from './types';

const META_IDENTITY = 'identity';
const META_CREDENTIALS = 'credentials';
const META_LAST_SYNCED_AT = 'lastSyncedAt';
const META_LOCAL_ENDPOINT = 'localEndpoint';
const META_RELAY_CONFIG = 'relayConfig';

const ALL_TABLES: SyncEntityTable[] = [
  'tasks',
  'habits',
  'habitLogs',
  'transactions',
  'scratchcards',
  'settings',
];

function detectLocalPlatform(): SyncPeerPlatform {
  if (typeof window !== 'undefined' && window.electronAPI) return 'desktop';
  if (Capacitor.isNativePlatform()) {
    const p = Capacitor.getPlatform();
    if (p === 'ios') return 'ios';
    if (p === 'android') return 'android';
  }
  return 'web';
}

function defaultDeviceName(platform: SyncPeerPlatform): string {
  switch (platform) {
    case 'ios':
      return 'iPhone / iPad';
    case 'android':
      return 'Android Device';
    case 'desktop':
      return 'Desktop App';
    default:
      return 'Web Browser';
  }
}

export class DeviceSyncEngine {
  private transport = new CompositeLocalTransport();
  private listeners = new Set<(snapshot: SyncStatusSnapshot) => void>();
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private transportActive = false;
  private offPacket: (() => void) | null = null;
  private offLanState: (() => void) | null = null;
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private pairingExpiryTimer: ReturnType<typeof setTimeout> | null = null;
  private autoReconnectTimer: ReturnType<typeof setInterval> | null = null;

  private identity: SyncIdentity | null = null;
  private credentials: SyncCredentials | null = null;
  private peers: SyncPeerInfo[] = [];
  private localEndpoint = '';
  private hubDisplayAddress = '';
  private lanConnected = false;
  private relayConfig: RelayConfig | null = null;
  private lastSyncedAt: number | null = null;
  private pendingChanges = 0;
  private state: SyncConnectionState = 'unpaired';
  private lastError: string | null = null;
  private peerPresence = new Map<string, PeerPresenceEntry>();
  private autoSyncInFlight = false;

  // Ephemeral one-time pairing session state (never persisted as trusted)
  private activePairingCode: string | null = null;
  private pairingExpiresAt: number | null = null;
  private activeOfferEnvelope: PairingOfferEnvelope | null = null;
  private pendingJoin: {
    code: string;
    pairTag: string;
    strategy: InitialMergeStrategy;
    resolve: (peer: SyncPeerInfo) => void;
    reject: (err: Error) => void;
    timeout: ReturnType<typeof setTimeout>;
    retryTimer: ReturnType<typeof setInterval>;
  } | null = null;

  private onOnlineBound = () => this.handleNetworkResume();
  private onFocusBound = () => this.handleNetworkResume();
  private onOfflineBound = () => this.handleNetworkDrop();
  private onPageHideBound = () => this.handlePageExit();
  private onVisibilityBound = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.handleNetworkResume();
    }
  };

  private hasAnyOnlinePeer(now = Date.now()): boolean {
    for (const peer of this.peers) {
      if (isPeerCurrentlyOnline(this.peerPresence.get(peer.id), now, PRESENCE_OFFLINE_TIMEOUT_MS)) {
        return true;
      }
    }
    return false;
  }

  getSnapshot(): SyncStatusSnapshot {
    const now = Date.now();
    const peerStatuses: SyncPeerStatus[] = this.peers.map((p) => ({
      ...p,
      online: isPeerCurrentlyOnline(
        this.peerPresence.get(p.id),
        now,
        PRESENCE_OFFLINE_TIMEOUT_MS
      ),
    }));
    const onlineCount = peerStatuses.reduce((acc, p) => acc + (p.online ? 1 : 0), 0);

    return {
      state: this.state,
      isPaired: Boolean(this.credentials && this.peers.length > 0),
      peers: peerStatuses,
      onlineCount,
      pendingChanges: this.pendingChanges,
      lastSyncedAt: this.lastSyncedAt,
      lastError: this.lastError,
      activePairingCode: this.activePairingCode,
      pairingExpiresAt: this.pairingExpiresAt,
      localEndpoint: this.localEndpoint,
      hubDisplayAddress: this.hubDisplayAddress || formatDisplayAddress(this.localEndpoint),
      lanConnected: this.lanConnected,
      relayUrl: this.relayConfig?.url || '',
      relayMode: this.relayConfig?.mode || null,
      relayUsername: this.relayConfig?.username || '',
      lastRelaySyncAt: this.relayConfig?.lastRelaySyncAt ?? null,
    };
  }

  subscribe(listener: (snapshot: SyncStatusSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((cb) => cb(snap));
  }

  private syncEndpointCandidates(): void {
    const candidates = collectEndpointCandidates([
      this.localEndpoint,
      this.relayConfig?.mode === 'websocket' ? this.relayConfig.url : undefined,
      this.credentials?.preferredEndpoint,
      this.hubDisplayAddress ? normalizeLanEndpoint(this.hubDisplayAddress) : undefined,
      ...this.peers.map((p) => p.endpoint),
    ]);
    this.transport.lan.setFallbackEndpoints(candidates);
    if (!this.localEndpoint && candidates.length > 0) {
      this.localEndpoint = candidates[0];
    }
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const [identityRow, credsRow, lastSyncRow, endpointRow, relayRow, peerRows, outboxCount] =
        await Promise.all([
          db.syncMeta.get(META_IDENTITY),
          db.syncMeta.get(META_CREDENTIALS),
          db.syncMeta.get(META_LAST_SYNCED_AT),
          db.syncMeta.get(META_LOCAL_ENDPOINT),
          db.syncMeta.get(META_RELAY_CONFIG),
          db.syncPeers.toArray(),
          db.syncOutbox.count(),
        ]);

      if (identityRow?.value) {
        this.identity = identityRow.value as SyncIdentity;
      } else {
        const platform = detectLocalPlatform();
        this.identity = {
          deviceId: generateRandomId('dev'),
          deviceName: defaultDeviceName(platform),
          platform,
        };
        await db.syncMeta.put({ key: META_IDENTITY, value: this.identity });
      }

      this.credentials = (credsRow?.value as SyncCredentials) || null;
      this.lastSyncedAt = typeof lastSyncRow?.value === 'number' ? lastSyncRow.value : null;
      this.localEndpoint = typeof endpointRow?.value === 'string' ? endpointRow.value : '';
      this.relayConfig = (relayRow?.value as RelayConfig) || null;
      this.peers = peerRows.filter((p) => p.trusted);
      this.pendingChanges = outboxCount;
      this.initialized = true;

      if (this.credentials && this.peers.length > 0) {
        // Hydrate endpoint fallbacks before attempting auto-reconnect
        this.syncEndpointCandidates();
        // Discover local hub on PC/LAN browsers automatically even before opening Settings
        await this.discoverLocalHub();
        this.syncEndpointCandidates();

        // Peers start offline until live heartbeat confirms presence
        this.state = 'offline';
        this.ensureTransportStarted();
        this.ensureHeartbeatLoop();
        this.attachResumeListeners();
        void this.sendPing();
        void this.sendHello();
      } else {
        this.state = 'unpaired';
      }

      this.emit();
    })();

    try {
      await this.initPromise;
    } finally {
      if (!this.initialized) {
        this.initPromise = null;
      }
    }
  }

  getDeviceId(): string | undefined {
    return this.identity?.deviceId;
  }

  isPaired(): boolean {
    return Boolean(this.credentials && this.peers.length > 0);
  }

  async updateDeviceName(name: string): Promise<void> {
    await this.init();
    if (!this.identity) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    this.identity = { ...this.identity, deviceName: trimmed };
    await db.syncMeta.put({ key: META_IDENTITY, value: this.identity });
    this.emit();
  }

  private getAdvertisedEndpoint(): string | undefined {
    if (this.hubDisplayAddress && !this.hubDisplayAddress.startsWith('127.0.0.1')) {
      return normalizeLanEndpoint(this.hubDisplayAddress);
    }
    if (this.localEndpoint && !this.localEndpoint.includes('127.0.0.1')) {
      return this.localEndpoint;
    }
    return this.localEndpoint || undefined;
  }

  async discoverLocalHub(): Promise<string> {
    if (typeof window === 'undefined') return this.localEndpoint;

    const applyHubInfo = async (displayAddr: string, connectUrl: string) => {
      this.hubDisplayAddress = displayAddr || formatDisplayAddress(connectUrl);
      if (!this.localEndpoint) {
        this.localEndpoint = connectUrl;
        await db.syncMeta.put({ key: META_LOCAL_ENDPOINT, value: this.localEndpoint });
      }
      if (this.transportActive) {
        this.transport.lan.setEndpoint(this.localEndpoint);
      }
      this.emit();
      return connectUrl;
    };

    const host = window.location.hostname || '';
    const isLocalHost =
      host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '';
    const isNative = Capacitor.isNativePlatform();

    // 1. Electron desktop app hosts its own built-in LAN sync hub
    try {
      if (window.electronAPI?.getLocalSyncHubInfo) {
        const info = await window.electronAPI.getLocalSyncHubInfo();
        if (info?.wsUrl) {
          const connectUrl = `ws://127.0.0.1:${info.port || 8765}`;
          return await applyHubInfo(info.displayAddress || formatDisplayAddress(info.wsUrl), connectUrl);
        }
      }
    } catch {
      // ignore if unavailable
    }

    // 2. Direct probe of local hub on port 8765 (works even if dev server /api/sync-info is stale)
    if (!isNative && isLocalHost) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1_200);
        const res = await fetch('http://127.0.0.1:8765/info', {
          cache: 'no-store',
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          const info = (await res.json()) as { wsUrl?: string; displayAddress?: string; port?: number };
          if (info?.wsUrl) {
            const connectUrl = `ws://127.0.0.1:${info.port || 8765}`;
            return await applyHubInfo(info.displayAddress || formatDisplayAddress(info.wsUrl), connectUrl);
          }
        }
      } catch {
        // No local hub running on 127.0.0.1:8765
      }
    }

    // 3. Vite dev server /api/sync-info (strictly require JSON content-type)
    if (!isNative && (window.location.protocol === 'http:' || window.location.protocol === 'https:')) {
      try {
        const res = await fetch('/api/sync-info', { cache: 'no-store' });
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          const info = (await res.json()) as { wsUrl?: string; displayAddress?: string; port?: number };
          if (info?.wsUrl) {
            const port = info.port || info.wsUrl.split(':').pop() || '8765';
            const connectUrl = isLocalHost
              ? `ws://127.0.0.1:${port}`
              : normalizeLanEndpoint(`${host}:${port}`);
            return await applyHubInfo(info.displayAddress || formatDisplayAddress(info.wsUrl), connectUrl);
          }
        }
      } catch {
        // Not running under Vite dev server
      }
    }

    // 4. Phone / tablet browser loaded directly from a LAN host (e.g. http://192.168.1.15:5173)
    if (!isNative && !isLocalHost && /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      const connectUrl = normalizeLanEndpoint(`${host}:8765`);
      return await applyHubInfo(`${host}:8765`, connectUrl);
    }

    return this.localEndpoint;
  }

  async setLocalEndpoint(endpoint: string): Promise<void> {
    await this.init();
    this.localEndpoint = normalizeLanEndpoint(endpoint);
    await db.syncMeta.put({ key: META_LOCAL_ENDPOINT, value: this.localEndpoint });
    if (this.credentials && this.localEndpoint && !this.localEndpoint.includes('127.0.0.1')) {
      this.credentials = { ...this.credentials, preferredEndpoint: this.localEndpoint };
      await db.syncMeta.put({ key: META_CREDENTIALS, value: this.credentials });
    }
    this.syncEndpointCandidates();
    if (this.transportActive) {
      this.transport.lan.setEndpoint(this.localEndpoint || undefined);
      if (this.isPaired()) {
        this.transport.lan.forceReconnect();
        void this.sendPing();
        void this.sendHello();
      }
    }
    this.emit();
  }

  /**
   * Generates a one-time 6-digit pairing code so another local device can link.
   * The code expires automatically after 5 minutes OR immediately after a peer pairs.
   */
  async startHostingPairing(endpointOverride?: string): Promise<string> {
    await this.init();
    if (!this.identity) throw new Error('Sync identity unavailable.');

    if (typeof endpointOverride === 'string' && endpointOverride.trim()) {
      await this.setLocalEndpoint(endpointOverride);
    } else {
      await this.discoverLocalHub();
    }

    if (!this.credentials) {
      const roomId = generateRandomId('room');
      const roomIdHash = await sha256Hex(roomId);
      const secretKeyBase64 = generateSecretKeyBase64();
      this.credentials = {
        roomId,
        roomIdHash,
        secretKeyBase64,
        preferredEndpoint: this.localEndpoint || undefined,
        createdAt: Date.now(),
      };
      await db.syncMeta.put({ key: META_CREDENTIALS, value: this.credentials });
    }

    const advertisedEndpoint = this.getAdvertisedEndpoint();
    const code = generateSixDigitCode();
    const expiresAt = Date.now() + PAIRING_CODE_TTL_MS;
    const offer = await createPairingOfferEnvelope(
      code,
      this.credentials.roomId,
      this.credentials.secretKeyBase64,
      this.identity,
      advertisedEndpoint,
      PAIRING_CODE_TTL_MS
    );

    this.activePairingCode = code;
    this.pairingExpiresAt = expiresAt;
    this.activeOfferEnvelope = offer;
    this.lastError = null;

    this.ensureTransportStarted();
    await this.transport.lan.waitUntilConnected(3_000);
    this.lanConnected = this.transport.lan.isConnected();
    this.transport.send({ kind: 'PAIR_OFFER', envelope: offer });

    if (this.pairingExpiryTimer) clearTimeout(this.pairingExpiryTimer);
    this.pairingExpiryTimer = setTimeout(() => {
      this.cancelPairing();
    }, PAIRING_CODE_TTL_MS);

    this.emit();
    return code;
  }

  cancelPairing(): void {
    if (this.pairingExpiryTimer) {
      clearTimeout(this.pairingExpiryTimer);
      this.pairingExpiryTimer = null;
    }
    this.activePairingCode = null;
    this.pairingExpiresAt = null;
    this.activeOfferEnvelope = null;

    if (this.pendingJoin) {
      clearTimeout(this.pendingJoin.timeout);
      clearInterval(this.pendingJoin.retryTimer);
      this.pendingJoin.reject(new Error('Pairing cancelled.'));
      this.pendingJoin = null;
    }

    if (!this.isPaired()) {
      this.teardownTransport();
      this.state = 'unpaired';
    }
    this.emit();
  }

  /**
   * Pairs this device ONCE using the 6-digit code displayed on another device.
   * After pairing succeeds, permanent encrypted credentials are saved so both
   * devices automatically reconnect whenever they come back together.
   */
  async joinWithPairingCode(
    rawCode: string,
    strategy: InitialMergeStrategy = 'merge',
    endpointOverride?: string
  ): Promise<SyncPeerInfo> {
    await this.init();
    if (!this.identity) throw new Error('Sync identity unavailable.');

    const code = normalizeSixDigitCode(rawCode);
    if (!isValidSixDigitCode(code)) {
      throw new Error('Enter a valid 6-digit pairing code.');
    }

    if (typeof endpointOverride === 'string' && endpointOverride.trim()) {
      await this.setLocalEndpoint(endpointOverride);
    } else {
      await this.discoverLocalHub();
    }

    if (this.pendingJoin) {
      clearTimeout(this.pendingJoin.timeout);
      clearInterval(this.pendingJoin.retryTimer);
      this.pendingJoin.reject(new Error('Superseded by a new pairing attempt.'));
      this.pendingJoin = null;
    }

    const pairTag = await computePairTag(code);
    this.ensureTransportStarted();
    this.lastError = null;
    this.state = 'connecting';
    this.emit();

    const sendQuery = () => {
      if (!this.identity) return;
      this.transport.send({
        kind: 'PAIR_QUERY',
        pairTag,
        senderId: this.identity.deviceId,
      });
    };

    return new Promise<SyncPeerInfo>((resolve, reject) => {
      const timeout = setTimeout(() => {
        if (this.pendingJoin && this.pendingJoin.pairTag === pairTag) {
          clearInterval(this.pendingJoin.retryTimer);
          this.pendingJoin = null;
          this.state = this.isPaired() ? 'idle' : 'unpaired';
          const targetAddr = formatDisplayAddress(this.localEndpoint);
          if (!this.localEndpoint) {
            this.lastError = 'Enter the device address shown on the other device.';
          } else if (!this.transport.lan.isConnected()) {
            this.lastError = `Cannot reach ${targetAddr}. Check same Wi-Fi/router and allow TCP port 8765 in firewall.`;
          } else {
            this.lastError = `No response for code ${code.slice(0, 3)} ${code.slice(3)}. Keep Show Code open on the other device.`;
          }
          if (!this.isPaired()) this.teardownTransport();
          this.emit();
          reject(new Error(this.lastError));
        }
      }, 15_000);

      const retryTimer = setInterval(() => {
        if (!this.pendingJoin || this.pendingJoin.pairTag !== pairTag) {
          clearInterval(retryTimer);
          return;
        }
        sendQuery();
      }, 1_200);

      this.pendingJoin = { code, pairTag, strategy, resolve, reject, timeout, retryTimer };

      void this.transport.lan.waitUntilConnected(4_000).finally(() => {
        if (this.pendingJoin && this.pendingJoin.pairTag === pairTag) {
          sendQuery();
        }
      });
    });
  }

  /**
   * Records a local mutation into the persistent outbox ONLY when paired.
   * Zero cost when no device is paired.
   */
  async recordLocalMutation(
    table: SyncEntityTable,
    recordId: string,
    deleted = false
  ): Promise<void> {
    if (!this.initialized) {
      await this.init();
    }
    if (!this.isPaired()) return;
    if (table === 'settings' && !isSyncableSettingKey(recordId)) return;

    const now = Date.now();
    await db.syncOutbox.add({
      table,
      recordId,
      updatedAt: now,
      deleted,
    });
    this.pendingChanges = await db.syncOutbox.count();
    this.emit();

    this.schedulePush();
  }

  async setRelayConfig(params: { url: string; username?: string; password?: string } | null): Promise<void> {
    await this.init();
    if (!params || !params.url.trim()) {
      this.relayConfig = null;
      await db.syncMeta.delete(META_RELAY_CONFIG);
      this.syncEndpointCandidates();
      this.emit();
      return;
    }
    const mode = classifyRelayUrl(params.url);
    if (mode === 'invalid') {
      throw new Error('Use wss:// for a relay server or https:// for WebDAV.');
    }
    const url = normalizeRelayUrl(params.url);
    this.relayConfig = {
      url,
      mode,
      username: params.username?.trim() || undefined,
      password: params.password || undefined,
      lastRelaySyncAt: this.relayConfig?.lastRelaySyncAt ?? null,
    };
    await db.syncMeta.put({ key: META_RELAY_CONFIG, value: this.relayConfig });
    this.syncEndpointCandidates();
    if (mode === 'websocket' && this.isPaired()) {
      this.transport.lan.forceReconnect();
    }
    this.emit();
  }

  private async syncViaWebDavRelay(): Promise<boolean> {
    if (!this.relayConfig || this.relayConfig.mode !== 'webdav' || !this.credentials) return false;
    const pulled = await pullWebDavSnapshot(this.relayConfig, this.credentials.roomIdHash);
    if (pulled.found && pulled.payload) {
      await this.importEncryptedSnapshot(pulled.payload, 'merge');
    }
    const freshSnapshot = await this.exportEncryptedSnapshot();
    const pushed = await pushWebDavSnapshot(this.relayConfig, this.credentials.roomIdHash, freshSnapshot);
    if (!pushed.ok) {
      throw new Error(`Relay upload failed (HTTP ${pushed.status})`);
    }
    const ts = Date.now();
    this.relayConfig = { ...this.relayConfig, lastRelaySyncAt: ts };
    this.lastSyncedAt = ts;
    await db.syncMeta.put({ key: META_RELAY_CONFIG, value: this.relayConfig });
    await db.syncMeta.put({ key: META_LAST_SYNCED_AT, value: ts });
    return true;
  }

  /**
   * Immediately sends an encrypted hello / delta sync to all paired peers,
   * using local Wi-Fi first and optional user-owned encrypted relay when away.
   */
  async syncNow(): Promise<void> {
    if (!this.initialized) await this.init();
    if (!this.isPaired() || !this.credentials || !this.identity) return;

    this.ensureTransportStarted();
    this.state = 'syncing';
    this.lastError = null;
    this.emit();

    try {
      await this.transport.lan.waitUntilConnected(2_000);
      this.lanConnected = this.transport.lan.isConnected();

      if (!this.lanConnected && !this.hasAnyOnlinePeer()) {
        if (this.relayConfig?.mode === 'webdav') {
          await this.syncViaWebDavRelay();
          this.state = 'idle';
          this.emit();
          return;
        }
        this.state = 'offline';
        this.emit();
        return;
      }

      const bundle = await this.buildFullBundle();
      const cursor = Date.now();
      await this.sendEncryptedMessage({
        type: 'SYNC_DELTAS',
        peer: {
          id: this.identity.deviceId,
          name: this.identity.deviceName,
          platform: this.identity.platform,
          endpoint: this.getAdvertisedEndpoint(),
          lastSeenAt: cursor,
        },
        bundle,
        isFullSnapshot: true,
        cursor,
      });

      if (this.relayConfig?.mode === 'webdav') {
        await this.syncViaWebDavRelay().catch(() => {});
      }

      this.state = this.hasAnyOnlinePeer() || this.relayConfig?.mode === 'webdav' ? 'idle' : 'offline';
      this.emit();
    } catch (err) {
      this.state = 'error';
      this.lastError = err instanceof Error ? err.message : 'Local sync failed.';
      this.emit();
    }
  }

  /**
   * Unpairs a single trusted device. Local data stays intact.
   */
  async unpairPeer(peerId: string): Promise<void> {
    await this.init();
    if (this.credentials && this.identity) {
      try {
        await this.sendEncryptedMessage({
          type: 'SYNC_UNPAIR',
          peerId: this.identity.deviceId,
        });
      } catch {
        // ignore if unreachable
      }
    }

    await db.syncPeers.delete(peerId);
    this.peerPresence.delete(peerId);
    this.peers = this.peers.filter((p) => p.id !== peerId);

    if (this.peers.length === 0) {
      await Promise.all([
        db.syncMeta.delete(META_CREDENTIALS),
        db.syncMeta.delete(META_LOCAL_ENDPOINT),
        db.syncOutbox.clear(),
      ]);
      this.credentials = null;
      this.localEndpoint = '';
      this.lanConnected = false;
      this.autoSyncInFlight = false;
      this.pendingChanges = 0;
      this.peerPresence.clear();
      this.teardownTransport();
      this.detachResumeListeners();
      this.state = 'unpaired';
    }
    this.emit();
  }

  /**
   * Rotates sync keys and removes all paired devices cleanly.
   */
  async disconnectAllDevices(): Promise<void> {
    await this.init();
    if (this.credentials && this.identity) {
      try {
        await this.sendEncryptedMessage({
          type: 'SYNC_UNPAIR',
          peerId: this.identity.deviceId,
        });
      } catch {
        // ignore
      }
    }

    await Promise.all([
      db.syncPeers.clear(),
      db.syncMeta.delete(META_CREDENTIALS),
      db.syncMeta.delete(META_LOCAL_ENDPOINT),
      db.syncOutbox.clear(),
    ]);

    this.peers = [];
    this.credentials = null;
    this.localEndpoint = '';
    this.lanConnected = false;
    this.autoSyncInFlight = false;
    this.pendingChanges = 0;
    this.peerPresence.clear();
    this.cancelPairing();
    this.teardownTransport();
    this.detachResumeListeners();
    this.state = 'unpaired';
    this.emit();
  }

  /**
   * Exports an AES-256-GCM encrypted `.taskify-sync` snapshot bundle
   * for offline manual transfer (AirDrop / Quick Share / USB).
   */
  async exportEncryptedSnapshot(): Promise<string> {
    await this.init();
    if (!this.credentials || !this.identity) {
      throw new Error('Pair at least one device first to create an encrypted snapshot.');
    }
    const bundle = await this.buildFullBundle();
    const env = await sealSyncEnvelope(
      this.credentials.roomIdHash,
      this.identity.deviceId,
      this.credentials.secretKeyBase64,
      {
        type: 'SYNC_DELTAS',
        peer: {
          id: this.identity.deviceId,
          name: this.identity.deviceName,
          platform: this.identity.platform,
          lastSeenAt: Date.now(),
        },
        bundle,
        isFullSnapshot: true,
        cursor: Date.now(),
      } satisfies SyncWireMessage
    );
    return JSON.stringify(env, null, 2);
  }

  /**
   * Imports and merges an encrypted `.taskify-sync` snapshot bundle.
   */
  async importEncryptedSnapshot(
    rawJson: string,
    strategy: InitialMergeStrategy = 'merge'
  ): Promise<number> {
    await this.init();
    if (!this.credentials) {
      throw new Error('Pair devices first so this device has the shared encryption key.');
    }
    const envelope = JSON.parse(rawJson) as EncryptedEnvelope;
    const msg = await openSyncEnvelope<SyncWireMessage>(
      envelope,
      this.credentials.roomIdHash,
      this.credentials.secretKeyBase64
    );
    if (msg.type !== 'SYNC_DELTAS') {
      throw new Error('File is not a valid Taskify sync snapshot.');
    }
    return this.applyIncomingBundle(msg.bundle, strategy);
  }

  private ensureHeartbeatLoop(): void {
    if (this.autoReconnectTimer || !this.isPaired()) return;
    this.autoReconnectTimer = setInterval(() => {
      if (!this.isPaired()) return;
      this.sweepOfflinePeers();
      // Recycle zombie TCP sockets that stay stuck OPEN after phone sleep / Wi-Fi hop
      if (
        shouldForceSocketRecycle({
          lanConnected: this.lanConnected,
          hasOnlinePeer: this.hasAnyOnlinePeer(),
          lastSocketActivityAt: this.transport.lan.getLastMessageAt(),
        })
      ) {
        this.transport.lan.forceReconnect();
      } else {
        this.transport.lan.triggerReconnect();
      }
      void this.sendPing();
    }, PRESENCE_PING_INTERVAL_MS);
  }

  private ensureTransportStarted(): void {
    if (this.transportActive) {
      this.syncEndpointCandidates();
      this.ensureHeartbeatLoop();
      return;
    }
    this.transportActive = true;
    this.syncEndpointCandidates();
    this.transport.lan.setEndpoint(this.localEndpoint || undefined);
    this.offPacket = this.transport.onPacket((packet) => {
      void this.handlePacket(packet);
    });
    this.offLanState = this.transport.lan.onConnectionChange((connected) => {
      const wasConnected = this.lanConnected;
      this.lanConnected = connected;
      if (connected && this.isPaired()) {
        this.lastError = null;
        this.state = 'idle';
        // Immediately announce presence and pull/push any missed changes
        void this.sendPing();
        void this.sendHello();
        if (!wasConnected) {
          void this.autoSyncCatchUp();
        }
      } else if (!connected && this.isPaired()) {
        this.markAllPeersOffline();
        this.state = 'offline';
      }
      this.emit();
    });
    this.transport.start();
    this.ensureHeartbeatLoop();
  }

  private teardownTransport(): void {
    if (this.pushTimer) {
      clearTimeout(this.pushTimer);
      this.pushTimer = null;
    }
    if (this.autoReconnectTimer) {
      clearInterval(this.autoReconnectTimer);
      this.autoReconnectTimer = null;
    }
    if (this.offPacket) {
      this.offPacket();
      this.offPacket = null;
    }
    if (this.offLanState) {
      this.offLanState();
      this.offLanState = null;
    }
    this.transport.stop();
    this.transportActive = false;
  }

  private attachResumeListeners(): void {
    if (typeof window === 'undefined') return;
    window.removeEventListener('online', this.onOnlineBound);
    window.removeEventListener('focus', this.onFocusBound);
    window.removeEventListener('pageshow', this.onOnlineBound);
    window.removeEventListener('offline', this.onOfflineBound);
    window.removeEventListener('pagehide', this.onPageHideBound);
    window.removeEventListener('beforeunload', this.onPageHideBound);
    window.addEventListener('online', this.onOnlineBound);
    window.addEventListener('focus', this.onFocusBound);
    window.addEventListener('pageshow', this.onOnlineBound);
    window.addEventListener('offline', this.onOfflineBound);
    window.addEventListener('pagehide', this.onPageHideBound);
    window.addEventListener('beforeunload', this.onPageHideBound);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityBound);
      document.addEventListener('visibilitychange', this.onVisibilityBound);
    }
  }

  private detachResumeListeners(): void {
    if (typeof window === 'undefined') return;
    window.removeEventListener('online', this.onOnlineBound);
    window.removeEventListener('focus', this.onFocusBound);
    window.removeEventListener('pageshow', this.onOnlineBound);
    window.removeEventListener('offline', this.onOfflineBound);
    window.removeEventListener('pagehide', this.onPageHideBound);
    window.removeEventListener('beforeunload', this.onPageHideBound);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityBound);
    }
  }

  private markAllPeersOffline(): void {
    for (const [id, entry] of this.peerPresence.entries()) {
      this.peerPresence.set(id, { ...entry, online: false });
    }
  }

  private sweepOfflinePeers(): void {
    const now = Date.now();
    let changed = false;
    for (const peer of this.peers) {
      const entry = this.peerPresence.get(peer.id);
      if (entry?.online && now - entry.lastHeartbeatAt > PRESENCE_OFFLINE_TIMEOUT_MS) {
        this.peerPresence.set(peer.id, { ...entry, online: false });
        changed = true;
      }
    }
    if (changed) {
      if (!this.hasAnyOnlinePeer(now) && this.isPaired() && this.state !== 'syncing') {
        this.state = 'offline';
      }
      this.emit();
    }
  }

  private markPeerOnline(peerId: string): { wasOnline: boolean; entry: PeerPresenceEntry } {
    const now = Date.now();
    const prev = this.peerPresence.get(peerId);
    const wasOnline = isPeerCurrentlyOnline(prev, now, PRESENCE_OFFLINE_TIMEOUT_MS);
    const next: PeerPresenceEntry = {
      lastHeartbeatAt: now,
      online: true,
      lastAutoSyncAt: prev?.lastAutoSyncAt ?? 0,
    };
    this.peerPresence.set(peerId, next);
    return { wasOnline, entry: next };
  }

  private markPeerOffline(peerId: string): void {
    const prev = this.peerPresence.get(peerId);
    if (prev) {
      this.peerPresence.set(peerId, { ...prev, online: false });
    }
    if (!this.hasAnyOnlinePeer() && this.isPaired() && this.state !== 'syncing') {
      this.state = 'offline';
    }
    this.emit();
  }

  private handleNetworkDrop(): void {
    if (!this.isPaired()) return;
    this.lanConnected = false;
    this.markAllPeersOffline();
    this.state = 'offline';
    this.emit();
  }

  private handlePageExit(): void {
    if (!this.isPaired() || !this.identity) return;
    void this.sendEncryptedMessage({
      type: 'SYNC_BYE',
      peerId: this.identity.deviceId,
    });
  }

  private handleNetworkResume(): void {
    if (!this.isPaired()) return;
    void this.discoverLocalHub().finally(() => {
      this.syncEndpointCandidates();
      this.ensureHeartbeatLoop();
      if (
        shouldForceSocketRecycle({
          lanConnected: this.lanConnected,
          hasOnlinePeer: this.hasAnyOnlinePeer(),
          lastSocketActivityAt: this.transport.lan.getLastMessageAt(),
          staleMs: 10_000,
        })
      ) {
        this.transport.lan.forceReconnect();
      } else {
        this.transport.lan.triggerReconnect();
      }
      void this.sendPing();
      void this.sendHello();
    });
  }

  private async sendPing(): Promise<void> {
    if (!this.isPaired() || !this.identity) return;
    try {
      await this.sendEncryptedMessage({
        type: 'SYNC_PING',
        peer: {
          id: this.identity.deviceId,
          name: this.identity.deviceName,
          platform: this.identity.platform,
          endpoint: this.getAdvertisedEndpoint(),
          lastSeenAt: Date.now(),
        },
        since: this.lastSyncedAt ?? 0,
        pendingChanges: this.pendingChanges,
      });
    } catch {
      // retry next heartbeat
    }
  }

  private async sendPong(): Promise<void> {
    if (!this.isPaired() || !this.identity) return;
    try {
      await this.sendEncryptedMessage({
        type: 'SYNC_PONG',
        peer: {
          id: this.identity.deviceId,
          name: this.identity.deviceName,
          platform: this.identity.platform,
          endpoint: this.getAdvertisedEndpoint(),
          lastSeenAt: Date.now(),
        },
        since: this.lastSyncedAt ?? 0,
        pendingChanges: this.pendingChanges,
      });
    } catch {
      // retry next heartbeat
    }
  }

  private async autoSyncCatchUp(peerId?: string): Promise<void> {
    if (!this.isPaired() || !this.identity || !this.credentials) return;
    if (this.autoSyncInFlight) return;

    const now = Date.now();
    if (peerId) {
      const entry = this.peerPresence.get(peerId);
      if (entry) {
        this.peerPresence.set(peerId, { ...entry, lastAutoSyncAt: now });
      }
    }

    this.autoSyncInFlight = true;
    this.state = 'syncing';
    this.emit();

    try {
      const bundle = await this.buildFullBundle();
      const cursor = Date.now();
      await this.sendEncryptedMessage({
        type: 'SYNC_DELTAS',
        peer: {
          id: this.identity.deviceId,
          name: this.identity.deviceName,
          platform: this.identity.platform,
          endpoint: this.getAdvertisedEndpoint(),
          lastSeenAt: cursor,
        },
        bundle,
        isFullSnapshot: true,
        cursor,
      });
      await this.sendEncryptedMessage({
        type: 'SYNC_REQUEST_FULL',
        peerId: this.identity.deviceId,
      });
    } catch {
      // leave pending outbox intact for next reconnect
    } finally {
      this.autoSyncInFlight = false;
      this.state = this.hasAnyOnlinePeer() ? 'idle' : 'offline';
      this.emit();
    }
  }

  private schedulePush(): void {
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      void this.pushOutbox();
    }, 350);
  }

  private async sendHello(): Promise<void> {
    if (!this.isPaired() || !this.identity) return;
    try {
      await this.sendEncryptedMessage({
        type: 'SYNC_HELLO',
        peer: {
          id: this.identity.deviceId,
          name: this.identity.deviceName,
          platform: this.identity.platform,
          endpoint: this.localEndpoint || undefined,
          lastSeenAt: Date.now(),
        },
        since: this.lastSyncedAt ?? 0,
      });
    } catch {
      // silent retry on next resume/heartbeat
    }
  }

  private async pushOutbox(): Promise<void> {
    if (!this.isPaired() || !this.identity || !this.credentials) return;
    const queued = await db.syncOutbox.toArray();
    if (queued.length === 0) return;

    const bundle = createEmptyDeltaBundle();
    const seen = new Set<string>();

    for (const item of queued) {
      const key = `${item.table}:${item.recordId}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const record = await this.readRecord(item.table, item.recordId);
      if (record) {
        bundle[item.table].push(toSyncPayload(item.table, record));
      }
    }

    if (countDeltaRecords(bundle) === 0) {
      await db.syncOutbox.clear();
      this.pendingChanges = 0;
      this.emit();
      return;
    }

    // Keep changes queued in outbox while offline so they auto-sync on reconnect
    if (!this.lanConnected && !this.hasAnyOnlinePeer()) {
      this.state = 'offline';
      this.emit();
      return;
    }

    const cursor = Date.now();
    await this.sendEncryptedMessage({
      type: 'SYNC_DELTAS',
      peer: {
        id: this.identity.deviceId,
        name: this.identity.deviceName,
        platform: this.identity.platform,
        endpoint: this.getAdvertisedEndpoint(),
        lastSeenAt: cursor,
      },
      bundle,
      cursor,
    });

    this.state = this.hasAnyOnlinePeer() ? 'idle' : 'offline';
    this.emit();
  }

  private async sendEncryptedMessage(message: SyncWireMessage): Promise<void> {
    if (!this.credentials || !this.identity) return;
    const envelope = await sealSyncEnvelope(
      this.credentials.roomIdHash,
      this.identity.deviceId,
      this.credentials.secretKeyBase64,
      message
    );
    this.transport.send({ kind: 'SYNC_ENVELOPE', envelope });
  }

  private async handlePacket(packet: TransportPacket): Promise<void> {
    if (!this.identity) return;

    if (packet.kind === 'PAIR_QUERY') {
      if (packet.senderId === this.identity.deviceId) return;
      if (
        this.activeOfferEnvelope &&
        this.activePairingCode &&
        this.activeOfferEnvelope.pairTag === packet.pairTag &&
        Date.now() <= this.activeOfferEnvelope.expiresAt
      ) {
        this.transport.send({ kind: 'PAIR_OFFER', envelope: this.activeOfferEnvelope });
      }
      return;
    }

    if (packet.kind === 'PAIR_OFFER') {
      if (packet.envelope.senderId === this.identity.deviceId) return;
      if (!this.pendingJoin || packet.envelope.pairTag !== this.pendingJoin.pairTag) return;

      const joinReq = this.pendingJoin;
      this.pendingJoin = null;
      clearTimeout(joinReq.timeout);
      clearInterval(joinReq.retryTimer);

      try {
        const offerPayload = await openPairingOfferEnvelope(joinReq.code, packet.envelope);
        const roomIdHash = await sha256Hex(offerPayload.roomId);

        this.credentials = {
          roomId: offerPayload.roomId,
          roomIdHash,
          secretKeyBase64: offerPayload.secretKeyBase64,
          preferredEndpoint: offerPayload.hostPeer.endpoint || this.localEndpoint || undefined,
          createdAt: Date.now(),
        };
        await db.syncMeta.put({ key: META_CREDENTIALS, value: this.credentials });

        const hostPeer: SyncPeerInfo = {
          id: offerPayload.hostPeer.id,
          name: offerPayload.hostPeer.name,
          platform: offerPayload.hostPeer.platform,
          roomId: offerPayload.roomId,
          endpoint: offerPayload.hostPeer.endpoint,
          pairedAt: Date.now(),
          lastSeenAt: Date.now(),
          trusted: true,
        };
        await db.syncPeers.put(hostPeer);
        this.peers = await db.syncPeers.toArray();
        this.markPeerOnline(hostPeer.id);

        if (hostPeer.endpoint) {
          this.localEndpoint = hostPeer.endpoint;
          await db.syncMeta.put({ key: META_LOCAL_ENDPOINT, value: this.localEndpoint });
          this.syncEndpointCandidates();
          this.transport.lan.setEndpoint(hostPeer.endpoint);
        }

        const accept = await createPairingAcceptEnvelope(
          joinReq.code,
          this.identity,
          this.getAdvertisedEndpoint()
        );
        this.transport.send({ kind: 'PAIR_ACCEPT', envelope: accept });

        this.ensureHeartbeatLoop();
        this.attachResumeListeners();
        this.state = 'idle';
        this.lastError = null;
        this.emit();

        if (joinReq.strategy === 'keep-local') {
          await this.syncNow();
        } else {
          await this.sendEncryptedMessage({
            type: 'SYNC_REQUEST_FULL',
            peerId: this.identity.deviceId,
          });
          await this.syncNow();
        }

        joinReq.resolve(hostPeer);
      } catch (err) {
        const error = err instanceof Error ? err : new Error('Failed to verify 6-digit code.');
        this.lastError = error.message;
        this.state = this.isPaired() ? 'idle' : 'unpaired';
        this.emit();
        joinReq.reject(error);
      }
      return;
    }

    if (packet.kind === 'PAIR_ACCEPT') {
      if (packet.envelope.senderId === this.identity.deviceId) return;
      if (!this.activePairingCode || !this.activeOfferEnvelope || !this.credentials) return;
      if (packet.envelope.pairTag !== this.activeOfferEnvelope.pairTag) return;

      try {
        const acceptPayload = await openPairingAcceptEnvelope(
          this.activePairingCode,
          packet.envelope
        );

        const peer: SyncPeerInfo = {
          id: acceptPayload.joinerPeer.id,
          name: acceptPayload.joinerPeer.name,
          platform: acceptPayload.joinerPeer.platform,
          roomId: this.credentials.roomId,
          endpoint: acceptPayload.joinerPeer.endpoint,
          pairedAt: Date.now(),
          lastSeenAt: Date.now(),
          trusted: true,
        };
        await db.syncPeers.put(peer);
        this.peers = await db.syncPeers.toArray();
        this.markPeerOnline(peer.id);

        // Immediately expire the one-time 6-digit code after successful link
        if (this.pairingExpiryTimer) {
          clearTimeout(this.pairingExpiryTimer);
          this.pairingExpiryTimer = null;
        }
        this.activePairingCode = null;
        this.pairingExpiresAt = null;
        this.activeOfferEnvelope = null;

        this.ensureHeartbeatLoop();
        this.attachResumeListeners();
        this.state = 'idle';
        this.lastError = null;
        this.emit();

        // Trigger initial full sync with the newly paired device
        await this.syncNow();
      } catch {
        // ignore invalid/tampered accept
      }
      return;
    }

    if (packet.kind === 'SYNC_ENVELOPE') {
      if (!this.credentials) return;
      if (packet.envelope.senderId === this.identity.deviceId) return;
      if (packet.envelope.roomIdHash !== this.credentials.roomIdHash) return;

      try {
        const msg = await openSyncEnvelope<SyncWireMessage>(
          packet.envelope,
          this.credentials.roomIdHash,
          this.credentials.secretKeyBase64
        );
        await this.handleSyncMessage(msg);
      } catch {
        // ignore undecryptable envelopes (wrong key / tampered)
      }
    }
  }

  private async handleSyncMessage(msg: SyncWireMessage): Promise<void> {
    if (!this.credentials || !this.identity) return;

    if (msg.type === 'SYNC_UNPAIR') {
      this.peerPresence.delete(msg.peerId);
      await db.syncPeers.delete(msg.peerId);
      this.peers = this.peers.filter((p) => p.id !== msg.peerId);
      if (this.peers.length === 0) {
        this.state = 'unpaired';
      }
      this.emit();
      return;
    }

    if (msg.type === 'SYNC_BYE') {
      this.markPeerOffline(msg.peerId);
      return;
    }

    if (msg.type === 'SYNC_PING' || msg.type === 'SYNC_PONG') {
      const { wasOnline, entry } = this.markPeerOnline(msg.peer.id);
      await this.upsertPeerPresence(msg.peer);
      if (msg.type === 'SYNC_PING') {
        void this.sendPong();
      }
      const needsSync = shouldTriggerAutoSync({
        wasOnline,
        peerPendingChanges: msg.pendingChanges,
        localPendingChanges: this.pendingChanges,
        lastAutoSyncAt: entry.lastAutoSyncAt,
      });
      if (needsSync) {
        void this.autoSyncCatchUp(msg.peer.id);
      } else {
        this.state = 'idle';
        this.emit();
      }
      return;
    }

    if (msg.type === 'SYNC_REQUEST_FULL') {
      const bundle = await this.buildFullBundle();
      const cursor = Date.now();
      await this.sendEncryptedMessage({
        type: 'SYNC_DELTAS',
        peer: {
          id: this.identity.deviceId,
          name: this.identity.deviceName,
          platform: this.identity.platform,
          endpoint: this.getAdvertisedEndpoint(),
          lastSeenAt: cursor,
        },
        bundle,
        isFullSnapshot: true,
        cursor,
      });
      return;
    }

    if (msg.type === 'SYNC_HELLO') {
      const { wasOnline, entry } = this.markPeerOnline(msg.peer.id);
      await this.upsertPeerPresence(msg.peer);
      void this.sendPong();
      if (!wasOnline || this.pendingChanges > 0 || msg.since === 0) {
        if (Date.now() - entry.lastAutoSyncAt >= 2_000) {
          void this.autoSyncCatchUp(msg.peer.id);
          return;
        }
      }
      const bundle = await this.buildFullBundle(msg.since);
      if (countDeltaRecords(bundle) > 0) {
        const cursor = Date.now();
        await this.sendEncryptedMessage({
          type: 'SYNC_DELTAS',
          peer: {
            id: this.identity.deviceId,
            name: this.identity.deviceName,
            platform: this.identity.platform,
            endpoint: this.getAdvertisedEndpoint(),
            lastSeenAt: cursor,
          },
          bundle,
          cursor,
        });
      }
      this.state = 'idle';
      this.emit();
      return;
    }

    if (msg.type === 'SYNC_DELTAS') {
      this.markPeerOnline(msg.peer.id);
      await this.upsertPeerPresence(msg.peer);
      await this.applyIncomingBundle(msg.bundle, 'merge');
      const now = Date.now();
      this.lastSyncedAt = now;
      await db.syncMeta.put({ key: META_LAST_SYNCED_AT, value: now });

      await this.sendEncryptedMessage({
        type: 'SYNC_ACK',
        peerId: this.identity.deviceId,
        cursor: now,
      });
      this.state = 'idle';
      this.emit();
      return;
    }

    if (msg.type === 'SYNC_ACK') {
      this.markPeerOnline(msg.peerId);
      // Peer confirmed receipt — now safe to clear outbox and advance cursor
      if (this.pendingChanges > 0) {
        await db.syncOutbox.clear();
        this.pendingChanges = 0;
      }
      this.lastSyncedAt = Math.max(this.lastSyncedAt ?? 0, msg.cursor);
      await db.syncMeta.put({ key: META_LAST_SYNCED_AT, value: this.lastSyncedAt });
      const existing = this.peers.find((p) => p.id === msg.peerId);
      if (existing) {
        const updated = { ...existing, lastSeenAt: Date.now(), lastSyncedAt: msg.cursor };
        await db.syncPeers.put(updated);
        this.peers = await db.syncPeers.toArray();
      }
      this.state = 'idle';
      this.emit();
    }
  }

  private async upsertPeerPresence(
    incomingPeer: Omit<SyncPeerInfo, 'roomId' | 'pairedAt' | 'trusted'>
  ): Promise<void> {
    if (!this.credentials) return;
    const existing = await db.syncPeers.get(incomingPeer.id);
    const updated: SyncPeerInfo = {
      id: incomingPeer.id,
      name: incomingPeer.name,
      platform: incomingPeer.platform,
      roomId: this.credentials.roomId,
      endpoint: incomingPeer.endpoint || existing?.endpoint,
      pairedAt: existing?.pairedAt ?? Date.now(),
      lastSeenAt: Date.now(),
      lastSyncedAt: existing?.lastSyncedAt,
      trusted: true,
    };
    await db.syncPeers.put(updated);
    this.peers = await db.syncPeers.toArray();
    if (updated.endpoint && !updated.endpoint.includes('127.0.0.1')) {
      this.syncEndpointCandidates();
      if (!this.lanConnected) {
        this.transport.lan.triggerReconnect();
      }
    }
  }

  private async readRecord(table: SyncEntityTable, id: string): Promise<Record<string, any> | undefined> {
    switch (table) {
      case 'tasks':
        return db.tasks.get(id);
      case 'habits':
        return db.habits.get(id);
      case 'habitLogs':
        return db.habitLogs.get(id);
      case 'transactions':
        return db.transactions.get(id);
      case 'scratchcards':
        return db.scratchcards.get(id);
      case 'settings':
        return db.settings.get(id);
    }
  }

  private async buildFullBundle(since = 0): Promise<SyncDeltaBundle> {
    const [tasks, habits, habitLogs, transactions, scratchcards, settings] = await Promise.all([
      db.tasks.toArray(),
      db.habits.toArray(),
      db.habitLogs.toArray(),
      db.transactions.toArray(),
      db.scratchcards.toArray(),
      db.settings.toArray(),
    ]);

    const portableSettings = filterPortableSettings(settings);
    const bundle = createEmptyDeltaBundle();

    const include = (table: SyncEntityTable, rows: Record<string, any>[]) => {
      for (const row of rows) {
        const payload = toSyncPayload(table, row);
        if (since <= 0 || payload.updatedAt > since) {
          bundle[table].push(payload);
        }
      }
    };

    include('tasks', tasks);
    include('habits', habits);
    include('habitLogs', habitLogs);
    include('transactions', transactions);
    include('scratchcards', scratchcards);
    include('settings', portableSettings);

    return bundle;
  }

  private async applyIncomingBundle(
    bundle: SyncDeltaBundle,
    strategy: InitialMergeStrategy
  ): Promise<number> {
    let appliedCount = 0;

    await db.transaction(
      'rw',
      [db.tasks, db.habits, db.habitLogs, db.transactions, db.scratchcards, db.settings],
      async () => {
        for (const table of ALL_TABLES) {
          const incomingList = bundle[table];
          if (!Array.isArray(incomingList) || incomingList.length === 0) continue;

          if (strategy === 'use-remote' && table !== 'settings') {
            await db.table(table).clear();
          }

          for (const incoming of incomingList) {
            if (table === 'settings' && !isSyncableSettingKey(incoming.id)) continue;

            const localRecord = await db.table(table).get(incoming.id);
            const result =
              strategy === 'use-remote'
                ? mergeRecord(table, undefined, incoming, sanitizeNoteHtml)
                : mergeRecord(table, localRecord, incoming, sanitizeNoteHtml);

            if (result.changed) {
              await db.table(table).put(result.winner);
              appliedCount += 1;
            }
          }
        }
      }
    );

    return appliedCount;
  }
}

export const deviceSyncEngine = new DeviceSyncEngine();
