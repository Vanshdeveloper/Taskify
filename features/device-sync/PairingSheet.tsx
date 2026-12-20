import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  Download,
  Laptop,
  Link2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import { GlassSheet } from '../../src/components/glassyui/GlassSheet';
import { GlassButton } from '../../src/components/glassyui/GlassButton';
import { feedback } from '../../src/utils/feedback';
import { deviceSyncEngine } from './syncEngine';
import { useDeviceSync } from './useDeviceSync';
import { formatSixDigitCode, isValidSixDigitCode, normalizeSixDigitCode } from './pairing';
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
  if (!timestamp) return 'Not synced yet';
  const diffSec = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(timestamp).toLocaleDateString();
}

export const PairingSheet: React.FC<PairingSheetProps> = ({ onClose, zIndexClass = 'z-[90]' }) => {
  const sync = useDeviceSync();
  const [tab, setTab] = useState<SheetTab>('host');
  const [codeInput, setCodeInput] = useState('');
  const [mergeStrategy, setMergeStrategy] = useState<InitialMergeStrategy>('merge');
  const [endpointInput, setEndpointInput] = useState(sync.localEndpoint);
  const [showAdvancedLan, setShowAdvancedLan] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setEndpointInput(sync.localEndpoint);
  }, [sync.localEndpoint]);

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

  const showTempNotice = (msg: string) => {
    setError(null);
    setNotice(msg);
    setTimeout(() => setNotice(null), 2800);
  };

  const handleGenerateCode = async () => {
    setBusy(true);
    setError(null);
    try {
      await deviceSyncEngine.startHostingPairing(endpointInput);
      feedback.playClick();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start pairing.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCode = async () => {
    if (!sync.activePairingCode) return;
    try {
      await navigator.clipboard.writeText(sync.activePairingCode);
      setCopiedCode(true);
      feedback.playClick();
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      showTempNotice('Copy failed — enter the 6 digits manually.');
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeSixDigitCode(codeInput);
    if (!isValidSixDigitCode(normalized)) {
      setError('Enter the 6-digit code shown on your other device.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const peer = await deviceSyncEngine.joinWithPairingCode(
        normalized,
        mergeStrategy,
        endpointInput
      );
      setCodeInput('');
      feedback.playSuccessChime();
      showTempNotice(`Linked with ${peer.name}. Future reconnects are automatic.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pairing failed.');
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
      showTempNotice('Synced locally across paired devices.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportSnapshot = async () => {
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
      showTempNotice('Encrypted snapshot saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const handleImportSnapshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const count = await deviceSyncEngine.importEncryptedSnapshot(text, 'merge');
      feedback.playSuccessChime();
      showTempNotice(`Merged ${count} updated record${count === 1 ? '' : 's'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decrypt snapshot.');
    } finally {
      e.target.value = '';
    }
  };

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const sheetContent = (
    <GlassSheet onClose={onClose} maxWidthClass="max-w-lg" zIndexClass={zIndexClass}>
      <div className="p-5 sm:p-6 space-y-5 max-h-[82vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[var(--accent-primary)]/15 text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Wifi className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                Connected Devices
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Local-only, end-to-end encrypted. No cloud or hosting.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-[var(--text-secondary)] active:scale-95 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Auto-reconnect guarantee */}
        <div className="rounded-2xl bg-[var(--accent-primary)]/10 border border-[var(--accent-primary)]/20 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
          <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
          <span>
            Pair once with a <strong className="text-[var(--text-primary)]">6-digit code</strong>.
            After that, paired devices reconnect and sync automatically whenever they are back together.
          </span>
        </div>

        {/* Status banner */}
        {error && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200">
            {notice}
          </div>
        )}

        {/* Paired Devices List */}
        {sync.peers.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                Paired ({sync.peers.length})
              </span>
              <button
                type="button"
                onClick={handleSyncNow}
                disabled={busy}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)] hover:opacity-80 active:scale-95 transition disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${sync.state === 'syncing' ? 'animate-spin' : ''}`} />
                Sync now
              </button>
            </div>
            <div className="rounded-2xl bg-black/20 border border-white/10 divide-y divide-white/8 overflow-hidden">
              {sync.peers.map((peer) => (
                <div
                  key={peer.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center text-[var(--text-primary)] shrink-0">
                      <PeerIcon platform={peer.platform} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {peer.name}
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {formatRelativeTime(peer.lastSyncedAt ?? peer.lastSeenAt)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deviceSyncEngine.unpairPeer(peer.id)}
                    aria-label={`Unpair ${peer.name}`}
                    className="p-2 rounded-xl text-[var(--text-secondary)] hover:text-rose-300 hover:bg-rose-500/10 active:scale-95 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* One-time Pairing Segmented Tabs */}
        <div className="space-y-3">
          <div className="grid grid-cols-2 p-1 rounded-2xl bg-black/25 border border-white/10">
            <button
              type="button"
              onClick={() => {
                setTab('host');
                setError(null);
              }}
              className={`py-2 px-3 rounded-xl text-xs font-medium transition active:scale-[0.98] ${
                tab === 'host'
                  ? 'bg-white/15 text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Show 6-Digit Code
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('join');
                setError(null);
              }}
              className={`py-2 px-3 rounded-xl text-xs font-medium transition active:scale-[0.98] ${
                tab === 'join'
                  ? 'bg-white/15 text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Enter Code
            </button>
          </div>

          {tab === 'host' ? (
            <div className="rounded-2xl bg-black/20 border border-white/10 p-4 text-center space-y-3">
              {sync.activePairingCode ? (
                <>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Enter this one-time code on your other device
                  </p>
                  <div className="text-4xl font-bold tracking-[0.22em] font-mono text-[var(--text-primary)] select-all py-1">
                    {formatSixDigitCode(sync.activePairingCode)}
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Expires in {formatCountdown(remainingSec)} · invalid immediately after linking
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <GlassButton
                      variant="standard"
                      size="sm"
                      onClick={handleCopyCode}
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedCode ? 'Copied' : 'Copy Code'}
                    </GlassButton>
                    <GlassButton
                      variant="subtle"
                      size="sm"
                      onClick={() => deviceSyncEngine.cancelPairing()}
                    >
                      Cancel
                    </GlassButton>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Generate a temporary 6-digit code to pair a phone, tablet, or browser window.
                  </p>
                  <GlassButton
                    variant="prominent"
                    size="sm"
                    onClick={handleGenerateCode}
                    disabled={busy}
                  >
                    <Link2 className="w-4 h-4" />
                    Generate 6-Digit Code
                  </GlassButton>
                </>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleJoin}
              className="rounded-2xl bg-black/20 border border-white/10 p-4 space-y-3"
            >
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-secondary)] mb-1.5">
                  One-time 6-digit code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={7}
                  placeholder="123 456"
                  value={codeInput}
                  onChange={(e) => setCodeInput(normalizeSixDigitCode(e.target.value))}
                  className="w-full rounded-xl bg-white/8 border border-white/12 px-3.5 py-2.5 text-center text-2xl font-mono tracking-[0.25em] text-[var(--text-primary)] placeholder:text-white/25 focus:outline-none focus:border-[var(--accent-primary)]/60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-secondary)] mb-1.5">
                  First-time merge
                </label>
                <select
                  value={mergeStrategy}
                  onChange={(e) => setMergeStrategy(e.target.value as InitialMergeStrategy)}
                  className="w-full rounded-xl bg-white/8 border border-white/12 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]/60"
                >
                  <option value="merge">Merge both devices (recommended)</option>
                  <option value="keep-local">Keep this device and push to other</option>
                  <option value="use-remote">Replace with the other device</option>
                </select>
              </div>

              <GlassButton
                type="submit"
                variant="prominent"
                size="sm"
                className="w-full justify-center"
                disabled={busy || !isValidSixDigitCode(codeInput)}
              >
                <Link2 className="w-4 h-4" />
                {busy ? 'Linking...' : 'Link Device'}
              </GlassButton>
            </form>
          )}
        </div>

        {/* Optional Local LAN Endpoint */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowAdvancedLan((v) => !v)}
            className="text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-secondary)] transition"
          >
            {showAdvancedLan ? 'Hide local network address' : 'Advanced: Direct local LAN address (ws://)'}
          </button>
          {showAdvancedLan && (
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="ws://192.168.1.42:8765"
                value={endpointInput}
                onChange={(e) => setEndpointInput(e.target.value)}
                className="flex-1 rounded-xl bg-white/8 border border-white/12 px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-white/30 focus:outline-none focus:border-[var(--accent-primary)]/60"
              />
              <GlassButton
                variant="standard"
                size="sm"
                onClick={() => {
                  void deviceSyncEngine.setLocalEndpoint(endpointInput);
                  showTempNotice('Local address saved.');
                }}
              >
                Save
              </GlassButton>
            </div>
          )}
        </div>

        {/* Offline Encrypted Snapshot Transfer */}
        {sync.isPaired && (
          <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--text-secondary)]">
              Offline encrypted transfer
            </span>
            <div className="flex items-center gap-2">
              <GlassButton variant="standard" size="sm" onClick={handleExportSnapshot}>
                <Download className="w-3.5 h-3.5" />
                Export
              </GlassButton>
              <GlassButton
                variant="standard"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="w-3.5 h-3.5" />
                Import
              </GlassButton>
              <input
                ref={fileInputRef}
                type="file"
                accept=".taskify-sync,.json"
                onChange={handleImportSnapshot}
                className="hidden"
              />
            </div>
          </div>
        )}
      </div>
    </GlassSheet>
  );

  if (typeof document === 'undefined') return sheetContent;
  return createPortal(sheetContent, document.body);
};
