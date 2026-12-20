import {
  SYNC_BROADCAST_CHANNEL,
  type EncryptedEnvelope,
  type PairingAcceptEnvelope,
  type PairingOfferEnvelope,
} from './types';

export type TransportPacket =
  | { kind: 'SYNC_ENVELOPE'; envelope: EncryptedEnvelope }
  | { kind: 'PAIR_OFFER'; envelope: PairingOfferEnvelope }
  | { kind: 'PAIR_ACCEPT'; envelope: PairingAcceptEnvelope }
  | { kind: 'PAIR_QUERY'; pairTag: string; senderId: string };

export interface SyncTransport {
  start(): void;
  stop(): void;
  send(packet: TransportPacket): void;
  onPacket(listener: (packet: TransportPacket, source: 'broadcast' | 'lan') => void): () => void;
}

/**
 * Zero-config local transport using the browser BroadcastChannel API.
 * Enables instant automatic discovery, pairing, and auto-reconnection
 * across tabs and windows on the same device/origin with zero servers.
 */
export class LocalBroadcastTransport implements SyncTransport {
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<(packet: TransportPacket, source: 'broadcast' | 'lan') => void>();

  start(): void {
    if (this.channel) return;
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.channel = new BroadcastChannel(SYNC_BROADCAST_CHANNEL);
      this.channel.onmessage = (event: MessageEvent) => {
        const packet = event.data as TransportPacket | undefined;
        if (!packet || typeof packet !== 'object' || !('kind' in packet)) return;
        this.listeners.forEach((cb) => cb(packet, 'broadcast'));
      };
    } catch {
      this.channel = null;
    }
  }

  stop(): void {
    if (!this.channel) return;
    try {
      this.channel.close();
    } catch {
      // ignore close errors
    }
    this.channel = null;
  }

  send(packet: TransportPacket): void {
    if (!this.channel) return;
    try {
      this.channel.postMessage(packet);
    } catch {
      // channel closed or unavailable
    }
  }

  onPacket(listener: (packet: TransportPacket, source: 'broadcast' | 'lan') => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export function normalizeLanEndpoint(raw: string | undefined | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('ws://') || trimmed.startsWith('wss://')) return trimmed;
  if (trimmed.startsWith('http://')) return `ws://${trimmed.slice(7).replace(/\/+$/, '')}`;
  if (trimmed.startsWith('https://')) return `wss://${trimmed.slice(8).replace(/\/+$/, '')}`;
  // Allow bare IP or IP:port (e.g. "192.168.1.42" -> "ws://192.168.1.42:8765")
  const hasPort = /:\d+$/.test(trimmed);
  return hasPort ? `ws://${trimmed}` : `ws://${trimmed}:8765`;
}

