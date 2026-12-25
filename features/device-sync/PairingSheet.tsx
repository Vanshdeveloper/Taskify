import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  Download,
  Laptop,
  RefreshCw,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { GlassSheet } from '../../src/components/glassyui/GlassSheet';
import { GlassButton } from '../../src/components/glassyui/GlassButton';
import { feedback } from '../../src/utils/feedback';
import { deviceSyncEngine } from './syncEngine';
import { useDeviceSync } from './useDeviceSync';
import { formatSixDigitCode, isValidSixDigitCode, normalizeSixDigitCode } from './pairing';
import { formatDisplayAddress } from './transport';
import { formatDeviceSyncSummary } from './presence';
import type { InitialMergeStrategy, SyncPeerPlatform } from './types';

interface PairingSheetProps {
  onClose: () => void;
  zIndexClass?: string;
}

type SheetTab = 'host' | 'join';

function PeerIcon({ platform }: { platform: SyncPeerPlatform }) {
  if (platform === 'desktop') return <Laptop className="w-4 h-4" />;
  if (platform === 'ios' || platform === 'android') return <Smartphone className="w-4 h-4" />;
  return <Tablet className="w-4 h-4" />;
}

function formatRelativeTime(timestamp?: number | null): string {
  if (!timestamp) return 'Waiting';
  const diffSec = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(timestamp).toLocaleDateString();
}

