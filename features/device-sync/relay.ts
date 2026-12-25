export type RelayMode = 'websocket' | 'webdav';

export interface RelayConfig {
  url: string;
  mode: RelayMode;
  username?: string;
  password?: string;
  lastRelaySyncAt?: number | null;
}

export function classifyRelayUrl(raw: string | undefined | null): RelayMode | 'invalid' {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return 'invalid';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'wss:' || parsed.protocol === 'ws:') return 'websocket';
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return 'webdav';
    return 'invalid';
  } catch {
    return 'invalid';
  }
}

export function normalizeRelayUrl(raw: string | undefined | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  const mode = classifyRelayUrl(trimmed);
  if (mode === 'invalid') return '';
  return trimmed.replace(/\/+$/, '');
}

/**
 * Builds the deterministic per-room encrypted snapshot file URL for a WebDAV folder or file endpoint.
 * Data stored at this URL is strictly AES-256-GCM encrypted before upload.
 */
export function buildWebDavSnapshotUrl(baseUrl: string, roomIdHash: string): string {
  const clean = normalizeRelayUrl(baseUrl);
  if (!clean) return '';
  if (clean.toLowerCase().endsWith('.taskify-sync') || clean.toLowerCase().endsWith('.json')) {
    return clean;
  }
  const safeRoom = (roomIdHash || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'default';
  return `${clean}/taskify-${safeRoom}.taskify-sync`;
}

export function buildBasicAuthHeader(username?: string, password?: string): string | null {
  const user = (username ?? '').trim();
  const pass = password ?? '';
  if (!user && !pass) return null;
  const raw = `${user}:${pass}`;
  if (typeof btoa === 'function') {
    return `Basic ${btoa(raw)}`;
  }
  if (typeof Buffer !== 'undefined') {
    return `Basic ${Buffer.from(raw, 'utf-8').toString('base64')}`;
  }
  return null;
}

export async function pushWebDavSnapshot(
  config: RelayConfig,
  roomIdHash: string,
  encryptedJson: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; status: number }> {
  const targetUrl = buildWebDavSnapshotUrl(config.url, roomIdHash);
  if (!targetUrl) return { ok: false, status: 0 };
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
  };
  const auth = buildBasicAuthHeader(config.username, config.password);
  if (auth) headers.Authorization = auth;

  const res = await fetchImpl(targetUrl, {
    method: 'PUT',
    headers,
    body: encryptedJson,
  });
  return { ok: res.ok, status: res.status };
}

export async function pullWebDavSnapshot(
  config: RelayConfig,
  roomIdHash: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ found: boolean; payload: string | null; status: number }> {
  const targetUrl = buildWebDavSnapshotUrl(config.url, roomIdHash);
  if (!targetUrl) return { found: false, payload: null, status: 0 };
  const headers: Record<string, string> = {};
  const auth = buildBasicAuthHeader(config.username, config.password);
  if (auth) headers.Authorization = auth;

  const res = await fetchImpl(targetUrl, {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  if (res.status === 404 || res.status === 204) {
    return { found: false, payload: null, status: res.status };
  }
  if (!res.ok) {
    throw new Error(`Relay returned HTTP ${res.status}`);
  }
  const text = await res.text();
  return { found: Boolean(text.trim()), payload: text.trim() ? text : null, status: res.status };
}
