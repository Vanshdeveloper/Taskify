import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { SIGNATURE_TRANSITIONS } from '../../utils/motion';
import { Capacitor } from '@capacitor/core';
import {
  Shield,
  ShieldCheck,
  ShieldAlert,
  Search,
  Lock,
  Plus,
  Check,
  X,
  RefreshCw,
  PanelTop,
  ExternalLink,
  Smartphone,
  Monitor,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { feedback } from '../../utils/feedback';
import {
  sanitizeBlockedApps,
  isProtectedSystemTarget,
  shouldFocusShieldBeLocked,
} from '../../utils/focusShield';
import {
  getFocusInstalledApps,
  getFocusPermissionStatusSafe,
  openFocusPermissionSettingsSafe,
  requestAddQuickSettingsTileSafe,
  type FocusPermissionStatus,
  type InstalledAppInfo,
} from '../../utils/widgetSync';
import { useFocusTimer } from '../../hooks/useFocusTimer';
import { GlassSheet } from '../glassyui/GlassSheet';
import { GlassButton } from '../glassyui/GlassButton';

interface FocusShieldSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export const FocusShieldSheet: React.FC<FocusShieldSheetProps> = ({ isOpen, onClose }) => {
  const { settings, updateSettings } = useApp();
  const timer = useFocusTimer();

  const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  const isElectronDesktop = typeof window !== 'undefined' && Boolean(window.electronAPI?.syncFocusShield);

  const [installedApps, setInstalledApps] = useState<InstalledAppInfo[]>([]);
  const [isLoadingApps, setIsLoadingApps] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [customAppInput, setCustomAppInput] = useState('');
  const [inputNotice, setInputNotice] = useState<string | null>(null);
  const [tileNotice, setTileNotice] = useState<string | null>(null);
  const [permStatus, setPermStatus] = useState<FocusPermissionStatus>({
    usageAccess: !isNativeAndroid,
    overlay: !isNativeAndroid,
    notifications: true,
  });

  const blockedApps = useMemo(
    () => sanitizeBlockedApps(settings.focusBlockedApps),
    [settings.focusBlockedApps]
  );
  const blockedSet = useMemo(() => new Set(blockedApps.map((b) => b.toLowerCase())), [blockedApps]);
  const isEnabled = Boolean(settings.focusLockEnabled);
  const isStrictMode = Boolean(settings.focusLockStrictMode);
  const isTileAutoStart = settings.focusTileAutoStartTimer !== false;

  const isCurrentlyLocked = useMemo(
    () =>
      shouldFocusShieldBeLocked({
        status: timer.status,
        mode: timer.mode,
        enabled: isEnabled,
        blockedApps,
        remainingMs: timer.remainingMs,
      }),
    [timer.status, timer.mode, isEnabled, blockedApps, timer.remainingMs]
  );

  const refreshPermissionsAndApps = useCallback(async () => {
    setIsLoadingApps(true);
    try {
      const [apps, perms] = await Promise.all([
        getFocusInstalledApps(),
        getFocusPermissionStatusSafe(),
      ]);
      setInstalledApps(apps);
      setPermStatus(perms);
    } finally {
      setIsLoadingApps(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setInputNotice(null);
    setTileNotice(null);
    refreshPermissionsAndApps();

    const handleResume = () => {
      if (!document.hidden) {
        getFocusPermissionStatusSafe().then(setPermStatus).catch(() => {});
      }
    };
    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);
    return () => {
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [isOpen, refreshPermissionsAndApps]);

  // Combine discovered apps with any manually saved targets not present in launcher list
  const mergedApps = useMemo(() => {
    const map = new Map<string, InstalledAppInfo>();
    for (const app of installedApps) {
      map.set(app.packageName.toLowerCase(), app);
    }
    for (const pkg of blockedApps) {
      const key = pkg.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          packageName: pkg,
          label: pkg.replace(/\.exe$/i, ''),
          category: 'Selected',
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const aSelected = blockedSet.has(a.packageName.toLowerCase());
      const bSelected = blockedSet.has(b.packageName.toLowerCase());
      if (aSelected !== bSelected) return aSelected ? -1 : 1;
      return a.label.localeCompare(b.label);
    });
  }, [installedApps, blockedApps, blockedSet]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return mergedApps;
    return mergedApps.filter(
      (a) => a.label.toLowerCase().includes(q) || a.packageName.toLowerCase().includes(q)
    );
  }, [mergedApps, searchQuery]);

  const toggleAppBlocked = async (packageName: string) => {
    feedback.playClick();
    if (isProtectedSystemTarget(packageName)) {
      setInputNotice('System controls & phone apps stay unlocked for safety.');
      return;
    }
    const lower = packageName.toLowerCase();
    const exists = blockedSet.has(lower);
    const nextList = exists
      ? blockedApps.filter((item) => item.toLowerCase() !== lower)
      : sanitizeBlockedApps([...blockedApps, packageName]);
    await updateSettings({
      focusBlockedApps: nextList,
      focusLockEnabled: nextList.length > 0 ? (exists ? settings.focusLockEnabled : true) : settings.focusLockEnabled,
    });
  };

  const handleAddCustomApp = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = customAppInput.trim();
    if (!raw) return;
    if (isProtectedSystemTarget(raw)) {
      setInputNotice('System shells, Taskify, and dialers are protected and cannot be locked.');
      return;
    }
    feedback.playClick();
    const nextList = sanitizeBlockedApps([...blockedApps, raw]);
    await updateSettings({
      focusBlockedApps: nextList,
      focusLockEnabled: true,
    });
    setCustomAppInput('');
    setInputNotice(null);
  };

  const handlePinControlTile = async () => {
    feedback.playClick();
    const res = await requestAddQuickSettingsTileSafe();
    if (res.status === 'added') {
      setTileNotice('Focus Time tile added to Quick Settings.');
    } else if (res.status === 'already_added') {
      setTileNotice('Focus Time is already in your Quick Settings.');
    } else if (res.status === 'error_in_progress') {
      setTileNotice('A tile pin dialog is already open — finish it or swipe down Quick Settings.');
    } else if (!res.supported || res.status.startsWith('error')) {
      setTileNotice('Swipe down Quick Settings twice -> tap Edit (pencil) -> drag "Focus Time" into active tiles.');
    } else {
      setTileNotice('Tile add cancelled. You can add "Focus Time" anytime from Quick Settings edit mode.');
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <GlassSheet
          onClose={onClose}
          zIndexClass="z-[110]"
          maxWidthClass="max-w-lg"
          className="px-5 pt-2 sm:p-6 gap-4"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-3 hairline-b shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center border shrink-0"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                  borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
                  color: 'var(--accent-primary)',
                }}
              >
                {isCurrentlyLocked ? <Lock className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-base font-bold text-white tracking-tight truncate">
                    Focus Shield
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                      isCurrentlyLocked
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : isEnabled
                        ? 'bg-white/8 text-zinc-200 border-white/15'
                        : 'bg-white/5 text-zinc-400 border-white/10'
                    }`}
                  >
                    {isCurrentlyLocked ? 'Locked' : isEnabled ? 'Armed' : 'Off'}
                  </span>
                </div>
              </div>
            </div>

            <GlassButton
              size="icon"
              variant="subtle"
              onClick={() => {
                feedback.playClick();
                onClose();
              }}
              className="w-8 h-8 shrink-0"
              aria-label="Close Focus Shield"
            >
              <X className="w-4 h-4" />
            </GlassButton>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-3 pr-0.5">
            {/* Master Controls Card */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/8 divide-y divide-white/6">
              {/* Toggle Focus Shield */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-semibold text-white">Enable Shield</span>
                  <span className="text-[11px] text-zinc-400 mt-0.5">
                    Blocks selected apps while Focus runs
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label="Enable Focus Shield"
                  aria-checked={isEnabled}
                  onClick={() => {
                    feedback.playClick();
                    updateSettings({ focusLockEnabled: !isEnabled });
                  }}
                  className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
                    isEnabled ? 'bg-[var(--accent-primary)]' : 'bg-zinc-700'
                  }`}
                >
                  <motion.div
                    initial={false}
                    animate={{ x: isEnabled ? 20 : 0 }}
                    transition={SIGNATURE_TRANSITIONS.micro}
                    className="w-5 h-5 rounded-full bg-white shadow-sm"
                  />
                </button>
              </div>

              {/* Strict Mode Toggle */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-semibold text-white">Strict Lock</span>
                  <span className="text-[11px] text-zinc-400 mt-0.5">
                    Hide bypass until timer ends
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label="Strict lock mode"
                  aria-checked={isStrictMode}
                  onClick={() => {
                    feedback.playClick();
                    updateSettings({ focusLockStrictMode: !isStrictMode });
                  }}
                  className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
                    isStrictMode ? 'bg-[var(--accent-primary)]' : 'bg-zinc-700'
                  }`}
                >
                  <motion.div
                    initial={false}
                    animate={{ x: isStrictMode ? 20 : 0 }}
                    transition={SIGNATURE_TRANSITIONS.micro}
                    className="w-5 h-5 rounded-full bg-white shadow-sm"
                  />
                </button>
              </div>

              {isNativeAndroid && (
                <div className="p-3.5 flex items-center justify-between gap-3">
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs font-semibold text-white">Quick Tile Auto-Start</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Quick tile auto-start"
                    aria-checked={isTileAutoStart}
                    onClick={() => {
                      feedback.playClick();
                      updateSettings({ focusTileAutoStartTimer: !isTileAutoStart });
                    }}
                    className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
                      isTileAutoStart ? 'bg-[var(--accent-primary)]' : 'bg-zinc-700'
                    }`}
                  >
                    <motion.div
                      initial={false}
                      animate={{ x: isTileAutoStart ? 20 : 0 }}
                      transition={SIGNATURE_TRANSITIONS.micro}
                      className="w-5 h-5 rounded-full bg-white shadow-sm"
                    />
                  </button>
                </div>
              )}
            </div>

            {/* Android Native Permissions + Control Center Quick Settings Tile */}
            {isNativeAndroid && (
              <div className="rounded-2xl bg-white/[0.03] border border-white/8 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                    <span className="text-xs font-bold text-white">Android Guard</span>
                  </div>
                  {permStatus.usageAccess && permStatus.overlay ? (
                    <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" /> Ready
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono text-amber-400 flex items-center gap-1">
                      <ShieldAlert className="w-3 h-3" /> Setup Needed
                    </span>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-black/25 border border-white/6">
                    <span className="text-xs font-semibold text-white truncate">Usage Access</span>
                    {permStatus.usageAccess ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 shrink-0">
                        Granted
                      </span>
                    ) : (
                      <GlassButton
                        size="sm"
                        variant="standard"
                        onClick={() => openFocusPermissionSettingsSafe('usage')}
                        className="h-7 px-2.5 rounded-full text-[11px] shrink-0"
                      >
                        <span>Grant</span>
                        <ExternalLink className="w-3 h-3" />
                      </GlassButton>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-black/25 border border-white/6">
                    <span className="text-xs font-semibold text-white truncate">Display Over Apps</span>
                    {permStatus.overlay ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 shrink-0">
                        Granted
                      </span>
                    ) : (
                      <GlassButton
                        size="sm"
                        variant="standard"
                        onClick={() => openFocusPermissionSettingsSafe('overlay')}
                        className="h-7 px-2.5 rounded-full text-[11px] shrink-0"
                      >
                        <span>Grant</span>
                        <ExternalLink className="w-3 h-3" />
                      </GlassButton>
                    )}
                  </div>
                </div>

                <GlassButton
                  size="sm"
                  variant="prominent"
                  onClick={handlePinControlTile}
                  className="w-full h-9 rounded-xl text-xs"
                >
                  <PanelTop className="w-3.5 h-3.5" />
                  <span>Pin Quick Tile</span>
                </GlassButton>

                <AnimatePresence>
                  {tileNotice && (
                    <motion.p
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={SIGNATURE_TRANSITIONS.micro}
                      className="text-[11px] text-zinc-300 leading-snug px-1"
                    >
                      {tileNotice}
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* Desktop System Tray & Process Guard */}
            {!isNativeAndroid && (
              <div className="rounded-2xl bg-white/[0.03] border border-white/8 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Monitor className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                    <span className="text-xs font-bold text-white">Desktop App Guard</span>
                  </div>
                  {isElectronDesktop && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/12 text-emerald-300 border border-emerald-500/25">
                      Tray Active
                    </span>
                  )}
                </div>

                <form onSubmit={handleAddCustomApp} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={customAppInput}
                    onChange={(e) => setCustomAppInput(e.target.value)}
                    placeholder="Process name (e.g. discord, steam)"
                    className="flex-1 h-9 px-3 rounded-xl solid-input text-xs text-white placeholder-zinc-400 focus:outline-none"
                  />
                  <GlassButton
                    size="sm"
                    variant="prominent"
                    type="submit"
                    className="h-9 px-3 rounded-xl text-xs shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </GlassButton>
                </form>
              </div>
            )}

            {/* Notice shown on both Android & Desktop */}
            <AnimatePresence>
              {inputNotice && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={SIGNATURE_TRANSITIONS.micro}
                  className="text-[11px] text-amber-400 font-medium px-1"
                >
                  {inputNotice}
                </motion.p>
              )}
            </AnimatePresence>

            {/* App Selection List */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/8 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">
                  Blocked Apps ({blockedApps.length})
                </span>
                <GlassButton
                  size="sm"
                  variant="subtle"
                  onClick={refreshPermissionsAndApps}
                  className="h-7 px-2.5 rounded-full text-[11px]"
                >
                  <RefreshCw className={`w-3 h-3 ${isLoadingApps ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </GlassButton>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search apps..."
                  className="w-full h-9 pl-8 pr-3 rounded-xl solid-input text-xs text-white placeholder-zinc-400 focus:outline-none"
                />
              </div>

              <div className="max-h-56 overflow-y-auto no-scrollbar space-y-1.5 pr-0.5">
                {filteredApps.length === 0 ? (
                  <div className="py-6 text-center text-xs text-zinc-400">
                    {isLoadingApps
                      ? 'Scanning installed apps...'
                      : 'No apps detected. Type a process name above to add one.'}
                  </div>
                ) : (
                  filteredApps.map((app) => {
                    const isChecked = blockedSet.has(app.packageName.toLowerCase());
                    return (
                      <button
                        key={app.packageName}
                        type="button"
                        onClick={() => toggleAppBlocked(app.packageName)}
                        className={`w-full flex items-center justify-between gap-3 p-2 rounded-xl border transition-colors text-left glassy-pressable cursor-pointer ${
                          isChecked
                            ? 'bg-white/[0.08] border-[var(--accent-primary)]/45'
                            : 'bg-white/[0.02] border-white/6 hover:bg-white/[0.05]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {app.iconBase64 ? (
                            <img
                              src={app.iconBase64}
                              alt=""
                              className="w-7 h-7 rounded-lg shrink-0 object-cover"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-lg bg-white/8 border border-white/10 flex items-center justify-center text-[11px] font-bold text-zinc-300 shrink-0 uppercase">
                              {app.label.charAt(0) || '?'}
                            </div>
                          )}
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-white block truncate">
                              {app.label}
                            </span>
                            <span className="text-[10px] font-mono text-zinc-400 block truncate">
                              {app.packageName}
                            </span>
                          </div>
                        </div>

                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                            isChecked
                              ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white'
                              : 'border-white/25 bg-white/5 text-transparent'
                          }`}
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-3 pt-3 pb-4 sm:pb-0 hairline-t shrink-0">
            <GlassButton
              size="sm"
              variant="subtle"
              disabled={blockedApps.length === 0}
              onClick={() => {
                feedback.playClick();
                updateSettings({ focusBlockedApps: [], focusLockEnabled: false });
              }}
              className="h-9 px-3 rounded-xl text-xs disabled:opacity-40"
            >
              Allow All
            </GlassButton>

            <GlassButton
              size="sm"
              variant="prominent"
              onClick={() => {
                feedback.playClick();
                onClose();
              }}
              className="h-9 px-5 rounded-xl text-xs"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Done</span>
            </GlassButton>
          </div>
        </GlassSheet>
      )}
    </AnimatePresence>,
    document.body
  );
};