export function formatDisplayAddress(endpoint: string): string {
  return endpoint.replace(/^wss?:\/\//i, '').replace(/\/+$/, '');
}

/**
 * Direct local-network WebSocket transport (`ws://<local-ip>:<port>`).
 * No cloud hosting or external relay is used. Remembers the peer's local
 * address and automatically reconnects with exponential backoff when the
 * devices return to the same Wi-Fi network.
 */
export class DirectLanWebSocketTransport implements SyncTransport {
  private ws: WebSocket | null = null;
  private endpoint: string | null = null;
  private fallbackEndpoints: string[] = [];
  private candidateIndex = 0;
  private started = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private lastMessageAt = 0;
  private listeners = new Set<(packet: TransportPacket, source: 'broadcast' | 'lan') => void>();
  private stateListeners = new Set<(connected: boolean) => void>();

  setEndpoint(endpoint: string | undefined): void {
    const normalized = normalizeLanEndpoint(endpoint) || null;
    if (normalized === this.endpoint) return;
    this.endpoint = normalized;
    this.candidateIndex = 0;
    this.closeSocket();
    this.attempt = 0;
    if (this.started && this.endpoint) {
      this.connect();
    }
  }

  setFallbackEndpoints(endpoints: string[]): void {
    const next: string[] = [];
    const seen = new Set<string>();
    for (const raw of endpoints) {
      const normalized = normalizeLanEndpoint(raw);
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      next.push(normalized);
    }
    this.fallbackEndpoints = next;
  }

  getLastMessageAt(): number {
    return this.lastMessageAt;
  }

  getEndpoint(): string | null {
    return this.endpoint;
  }

  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  waitUntilConnected(timeoutMs = 5_000): Promise<boolean> {
    if (this.isConnected()) return Promise.resolve(true);
    if (!this.endpoint) return Promise.resolve(false);
    this.triggerReconnect();

    return new Promise((resolve) => {
      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        off();
        resolve(ok);
      };
      const off = this.onConnectionChange((connected) => {
        if (connected) finish(true);
      });
      const timer = setTimeout(() => finish(this.isConnected()), timeoutMs);
    });
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    if (this.endpoint) {
      this.connect();
    }
  }

  stop(): void {
    this.started = false;
    this.clearReconnectTimer();
    this.closeSocket();
  }

  triggerReconnect(): void {
    if (!this.started || !this.getActiveTargetEndpoint()) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.attempt = 0;
    this.clearReconnectTimer();
    this.connect();
  }

  /**
   * Tears down a potentially half-open (zombie) TCP socket after phone sleep
   * or router switch and immediately opens a fresh WebSocket connection.
   */
  forceReconnect(): void {
    if (!this.started || !this.getActiveTargetEndpoint()) return;
    this.clearReconnectTimer();
    this.closeSocket();
    this.attempt = 0;
    this.emitConnection(false);
    this.connect();
  }

  private getActiveTargetEndpoint(): string | null {
    const all: string[] = [];
    if (this.endpoint) all.push(this.endpoint);
    for (const fb of this.fallbackEndpoints) {
      if (!all.includes(fb)) all.push(fb);
    }
    if (all.length === 0) return null;
    return all[this.candidateIndex % all.length];
  }

  private advanceCandidateIfNeeded(): void {
    const total = new Set(
      [this.endpoint, ...this.fallbackEndpoints].filter((v): v is string => Boolean(v))
    ).size;
    if (total > 1 && this.attempt > 0 && this.attempt % 2 === 0) {
      this.candidateIndex = (this.candidateIndex + 1) % total;
    }
  }

  send(packet: TransportPacket): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(packet));
    } catch {
      // ignore send errors on closing socket
    }
  }

  onPacket(listener: (packet: TransportPacket, source: 'broadcast' | 'lan') => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  onConnectionChange(listener: (connected: boolean) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  private emitConnection(connected: boolean): void {
    this.stateListeners.forEach((cb) => cb(connected));
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private closeSocket(): void {
    if (!this.ws) return;
    const sock = this.ws;
    this.ws = null;
    sock.onopen = null;
    sock.onmessage = null;
    sock.onclose = null;
    sock.onerror = null;
    try {
      sock.close();
    } catch {
      // ignore
    }
  }

  private connect(): void {
    if (!this.started) return;
    const target = this.getActiveTargetEndpoint();
    if (!target) return;
    if (typeof WebSocket === 'undefined') return;

    // Validate strictly local/valid WebSocket schemes.
    if (!target.startsWith('ws://') && !target.startsWith('wss://')) {
      return;
    }

    try {
      const sock = new WebSocket(target);
      this.ws = sock;

      sock.onopen = () => {
        this.attempt = 0;
        this.lastMessageAt = Date.now();
        // Promote working fallback endpoint to primary automatically
        if (this.endpoint !== target) {
          this.endpoint = target;
          this.candidateIndex = 0;
        }
        this.emitConnection(true);
      };

      sock.onmessage = (event: MessageEvent) => {
        this.lastMessageAt = Date.now();
        try {
          const packet = JSON.parse(String(event.data)) as TransportPacket;
          if (!packet || typeof packet !== 'object' || !('kind' in packet)) return;
          this.listeners.forEach((cb) => cb(packet, 'lan'));
        } catch {
          // discard malformed payloads
        }
      };

      sock.onerror = () => {
        // close handler will schedule reconnect
      };

      sock.onclose = () => {
        if (this.ws === sock) {
          this.ws = null;
        }
        this.emitConnection(false);
        this.scheduleReconnect();
      };
    } catch {
      this.emitConnection(false);
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (!this.started || !this.getActiveTargetEndpoint()) return;
    this.clearReconnectTimer();
    const delayMs = Math.min(10_000, 1_000 * Math.pow(2, Math.min(this.attempt, 3)));
    this.attempt += 1;
    this.advanceCandidateIfNeeded();
    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, delayMs);
  }
}

export class CompositeLocalTransport implements SyncTransport {
  readonly broadcast = new LocalBroadcastTransport();
  readonly lan = new DirectLanWebSocketTransport();

  start(): void {
    this.broadcast.start();
    this.lan.start();
  }

  stop(): void {
    this.broadcast.stop();
    this.lan.stop();
  }

  send(packet: TransportPacket): void {
    this.broadcast.send(packet);
    this.lan.send(packet);
  }

  onPacket(listener: (packet: TransportPacket, source: 'broadcast' | 'lan') => void): () => void {
    const offBroadcast = this.broadcast.onPacket(listener);
    const offLan = this.lan.onPacket(listener);
    return () => {
      offBroadcast();
      offLan();
    };
  }
}
