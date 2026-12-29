import React, { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { SIGNATURE_TRANSITIONS } from '../../utils/motion';
import {
  X,
  Palette,
  Download,
  Upload,
  RotateCcw,
  Sliders,
  User,
  PanelTop,
  CheckCircle2,
  TrendingUp,
  ArrowUpRight,
  Vibrate,
  Volume2,
  Sparkles,
  CreditCard,
  DollarSign,
  ChevronRight,
  RefreshCw,
  Shield,
  Moon,
  Wifi,
  Trash2,
  Bell,
} from 'lucide-react';
import { formatDeviceSyncSummary, PairingSheet, useDeviceSync } from '@features/device-sync';
import { useAppNavigation, useAppSettings } from '../../context/AppContext';
import { CustomSelect } from '../ui/CustomSelect';
import { CustomTimePicker } from '../ui/CustomTimePicker';
import {
  DEFAULT_EVENING_BRIEFING_TIME,
  DEFAULT_MORNING_BRIEFING_TIME,
  getCommonTimeZones,
} from '../../utils/daypartGreetings';
import { POPULAR_CURRENCIES } from '../../utils/currency';
import { feedback } from '../../utils/feedback';
import { ThemeStudio } from '../settings/ThemeStudio';
import { KeyboardShortcutsSection } from '../settings/KeyboardShortcutsSection';
import { PaymentListenerControls } from '../settings/PaymentListenerControls';
import {
  APP_VERSION,
  useAppUpdater,
  formatDownloadSize,
} from '../../utils/updater';
import type { NavbarHeight } from '../../types';
import { GlassButton } from '../glassyui/GlassButton';

interface SlideOverInspectorProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SlideOverInspector: React.FC<SlideOverInspectorProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    settings,
    updateSettings,
    exportDataAsJson,
    importDataFromJson,
    resetToDefaults,
    clearAllData,
  } = useAppSettings();
  const {
    openExecutiveDashboard,
    openFocusShield,
    requestDelete,
  } = useAppNavigation();

  const [userNameInput, setUserNameInput] = useState(settings.userName);
  const [currencyInput, setCurrencyInput] = useState(settings.currency);
  const [budgetInput, setBudgetInput] = useState(settings.monthlyBudget.toString());
  const [localHapticIntensity, setLocalHapticIntensity] = useState(settings.hapticIntensity ?? 70);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [isPairingSheetOpen, setIsPairingSheetOpen] = useState(false);
  const deviceSync = useDeviceSync();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const hapticCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setCurrencyInput(settings.currency);
    setUserNameInput(settings.userName);
    setBudgetInput(settings.monthlyBudget.toString());
    setLocalHapticIntensity(settings.hapticIntensity ?? 70);
  }, [settings.currency, settings.userName, settings.monthlyBudget, settings.hapticIntensity]);

  useEffect(() => {
    return () => {
      if (hapticCommitTimerRef.current) clearTimeout(hapticCommitTimerRef.current);
    };
  }, []);

  const commitHapticIntensity = (val: number) => {
    if (hapticCommitTimerRef.current) {
      clearTimeout(hapticCommitTimerRef.current);
      hapticCommitTimerRef.current = null;
    }
    feedback.setHapticIntensity(val);
    feedback.playClick();
    updateSettings({ hapticIntensity: val });
  };

  const handleCurrencyChange = async (val: string) => {
    setCurrencyInput(val);
    await updateSettings({ currency: val, currencyExplicit: true });
    feedback.playClick();
  };

  const handleSaveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    const budgetVal = parseFloat(budgetInput) || 2400;
    await updateSettings({
      userName: userNameInput.trim() || 'Alex',
      currency: currencyInput.trim() || '$',
      monthlyBudget: budgetVal,
      currencyExplicit: true,
    });
    feedback.playClick();
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleNavbarHeightChange = async (height: NavbarHeight) => {
    feedback.playClick();
    await updateSettings({ navbarHeight: height });
  };

  const handleExportBackup = async () => {
    feedback.playClick();
    const jsonStr = await exportDataAsJson();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    link.href = url;
    link.download = `taskify-backup-${timestamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      feedback.playClick();
      const text = await file.text();
      const success = await importDataFromJson(text);
      if (success) {
        setImportStatus('Backup restored successfully!');
      } else {
        setImportStatus('Failed to parse backup format.');
      }
    } catch {
      setImportStatus('Error reading backup file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
      setTimeout(() => setImportStatus(null), 3000);
    }
  };

  const handleClearAllData = () => {
    feedback.playClick();
    requestDelete({
      title: 'Start Fresh?',
      message: 'Clear all tasks, habits, finances, notes, and history so you can start from zero. Your theme and preferences stay intact. This cannot be undone.',
      confirmText: 'Clear All Data',
      cancelText: 'Cancel',
      onConfirm: async () => {
        await clearAllData();
        onClose();
      },
    });
  };

  const handleResetDatabase = () => {
    feedback.playClick();
    requestDelete({
      title: 'Reset to Starter Database?',
      message: 'This will purge all local custom tasks, routines, and records, restoring clean defaults. Cannot be undone.',
      confirmText: 'Reset Database',
      cancelText: 'Cancel',
      onConfirm: async () => {
        await resetToDefaults();
        onClose();
      },
    });
  };

  // Software updates state via unified in-app updater store
  const {
    status: updaterStatus,
    progress: updateProgress,
    bytesDownloaded: updateBytesDownloaded,
    totalBytes: updateTotalBytes,
    error: updaterError,
    updateResult,
    isChecking: isCheckingUpdates,
    checkForUpdates: checkUpdatesFromStore,
    startDownloadAndInstall,
    relaunchInstaller,
  } = useAppUpdater();
  const [updateStatusNotice, setUpdateStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    // Defer update network check until after the sheet slide animation settles (~260ms)
    const timer = setTimeout(() => {
      checkUpdatesFromStore().catch(() => {});
    }, 260);
    return () => clearTimeout(timer);
  }, [isOpen, checkUpdatesFromStore]);

  const handleManualCheckUpdates = async () => {
    feedback.playClick();
    setUpdateStatusNotice(null);
    try {
      const res = await checkUpdatesFromStore({ force: true });
      if (res.error) {
        setUpdateStatusNotice(res.error);
      } else if (res.hasUpdate) {
        setUpdateStatusNotice(`Update v${res.latestVersion} available!`);
      } else {
        setUpdateStatusNotice('You are using the latest version');
      }
    } catch {
      setUpdateStatusNotice('Unable to check updates (offline)');
    } finally {
      setTimeout(() => setUpdateStatusNotice(null), 3500);
    }
  };

  const handleDownloadUpdate = async () => {
    feedback.playClick();
    await startDownloadAndInstall();
  };

  if (typeof document === 'undefined') return null;

  return (
    <>
      {createPortal(
        <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[75] flex justify-end select-none">
          {/* Lightweight Compositor Dimming Scrim */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SIGNATURE_TRANSITIONS.overlay}
            onClick={onClose}
            className="fixed inset-0 bg-black/75"
          />

          {/* Slide-over iOS Settings Sheet */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={SIGNATURE_TRANSITIONS.sheet}
            className="relative w-full sm:max-w-md md:max-w-lg lg:max-w-xl h-full z-10 flex flex-col shadow-lg sm:shadow-2xl border-l border-white/12 overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              contain: 'layout paint style',
            }}
          >
            {/* Opaque Header (matches Navbar safe area cleanly) */}
            <div
              className="sticky top-0 z-20 w-full min-h-[60px] px-5 sm:px-7 py-3 flex items-center justify-between border-b border-white/8 shrink-0"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                paddingTop: 'calc(max(var(--sat, 0px), 0.25rem) + 0.65rem)',
                paddingBottom: '0.65rem',
              }}
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/30 flex items-center justify-center text-[var(--accent-primary)]">
                  <Sliders className="w-4 h-4 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="font-display font-black text-lg text-white tracking-tight">
                    Settings
                  </h3>
                </div>
              </div>

              <GlassButton
                size="icon"
                variant="subtle"
                onClick={onClose}
                className="w-8 h-8"
                aria-label="Close Settings"
                title="Close Settings (ESC)"
              >
                <X className="w-4 h-4" />
              </GlassButton>
            </div>

            {/* Apple Settings Inset Grouped Scroll Body */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 flex flex-col gap-6 no-scrollbar pb-[max(var(--sab,0px),2.5rem)]">
              {/* Apple User Monogram Profile Card */}
              <div className="p-4 rounded-2xl glassy-ios-surface border flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-full flex items-center justify-center font-black text-base" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}>
                  {userNameInput.charAt(0).toUpperCase() || 'A'}
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-display text-base font-bold text-white truncate">
                    {userNameInput || 'Alex'}
                  </h4>
                  <p className="text-[11px] font-mono text-zinc-400 truncate">
                    Local workspace
                  </p>
                </div>
                {savedNotice && (
                  <span className="flex items-center gap-1 text-[11px] font-mono font-bold text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Saved
                  </span>
                )}
              </div>

              {/* ========================================================
                  SECTION 1: WORKSPACE & FINANCES (Apple Inset Grouped)
                  ======================================================== */}
              <div className="flex flex-col gap-1.5">
                <span className="px-3 text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                  Workspace
                </span>

                <div className="rounded-2xl glassy-ios-surface border overflow-hidden divide-y divide-white/6">
                  {/* Name Row */}
                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-blue-500/15 border border-blue-500/25 flex items-center justify-center text-blue-400 shrink-0">
                        <User className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-xs font-semibold text-white">Your Name</span>
                    </div>

                    <form onSubmit={handleSaveWorkspace} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={userNameInput}
                        onChange={(e) => setUserNameInput(e.target.value)}
                        onBlur={handleSaveWorkspace}
                        className="w-36 sm:w-44 h-8 px-2.5 rounded-lg solid-input text-xs font-medium text-white text-right focus:outline-none"
                      />
                    </form>
                  </div>

                  {/* Currency Format Row */}
                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
                        <DollarSign className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-xs font-semibold text-white">Currency Symbol</span>
                    </div>

                    <div className="w-36 sm:w-44 shrink-0">
                      <CustomSelect
                        value={currencyInput}
                        onChange={handleCurrencyChange}
                        options={POPULAR_CURRENCIES.map((c) => ({
                          value: c.symbol,
                          label: c.label,
                        }))}
                      />
                    </div>
                  </div>

                  {/* Monthly Budget Target Row */}
                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/25 flex items-center justify-center text-amber-400 shrink-0">
                        <CreditCard className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-xs font-semibold text-white">Monthly Budget</span>
                    </div>

                    <input
                      type="number"
                      value={budgetInput}
                      onChange={(e) => setBudgetInput(e.target.value)}
                      onBlur={handleSaveWorkspace}
                      className="w-36 sm:w-44 h-8 px-2.5 rounded-lg solid-input text-xs font-mono text-white text-right focus:outline-none"
                    />
                  </div>

                  {/* Executive Analytics Navigation Row */}
                  <div
                    onClick={() => {
                      feedback.playClick();
                      onClose();
                      openExecutiveDashboard();
                    }}
                    className="p-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-500/25 flex items-center justify-center text-cyan-400 shrink-0">
                        <TrendingUp className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold text-white">Analytics</span>
                        <span className="text-[10px] text-zinc-400">Trends and progress</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 text-zinc-400 text-xs font-semibold">
                      <span>Open</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </div>
                  </div>

                  {/* Focus Shield App Blocker Row */}
                  <div
                    onClick={() => {
                      feedback.playClick();
                      openFocusShield();
                    }}
                    className="p-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-orange-500/15 border border-orange-500/25 flex items-center justify-center text-orange-400 shrink-0">
                        <Shield className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold text-white">Focus Shield</span>
                        <span className="text-[10px] text-zinc-400">
                          {settings.focusLockEnabled
                            ? `${settings.focusBlockedApps?.length || 0} ${
                                (settings.focusBlockedApps?.length || 0) === 1 ? 'app' : 'apps'
                              } armed during Focus`
                            : 'Pause distracting apps during Focus'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 text-zinc-400 text-xs font-semibold">
                      <span>Setup</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </div>
                  </div>

                  {/* Automatic Payment Listener (Android only) */}
                  <PaymentListenerControls variant="row" />
                </div>
              </div>

              {/* ========================================================
                  SECTION 2: APPEARANCE & THEMES (Apple Inset Grouped)
                  ======================================================== */}
              <div className="flex flex-col gap-1.5">
                <span className="px-3 text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                  Appearance
                </span>

                <div className="rounded-2xl glassy-ios-surface border overflow-hidden divide-y divide-white/6">
                  {/* Themes Studio */}
                  <div className="p-3.5">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-7 h-7 rounded-lg bg-purple-500/15 border border-purple-500/25 flex items-center justify-center text-purple-400 shrink-0">
                        <Palette className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-xs font-semibold text-white">Theme & Colorway</span>
                    </div>
                    <ThemeStudio />
                  </div>

                  {/* Navbar Height Selector */}
                  <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center text-indigo-400 shrink-0">
                        <PanelTop className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-xs font-semibold text-white">Header Height</span>
                    </div>

                    <div className="flex items-center gap-1 bg-white/5 border border-white/8 rounded-xl p-0.5">
                      {(
                        [
                          { id: 'compact', label: 'Compact' },
                          { id: 'default', label: 'Default' },
                          { id: 'spacious', label: 'Spacious' },
                        ] as const
                      ).map((h) => {
                        const isSel = (settings.navbarHeight || 'default') === h.id;
                        return (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() => handleNavbarHeightChange(h.id)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                              isSel ? 'bg-white/15 text-white shadow-sm' : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            {h.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* ========================================================
                  SECTION 3: SOUND & HAPTICS (Apple Inset Grouped)
                  ======================================================== */}
              <div className="flex flex-col gap-1.5">
                <span className="px-3 text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                  Sound & Haptics
                </span>

                <div className="rounded-2xl glassy-ios-surface border overflow-hidden divide-y divide-white/6 shadow-lg">
                  {/* Haptic Vibration Row */}
                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-pink-500/15 border border-pink-500/25 flex items-center justify-center text-pink-400 shrink-0">
                        <Vibrate className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold text-white">Haptic Vibration</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-label="Haptic vibration"
                      aria-checked={settings.hapticFeedback !== false}
                      onClick={async () => {
                        const nextVal = !(settings.hapticFeedback !== false);
                        feedback.setHapticsEnabled(nextVal);
                        if (nextVal) feedback.playClick();
                        await updateSettings({ hapticFeedback: nextVal });
                      }}
                      className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
                        settings.hapticFeedback !== false ? 'bg-[var(--accent-primary)]' : 'bg-zinc-700'
                      }`}
                    >
                      <motion.div
                        initial={false}
                        animate={{ x: settings.hapticFeedback !== false ? 20 : 0 }}
                        transition={SIGNATURE_TRANSITIONS.micro}
                        className="w-5 h-5 rounded-full bg-white shadow-sm"
                      />
                    </button>
                  </div>

                  {/* Tactile Click Sound Style */}
                  <div className="p-3.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-7 h-7 rounded-lg bg-rose-500/15 border border-rose-500/25 flex items-center justify-center text-rose-400 shrink-0">
                          <Volume2 className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-xs font-semibold text-white">Click Sound</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 pt-0.5">
                      {(
                        [
                          { id: 'precision', label: 'Precision' },
                          { id: 'mechanical', label: 'Mechanical' },
                          { id: 'pop', label: 'Pop' },
                          { id: 'subtle', label: 'Subtle' },
                          { id: 'mute', label: 'Muted' },
                        ] as const
                      ).map((sound) => {
                        const currentSound = settings.hapticSound || 'precision';
                        const isSelected = currentSound === sound.id || (currentSound === 'apple' && sound.id === 'precision');
                        return (
                          <button
                            key={sound.id}
                            type="button"
                            onClick={async () => {
                              feedback.setHapticSound(sound.id);
                              feedback.playClick();
                              await updateSettings({ hapticSound: sound.id });
                            }}
                            className={`py-1.5 px-1.5 rounded-xl text-xs font-medium border text-center transition-colors pressable cursor-pointer truncate ${
                              isSelected
                                ? 'bg-white/15 text-white border-white/25 font-bold'
                                : 'text-zinc-400 hover:text-white border-white/6 hover:bg-white/[0.04]'
                            }`}
                          >
                            {sound.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Haptic Vibration Intensity Slider */}
                  {settings.hapticFeedback !== false && (
                    <div className="p-3.5 hairline-t flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Vibrate className="w-3.5 h-3.5 text-zinc-400" />
                          <span className="text-xs font-semibold text-white">Vibration Strength</span>
                        </div>
                        <span className="font-mono text-xs font-bold tabular-nums text-white bg-white/10 px-2 py-0.5 rounded-md border border-white/10">
                          {localHapticIntensity === 0 ? 'Off' : `${localHapticIntensity}%`}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 pt-1">
                        <span className="text-[11px] text-zinc-400">Soft</span>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          step="5"
                          value={localHapticIntensity}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setLocalHapticIntensity(val);
                            feedback.setHapticIntensity(val);
                            if (hapticCommitTimerRef.current) clearTimeout(hapticCommitTimerRef.current);
                            hapticCommitTimerRef.current = setTimeout(() => {
                              updateSettings({ hapticIntensity: val });
                            }, 150);
                          }}
                          onPointerUp={() => commitHapticIntensity(localHapticIntensity)}
                          onKeyUp={() => commitHapticIntensity(localHapticIntensity)}
                          className="flex-1 h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-[var(--accent-primary)]"
                        />
                        <span className="text-[11px] text-zinc-400">Max</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* ========================================================
                  SECTION 3A: NOTIFICATIONS (Timezone-Aware Briefings)
                  ======================================================== */}
              <div className="flex flex-col gap-1.5">
                <span className="px-3 text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                  Notifications
                </span>

                <div className="rounded-2xl glassy-ios-surface border overflow-hidden divide-y divide-white/6">
                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border"
                        style={{
                          backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                          borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
                          color: 'var(--accent-primary)',
                        }}
                      >
                        <Bell className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs font-semibold text-white">Daily Briefings</span>
                        <span className="text-[10px] text-zinc-400 truncate">Morning & evening only</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-label="Daily briefings"
                      aria-checked={settings.dailyBriefingEnabled !== false}
                      onClick={async () => {
                        const nextVal = !(settings.dailyBriefingEnabled !== false);
                        feedback.playClick();
                        await updateSettings({ dailyBriefingEnabled: nextVal });
                      }}
                      className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
                        settings.dailyBriefingEnabled !== false ? '' : 'bg-zinc-700'
                      }`}
                      style={{
                        backgroundColor: settings.dailyBriefingEnabled !== false ? 'var(--accent-primary)' : undefined,
                      }}
                    >
                      <motion.div
                        initial={false}
                        animate={{ x: settings.dailyBriefingEnabled !== false ? 20 : 0 }}
                        transition={SIGNATURE_TRANSITIONS.micro}
                        className="w-5 h-5 rounded-full bg-white shadow-sm"
                      />
                    </button>
                  </div>

                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-white shrink-0">Timezone</span>
                    <div className="w-44 sm:w-52 shrink-0">
                      <CustomSelect
                        value={settings.userTimeZone || 'auto'}
                        onChange={async (val) => {
                          feedback.playClick();
                          await updateSettings({ userTimeZone: val });
                        }}
                        options={getCommonTimeZones()}
                      />
                    </div>
                  </div>

                  {settings.dailyBriefingEnabled !== false && (
                    <div className="p-3.5 grid grid-cols-2 gap-2.5">
                      <div>
                        <span className="block text-[10px] text-zinc-400 mb-1">Morning</span>
                        <CustomTimePicker
                          value={settings.morningBriefingTime || DEFAULT_MORNING_BRIEFING_TIME}
                          onChange={async (timeStr) => {
                            feedback.playClick();
                            await updateSettings({ morningBriefingTime: timeStr });
                          }}
                          placeholder="09:30 AM"
                        />
                      </div>
                      <div>
                        <span className="block text-[10px] text-zinc-400 mb-1">Evening</span>
                        <CustomTimePicker
                          value={settings.eveningBriefingTime || DEFAULT_EVENING_BRIEFING_TIME}
                          onChange={async (timeStr) => {
                            feedback.playClick();
                            await updateSettings({ eveningBriefingTime: timeStr });
                          }}
                          placeholder="08:00 PM"
                          align="right"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* ========================================================
                  SECTION 3B: FOCUS TIMER (Minimal — auto-fits bezels)
                  ======================================================== */}
              <div className="flex flex-col gap-1.5">
                <span className="px-3 text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                  Focus Timer
                </span>

                <div className="rounded-2xl glassy-ios-surface border overflow-hidden divide-y divide-white/6">
                  {/* Focus Edge Progress Glow Toggle */}
                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/25 flex items-center justify-center text-[var(--accent-primary)] shrink-0">
                        <Sparkles className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-xs font-semibold text-white">Edge Progress Glow</span>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-label="Edge progress glow"
                      aria-checked={settings.focusEdgeProgress !== false}
                      onClick={async () => {
                        const nextVal = !(settings.focusEdgeProgress !== false);
                        feedback.playClick();
                        await updateSettings({ focusEdgeProgress: nextVal });
                      }}
                      className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
                        settings.focusEdgeProgress !== false ? '' : 'bg-zinc-700'
                      }`}
                      style={{
                        backgroundColor: settings.focusEdgeProgress !== false ? 'var(--accent-primary)' : undefined,
                      }}
                    >
                      <motion.div
                        initial={false}
                        animate={{ x: settings.focusEdgeProgress !== false ? 20 : 0 }}
                        transition={SIGNATURE_TRANSITIONS.micro}
                        className="w-5 h-5 rounded-full bg-white shadow-sm"
                      />
                    </button>
                  </div>

                  {/* 5s Auto Screen-Off */}
                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-zinc-800 border border-white/10 flex items-center justify-center shrink-0 text-zinc-300">
                        <Moon className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold text-white">5s Auto Screen-Off</span>
                        <span className="text-[10px] text-zinc-400">Dim display while running</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-label="5s Auto Screen-Off"
                      aria-checked={settings.focusAutoDim !== false}
                      onClick={async () => {
                        const nextVal = !(settings.focusAutoDim !== false);
                        feedback.playClick();
                        await updateSettings({ focusAutoDim: nextVal });
                      }}
                      className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
                        settings.focusAutoDim !== false ? '' : 'bg-zinc-700'
                      }`}
                      style={{
                        backgroundColor: settings.focusAutoDim !== false ? 'var(--accent-primary)' : undefined,
                      }}
                    >
                      <motion.div
                        initial={false}
                        animate={{ x: settings.focusAutoDim !== false ? 20 : 0 }}
                        transition={SIGNATURE_TRANSITIONS.micro}
                        className="w-5 h-5 rounded-full bg-white shadow-sm"
                      />
                    </button>
                  </div>
                </div>
              </div>

              {/* ========================================================
                  SECTION 4: DATA & BACKUP (Apple Inset Grouped)
                  ======================================================== */}
              <div className="flex flex-col gap-1.5">
                <span className="px-3 text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                  Data & Sync
                </span>

                <div className="rounded-2xl glassy-ios-surface border overflow-hidden divide-y divide-white/6">
                  {importStatus && (
                    <div className="p-3 bg-white/5 text-xs text-white text-center font-mono">
                      {importStatus}
                    </div>
                  )}

                  {/* Connected Devices (Local Sync) Row */}
                  <div
                    onClick={() => {
                      feedback.playClick();
                      setIsPairingSheetOpen(true);
                    }}
                    className="p-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/25 flex items-center justify-center text-[var(--accent-primary)] shrink-0">
                        <Wifi className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs font-semibold text-white">Connected Devices</span>
                        <span className="text-[10px] text-zinc-400 truncate inline-flex items-center gap-1.5">
                          {deviceSync.isPaired && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                deviceSync.state === 'syncing'
                                  ? 'bg-sky-400 animate-pulse'
                                  : deviceSync.onlineCount > 0
                                    ? 'bg-emerald-400'
                                    : 'bg-amber-400'
                              }`}
                            />
                          )}
                          <span>
                            {formatDeviceSyncSummary({
                              isPaired: deviceSync.isPaired,
                              peerCount: deviceSync.peers.length,
                              onlineCount: deviceSync.onlineCount,
                              pendingChanges: deviceSync.pendingChanges,
                              state: deviceSync.state,
                            })}
                          </span>
                        </span>
                      </div>
                    </div>

                    <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                  </div>

                  {/* Export Backup Row */}
                  <div
                    onClick={handleExportBackup}
                    className="p-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
                        <Download className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold text-white">Export Backup</span>
                      </div>
                    </div>

                    <ChevronRight className="w-4 h-4 text-zinc-500" />
                  </div>

                  {/* Restore Backup Row */}
                  <label className="p-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.04] transition-colors cursor-pointer">
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-blue-500/15 border border-blue-500/25 flex items-center justify-center text-blue-400 shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold text-white">Restore Backup</span>
                      </div>
                    </div>

                    <ChevronRight className="w-4 h-4 text-zinc-500" />
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>

                  {/* Clear All Data (Start Fresh from Zero) Row */}
                  <div
                    onClick={handleClearAllData}
                    className="p-3.5 flex items-center justify-between gap-3 hover:bg-rose-500/10 transition-colors cursor-pointer text-rose-400"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-rose-500/15 border border-rose-500/25 flex items-center justify-center text-rose-400 shrink-0">
                        <Trash2 className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold">Clear All Data</span>
                        <span className="text-[10px] text-rose-300/70">Start fresh with zero items</span>
                      </div>
                    </div>

                    <ChevronRight className="w-4 h-4 text-rose-500/50" />
                  </div>

                  {/* Reset Database Row */}
                  <div
                    onClick={handleResetDatabase}
                    className="p-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.04] transition-colors cursor-pointer text-zinc-300"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-white/[0.06] border border-white/10 flex items-center justify-center text-zinc-300 shrink-0">
                        <RotateCcw className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold">Reset Data</span>
                        <span className="text-[10px] text-zinc-400">Load sample starter data</span>
                      </div>
                    </div>

                    <ChevronRight className="w-4 h-4 text-zinc-500" />
                  </div>
                </div>
              </div>

              {/* ========================================================
                  SECTION 5: SOFTWARE UPDATES
                  ======================================================== */}
              <div className="flex flex-col gap-1.5">
                <span className="px-3 text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                  Software Updates
                </span>

                <div className="rounded-2xl glassy-ios-surface border overflow-hidden p-3.5 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border"
                        style={{
                          backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                          borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
                          color: 'var(--accent-primary)',
                        }}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-white">Taskify v{APP_VERSION}</span>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-400 truncate block">
                          {updateStatusNotice ? (
                            <span className="text-emerald-400">{updateStatusNotice}</span>
                          ) : updaterError ? (
                            <span className="text-rose-400">{updaterError}</span>
                          ) : updateResult?.hasUpdate ? (
                            <span className="text-amber-400">v{updateResult.latestVersion} available</span>
                          ) : isCheckingUpdates ? (
                            'Checking...'
                          ) : (
                            'Up to date'
                          )}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleManualCheckUpdates}
                      disabled={isCheckingUpdates}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/6 hover:bg-white/10 border border-white/8 text-[11px] font-semibold text-zinc-200 pressable transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      <RefreshCw className={`w-3 h-3 ${isCheckingUpdates ? 'animate-spin' : ''}`} />
                      <span>{isCheckingUpdates ? 'Checking' : 'Check'}</span>
                    </button>
                  </div>

                  {(updaterStatus === 'downloading' || updaterStatus === 'verifying' || updaterStatus === 'restarting') && (
                    <div className="p-2.5 rounded-xl bg-black/25 border border-white/6 flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white text-[11px]">
                          {updaterStatus === 'verifying'
                            ? 'Verifying...'
                            : updaterStatus === 'restarting'
                            ? 'Restarting...'
                            : 'Downloading...'}
                        </span>
                        <span className="font-mono text-[11px] font-bold tabular-nums text-[var(--accent-primary)]">
                          {updaterStatus === 'verifying' || updaterStatus === 'restarting'
                            ? '100%'
                            : updateProgress > 0
                            ? `${updateProgress}%`
                            : '...'}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full w-full rounded-full origin-left transition-transform duration-200"
                          style={{
                            transform: `scaleX(${updaterStatus === 'downloading' ? Math.max(0.05, updateProgress / 100) : 1})`,
                            backgroundColor: 'var(--accent-primary)',
                          }}
                        />
                      </div>
                      <div className="text-[10px] font-mono text-zinc-400 tabular-nums">
                        {updateBytesDownloaded > 0 ? formatDownloadSize(updateBytesDownloaded) : '0 MB'} /{' '}
                        {updateTotalBytes > 0 ? formatDownloadSize(updateTotalBytes) : '—'}
                      </div>
                    </div>
                  )}

                  {(updaterStatus === 'installing' || updaterStatus === 'completed') && (
                    <button
                      type="button"
                      onClick={relaunchInstaller}
                      className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl font-semibold text-xs pressable cursor-pointer w-full"
                      style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Install v{updateResult?.latestVersion || APP_VERSION}</span>
                    </button>
                  )}

                  {updaterStatus !== 'downloading' &&
                    updaterStatus !== 'verifying' &&
                    updaterStatus !== 'restarting' &&
                    updaterStatus !== 'installing' &&
                    updaterStatus !== 'completed' &&
                    updateResult?.hasUpdate &&
                    updateResult.release?.downloadUrl && (
                      <button
                        type="button"
                        onClick={handleDownloadUpdate}
                        className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl font-semibold text-xs pressable cursor-pointer w-full"
                        style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download v{updateResult.latestVersion}</span>
                      </button>
                    )}
                </div>
              </div>

              {/* ========================================================
                  SECTION 6: KEYBOARD SHORTCUTS (desktop only)
                  ======================================================== */}
              <KeyboardShortcutsSection compact />
            </div>
          </motion.aside>
        </div>
      )}
        </AnimatePresence>,
        document.body
      )}
      <AnimatePresence>
        {isPairingSheetOpen && (
          <PairingSheet onClose={() => setIsPairingSheetOpen(false)} zIndexClass="z-[90]" />
        )}
      </AnimatePresence>
    </>
  );
};
