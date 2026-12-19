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
      setTileNotice('Focus Shield tile added to Control Center.');
    } else if (res.status === 'already_added') {
      setTileNotice('Focus Shield is already in your Control Center.');
    } else if (!res.supported) {
      setTileNotice('Swipe down Quick Settings twice -> tap Edit (pencil) -> drag "Focus Shield" into active tiles.');
    } else {
      setTileNotice('Tile add cancelled. You can add it anytime from Quick Settings edit mode.');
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
          className="px-5 pb-5 pt-2 sm:p-6 gap-4"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-3 hairline-b shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center border shrink-0 shadow-sm"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--accent-primary) 16%, transparent)',
                  borderColor: 'color-mix(in srgb, var(--accent-primary) 32%, transparent)',
                  color: 'var(--accent-primary)',
                }}
              >
                {isCurrentlyLocked ? <Lock className="w-5 h-5" /> : <Shield className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-base font-bold text-white tracking-tight truncate">
                    Focus Shield
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                      isCurrentlyLocked
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : isEnabled
                        ? 'bg-orange-500/15 text-orange-300 border-orange-500/30'
                        : 'bg-white/5 text-zinc-400 border-white/10'
                    }`}
                  >
                    {isCurrentlyLocked ? 'LOCKED NOW' : isEnabled ? 'ARMED' : 'OFF'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                  Pauses distracting apps automatically while Focus runs.
                </p>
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
          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-3.5 pr-0.5">
            {/* Master Controls Card */}
            <div className="rounded-2xl glassy-ios-surface border divide-y divide-white/6">
              {/* Toggle Focus Shield */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-semibold text-white">Enable Focus Shield</span>
                  <span className="text-[10px] text-zinc-400 leading-tight mt-0.5">
                    Activates during Focus timer & lifts immediately on breaks or completion.
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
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
                    className="w-5 h-5 rounded-full bg-white shadow-md"
                  />
                </button>
              </div>

              {/* Strict Mode Toggle */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-semibold text-white">Strict Lock Mode</span>
                  <span className="text-[10px] text-zinc-400 leading-tight mt-0.5">
                    Hides "End Focus" bypass until timer reaches 00:00.
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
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
                    className="w-5 h-5 rounded-full bg-white shadow-md"
                  />
                </button>
              </div>

              {isNativeAndroid && (
                <div className="p-3.5 flex items-center justify-between gap-3">
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs font-semibold text-white">Control Center Auto-Start</span>
                    <span className="text-[10px] text-zinc-400 leading-tight mt-0.5">
                      Tapping the Quick Settings tile starts Focus Timer immediately.
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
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
                      className="w-5 h-5 rounded-full bg-white shadow-md"
                    />
                  </button>
                </div>
              )}
            </div>

            {/* Android Native Permissions + Control Center Quick Settings Tile */}
            {isNativeAndroid && (
              <div className="rounded-2xl glassy-ios-surface border p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-3.5 h-3.5 text-orange-400" />
                    <span className="text-xs font-bold text-white">Android Control Center & Guard</span>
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
                  {/* Usage Access Row */}
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/6">
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-white block">App Usage Access</span>
                      <span className="text-[10px] text-zinc-400 block truncate">
                        Detects when a blocked app opens
                      </span>
                    </div>
                    {permStatus.usageAccess ? (
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 shrink-0">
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

                  {/* Overlay Display Row */}
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/6">
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-white block">Display Over Other Apps</span>
                      <span className="text-[10px] text-zinc-400 block truncate">
                        Shows the instant Focus Lock Shield screen
                      </span>
                    </div>
                    {permStatus.overlay ? (
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 shrink-0">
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

                <div className="pt-1 flex flex-col gap-2">
                  <GlassButton
                    size="sm"
                    variant="prominent"
                    onClick={handlePinControlTile}
                    className="w-full h-9 rounded-xl text-xs"
                  >
                    <PanelTop className="w-3.5 h-3.5" />
                    <span>Add Control Center Quick Tile</span>
                  </GlassButton>

                  {tileNotice && (
                    <p className="text-[11px] font-mono text-zinc-300 leading-relaxed px-1">
                      {tileNotice}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Desktop System Tray & Process Guard Notice */}
            {!isNativeAndroid && (
              <div className="rounded-2xl glassy-ios-surface border p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Monitor className="w-3.5 h-3.5 text-orange-400" />
                    <span className="text-xs font-bold text-white">Desktop System Tray & App Guard</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/6 text-zinc-300 border border-white/10">
                    {isElectronDesktop ? 'Tray Active' : 'Desktop Ready'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Control Focus Shield from your taskbar System Tray. Focusing a blocked desktop app during Focus Mode returns Taskify to the front automatically.
                </p>

                <form onSubmit={handleAddCustomApp} className="flex items-center gap-2 pt-0.5">
                  <input
                    type="text"
                    value={customAppInput}
                    onChange={(e) => setCustomAppInput(e.target.value)}
                    placeholder="Add app process (e.g. discord, spotify, steam)..."
                    className="flex-1 h-9 px-3 rounded-xl solid-input text-xs text-white placeholder-zinc-500 focus:outline-none"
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

                {inputNotice && (
                  <p className="text-[11px] text-amber-400 font-mono">{inputNotice}</p>
                )}
              </div>
            )}

            {/* App Selection List */}
            <div className="rounded-2xl glassy-ios-surface border p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">
                  Apps Blocked During Focus ({blockedApps.length})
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
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search installed apps..."
                  className="w-full h-9 pl-8 pr-3 rounded-xl solid-input text-xs text-white placeholder-zinc-500 focus:outline-none"
                />
              </div>

              <div className="max-h-56 overflow-y-auto no-scrollbar space-y-1.5 pr-0.5">
                {filteredApps.length === 0 ? (
                  <div className="py-6 text-center text-xs text-zinc-500">
                    {isLoadingApps
                      ? 'Scanning installed apps...'
                      : 'No matching apps found. On Desktop, add a process name above.'}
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
                            ? 'bg-orange-500/12 border-orange-500/35'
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
                            <span className="text-[10px] font-mono text-zinc-500 block truncate">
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
          <div className="flex items-center justify-between gap-3 pt-3 hairline-t shrink-0">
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