export const PairingSheet: React.FC<PairingSheetProps> = ({
  onClose,
  zIndexClass = 'z-[90]',
}) => {
  const sync = useDeviceSync();
  const [tab, setTab] = useState<SheetTab>('host');
  const [codeInput, setCodeInput] = useState('');
  const [addressInput, setAddressInput] = useState(() =>
    sync.hubDisplayAddress || formatDisplayAddress(sync.localEndpoint)
  );
  const [mergeStrategy, setMergeStrategy] = useState<InitialMergeStrategy>('merge');
  const [copiedTarget, setCopiedTarget] = useState<'code' | 'addr' | null>(null);
  const [editingPairedAddr, setEditingPairedAddr] = useState(false);
  const [relayOpen, setRelayOpen] = useState(false);
  const [relayUrlInput, setRelayUrlInput] = useState(() => sync.relayUrl || '');
  const [relayUserInput, setRelayUserInput] = useState(() => sync.relayUsername || '');
  const [relayPassInput, setRelayPassInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    void deviceSyncEngine.discoverLocalHub();
  }, []);

  useEffect(() => {
    const next = sync.hubDisplayAddress || formatDisplayAddress(sync.localEndpoint);
    if (next && !addressInput) {
      setAddressInput(next);
    }
  }, [sync.hubDisplayAddress, sync.localEndpoint, addressInput]);

  useEffect(() => {
    if (sync.relayUrl && !relayUrlInput) {
      setRelayUrlInput(sync.relayUrl);
    }
    if (sync.relayUsername && !relayUserInput) {
      setRelayUserInput(sync.relayUsername);
    }
  }, [sync.relayUrl, sync.relayUsername, relayUrlInput, relayUserInput]);

  useEffect(() => {
    if (!sync.pairingExpiresAt) {
      setRemainingSec(0);
      return;
    }
    const tick = () => {
      setRemainingSec(Math.max(0, Math.ceil((sync.pairingExpiresAt! - Date.now()) / 1000)));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [sync.pairingExpiresAt]);

  const showNotice = (msg: string) => {
    setError(null);
    setNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(null), 2400);
  };

  const copyText = async (value: string, target: 'code' | 'addr') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedTarget(target);
      feedback.playClick();
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedTarget(null), 1600);
    } catch {
      showNotice(value);
    }
  };

  const handleGenerateCode = async () => {
    setBusy(true);
    setError(null);
    try {
      await deviceSyncEngine.startHostingPairing(displayAddr ? undefined : addressInput);
      feedback.playClick();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create code.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeSixDigitCode(codeInput);
    if (!isValidSixDigitCode(normalized)) {
      setError('Enter the 6-digit code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const peer = await deviceSyncEngine.joinWithPairingCode(
        normalized,
        mergeStrategy,
        addressInput
      );
      setCodeInput('');
      feedback.playSuccessChime();
      showNotice(`Connected to ${peer.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect.');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusy(true);
    setError(null);
    try {
      await deviceSyncEngine.syncNow();
      feedback.playClick();
      showNotice('Synced');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportFile = async () => {
    try {
      const encrypted = await deviceSyncEngine.exportEncryptedSnapshot();
      const blob = new Blob([encrypted], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `taskify-sync-${new Date().toISOString().slice(0, 10)}.taskify-sync`;
      a.click();
      URL.revokeObjectURL(url);
      feedback.playClick();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const count = await deviceSyncEngine.importEncryptedSnapshot(text, 'merge');
      feedback.playSuccessChime();
      showNotice(`Updated ${count} item${count === 1 ? '' : 's'}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid file.');
    } finally {
      e.target.value = '';
    }
  };

  const formatCountdown = (sec: number) =>
    `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  const displayAddr = sync.hubDisplayAddress || formatDisplayAddress(sync.localEndpoint);

  const sheetContent = (
    <GlassSheet onClose={onClose} maxWidthClass="max-w-sm" zIndexClass={zIndexClass}>
      <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Connect Devices
          </h2>
          <GlassButton
            size="icon"
            variant="subtle"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8"
          >
            <X className="w-4 h-4" />
          </GlassButton>
        </div>

        {/* Inline feedback */}
        {(error || sync.lastError) && (
          <p className="text-xs text-rose-300 bg-rose-500/12 rounded-xl px-3 py-2">
            {error || sync.lastError}
          </p>
        )}
        {notice && (
          <p className="text-xs text-emerald-300 bg-emerald-500/12 rounded-xl px-3 py-2">
            {notice}
          </p>
        )}

        {/* Paired devices */}
        {sync.peers.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                {formatDeviceSyncSummary({
                  isPaired: sync.isPaired,
                  peerCount: sync.peers.length,
                  onlineCount: sync.onlineCount,
                  pendingChanges: sync.pendingChanges,
                  state: sync.state,
                })}
              </span>
              <button
                type="button"
                onClick={handleSyncNow}
                disabled={busy}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-primary)] hover:opacity-80 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${sync.state === 'syncing' ? 'animate-spin' : ''}`} />
                Sync
              </button>
            </div>
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 divide-y divide-white/[0.06]">
              {sync.peers.map((peer) => (
                <div key={peer.id} className="px-3 py-2.5 flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="relative text-[var(--text-secondary)] shrink-0">
                      <PeerIcon platform={peer.platform} />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-[var(--bg-card)] ${
                          sync.state === 'syncing' && peer.online
                            ? 'bg-sky-400 animate-pulse'
                            : peer.online
                              ? 'bg-emerald-400'
                              : 'bg-amber-400'
                        }`}
                      />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {peer.name}
                      </p>
                      <p className="text-[10px] text-[var(--text-secondary)]">
                        {peer.online
                          ? `Online · ${formatRelativeTime(peer.lastSyncedAt ?? peer.lastSeenAt)}`
                          : sync.pendingChanges > 0
                            ? `Offline · ${sync.pendingChanges} waiting`
                            : `Offline · ${formatRelativeTime(peer.lastSeenAt)}`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deviceSyncEngine.unpairPeer(peer.id)}
                    aria-label={`Remove ${peer.name}`}
                    className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-rose-300 hover:bg-rose-500/10 pressable transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Inline address updater if router IP ever changes (no need to forget/re-pair) */}
            {sync.onlineCount === 0 && (
              editingPairedAddr ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    setError(null);
                    try {
                      await deviceSyncEngine.setLocalEndpoint(addressInput);
                      setEditingPairedAddr(false);
                      showNotice('Reconnecting...');
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Invalid address.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="flex items-center gap-2 pt-0.5"
                >
                  <input
                    type="text"
                    placeholder="192.168.1.42:8765"
                    value={addressInput}
                    onChange={(e) => setAddressInput(e.target.value)}
                    className="flex-1 rounded-xl bg-white/[0.06] border border-white/12 px-2.5 py-1.5 text-[11px] font-mono text-[var(--text-primary)] placeholder:text-white/25 focus:outline-none focus:border-[var(--accent-primary)]/60"
                  />
                  <GlassButton type="submit" variant="standard" size="sm" disabled={busy}>
                    Save
                  </GlassButton>
                </form>
              ) : (
                <div className="flex items-center justify-between px-1 pt-0.5">
                  <span className="text-[10px] font-mono text-[var(--text-secondary)] truncate">
                    {formatDisplayAddress(sync.localEndpoint) || displayAddr || 'No address set'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAddressInput(formatDisplayAddress(sync.localEndpoint) || displayAddr);
                      setEditingPairedAddr(true);
                    }}
                    className="text-[10px] font-medium text-[var(--accent-primary)] hover:opacity-80 cursor-pointer shrink-0"
                  >
                    Change address
                  </button>
                </div>
              )
            )}
          </div>
        )}

        {/* Segmented control */}
        <div role="tablist" className="grid grid-cols-2 p-1 rounded-xl bg-black/25 border border-white/10">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'host'}
            onClick={() => {
              setTab('host');
              setError(null);
            }}
            className={`py-1.5 rounded-lg text-xs font-medium transition-colors pressable cursor-pointer ${
              tab === 'host'
                ? 'bg-white/14 text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Show Code
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'join'}
            onClick={() => {
              setTab('join');
              setError(null);
            }}
            className={`py-1.5 rounded-lg text-xs font-medium transition-colors pressable cursor-pointer ${
              tab === 'join'
                ? 'bg-white/14 text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Enter Code
          </button>
        </div>

        {tab === 'host' ? (
          <div className="space-y-3">
            {sync.activePairingCode ? (
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 text-center space-y-2.5">
                <div className="text-3xl font-bold tracking-[0.22em] font-mono text-[var(--text-primary)] select-all">
                  {formatSixDigitCode(sync.activePairingCode)}
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] font-mono">
                  {formatCountdown(remainingSec)}
                </p>
                <div className="flex items-center justify-center gap-2 pt-0.5">
                  <GlassButton
                    variant="standard"
                    size="sm"
                    onClick={() => copyText(sync.activePairingCode!, 'code')}
                  >
                    {copiedTarget === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedTarget === 'code' ? 'Copied' : 'Copy'}
                  </GlassButton>
                  <GlassButton
                    variant="subtle"
                    size="sm"
                    onClick={() => deviceSyncEngine.cancelPairing()}
                  >
                    Cancel
                  </GlassButton>
                </div>
              </div>
            ) : (
              <GlassButton
                variant="prominent"
                size="md"
                onClick={handleGenerateCode}
                disabled={busy}
                className="w-full justify-center"
              >
                New 6-Digit Code
              </GlassButton>
            )}

            {/* Shared device address so any phone, tablet, or desktop on the same router can connect */}
            {displayAddr ? (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08]">
                <div className="inline-flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      sync.lanConnected ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  <span className="text-[11px] text-[var(--text-secondary)]">Device address</span>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(displayAddr, 'addr')}
                  className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--text-primary)] hover:opacity-80 cursor-pointer"
                >
                  <span>{displayAddr}</span>
                  {copiedTarget === 'addr' ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3 text-[var(--text-secondary)]" />
                  )}
                </button>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1 px-0.5">
                  Device address
                </label>
                <input
                  type="text"
                  placeholder="192.168.1.42:8765"
                  value={addressInput}
                  onChange={(e) => setAddressInput(e.target.value)}
                  className="w-full rounded-xl bg-white/[0.06] border border-white/12 px-3 py-2 text-xs font-mono text-[var(--text-primary)] placeholder:text-white/25 focus:outline-none focus:border-[var(--accent-primary)]/60"
                />
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleJoin} className="space-y-3">
            <div>
              <label className="block text-[11px] text-[var(--text-secondary)] mb-1 px-0.5">
                6-digit code
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={7}
                placeholder="123 456"
                value={codeInput}
                onChange={(e) => setCodeInput(normalizeSixDigitCode(e.target.value))}
                className="w-full rounded-xl bg-white/[0.06] border border-white/12 px-3 py-2.5 text-center text-xl font-mono tracking-[0.22em] text-[var(--text-primary)] placeholder:text-white/25 focus:outline-none focus:border-[var(--accent-primary)]/60"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[var(--text-secondary)] mb-1 px-0.5">
                Device address
              </label>
              <input
                type="text"
                placeholder="192.168.1.42:8765"
                value={addressInput}
                onChange={(e) => setAddressInput(e.target.value)}
                className="w-full rounded-xl bg-white/[0.06] border border-white/12 px-3 py-2 text-xs font-mono text-[var(--text-primary)] placeholder:text-white/25 focus:outline-none focus:border-[var(--accent-primary)]/60"
              />
            </div>

            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-[11px] text-[var(--text-secondary)]">Data</span>
              <select
                value={mergeStrategy}
                onChange={(e) => setMergeStrategy(e.target.value as InitialMergeStrategy)}
                className="rounded-lg bg-white/[0.06] border border-white/12 px-2.5 py-1.5 text-[11px] text-[var(--text-primary)] focus:outline-none"
              >
                <option value="merge">Merge both</option>
                <option value="keep-local">Keep mine</option>
                <option value="use-remote">Use other</option>
              </select>
            </div>

            <GlassButton
              type="submit"
              variant="prominent"
              size="md"
              disabled={busy || !isValidSixDigitCode(codeInput)}
              className="w-full justify-center"
            >
              {busy ? 'Connecting...' : 'Connect'}
            </GlassButton>
          </form>
        )}

        {/* Optional encrypted relay for mobile data / away-from-home sync */}
        <div className="pt-2 border-t border-white/[0.08] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setRelayOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  sync.relayUrl ? 'bg-emerald-400' : 'bg-zinc-600'
                }`}
              />
              <span>{sync.relayUrl ? 'Away-from-home relay active' : 'Away-from-home relay'}</span>
            </button>

            {sync.isPaired && (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleExportFile}
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  Export
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  Import
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".taskify-sync,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>
            )}
          </div>

          {relayOpen && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError(null);
                try {
                  await deviceSyncEngine.setRelayConfig({
                    url: relayUrlInput,
                    username: relayUserInput,
                    password: relayPassInput,
                  });
                  feedback.playClick();
                  showNotice(relayUrlInput.trim() ? 'Relay saved' : 'Relay removed');
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Invalid relay URL.');
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-2 rounded-xl bg-white/[0.03] border border-white/[0.08] p-2.5"
            >
              <input
                type="url"
                placeholder="wss://relay.example.com or https://dav.example.com"
                value={relayUrlInput}
                onChange={(e) => setRelayUrlInput(e.target.value)}
                className="w-full rounded-lg bg-white/[0.06] border border-white/12 px-2.5 py-1.5 text-[11px] font-mono text-[var(--text-primary)] placeholder:text-white/25 focus:outline-none focus:border-[var(--accent-primary)]/60"
              />
              {relayUrlInput.trim().toLowerCase().startsWith('http') && (
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    placeholder="User (optional)"
                    value={relayUserInput}
                    onChange={(e) => setRelayUserInput(e.target.value)}
                    className="rounded-lg bg-white/[0.06] border border-white/12 px-2 py-1.5 text-[11px] text-[var(--text-primary)] placeholder:text-white/25 focus:outline-none"
                  />
                  <input
                    type="password"
                    placeholder="Password"
                    value={relayPassInput}
                    onChange={(e) => setRelayPassInput(e.target.value)}
                    className="rounded-lg bg-white/[0.06] border border-white/12 px-2 py-1.5 text-[11px] text-[var(--text-primary)] placeholder:text-white/25 focus:outline-none"
                  />
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-[var(--text-secondary)]">
                  End-to-end encrypted on device.
                </span>
                <div className="flex items-center gap-1.5">
                  {sync.relayUrl && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deviceSyncEngine.setRelayConfig(null);
                        setRelayUrlInput('');
                        setRelayUserInput('');
                        setRelayPassInput('');
                        showNotice('Relay removed');
                      }}
                      className="text-[10px] text-rose-300 hover:opacity-80 cursor-pointer px-1.5"
                    >
                      Clear
                    </button>
                  )}
                  <GlassButton type="submit" variant="standard" size="sm" disabled={busy}>
                    Save
                  </GlassButton>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </GlassSheet>
  );

  if (typeof document === 'undefined') return sheetContent;
  return createPortal(sheetContent, document.body);
};
