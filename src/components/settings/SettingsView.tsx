import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { SIGNATURE_TRANSITIONS } from '../../utils/motion';
import {
  ShieldCheck,
  Download,
  Upload,
  RefreshCw,
  User,
  CheckCircle2,
  Palette,
  PanelTop,
  TrendingUp,
  ArrowUpRight,
  Vibrate,
  Volume2,
  DollarSign,
  Sparkles,
  Shield,
  Moon,
  Wifi,
  Trash2,
  Bell,
} from 'lucide-react';
import { formatDeviceSyncSummary, PairingSheet, useDeviceSync } from '@features/device-sync';
import { useApp } from '../../context/AppContext';
import { GlassButton } from '../glassyui/GlassButton';
import { CustomSelect } from '../ui/CustomSelect';
import { CustomTimePicker } from '../ui/CustomTimePicker';
import {
  DEFAULT_EVENING_BRIEFING_TIME,
  DEFAULT_MORNING_BRIEFING_TIME,
  getCommonTimeZones,
} from '../../utils/daypartGreetings';
import { POPULAR_CURRENCIES } from '../../utils/currency';
import { feedback } from '../../utils/feedback';
import { ThemeStudio } from './ThemeStudio';
import { KeyboardShortcutsSection } from './KeyboardShortcutsSection';
import { PaymentListenerControls } from './PaymentListenerControls';
import { AppLogoMark } from '../ui/BrandLogo';
import {
  APP_VERSION,
  useAppUpdater,
  formatDownloadSize,
} from '../../utils/updater';
import type { NavbarHeight } from '../../types';

export const SettingsView: React.FC = () => {
  const {
    settings,
    updateSettings,
    exportDataAsJson,
    importDataFromJson,
    resetToDefaults,
    clearAllData,
    openExecutiveDashboard,
    openFocusShield,
    requestDelete,
  } = useApp();

  const [userNameInput, setUserNameInput] = useState(settings.userName);
  const [currencyInput, setCurrencyInput] = useState(settings.currency);
  const [budgetInput, setBudgetInput] = useState(settings.monthlyBudget.toString());
  const [localHapticIntensity, setLocalHapticIntensity] = useState(settings.hapticIntensity ?? 70);
  const [savedNotice, setSavedNotice] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [isPairingSheetOpen, setIsPairingSheetOpen] = useState(false);
  const deviceSync = useDeviceSync();
  const hapticCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setUserNameInput(settings.userName);
    setCurrencyInput(settings.currency);
    setBudgetInput(settings.monthlyBudget.toString());
    setLocalHapticIntensity(settings.hapticIntensity ?? 70);
  }, [settings.userName, settings.currency, settings.monthlyBudget, settings.hapticIntensity]);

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

  const handleSavePreferences = async (e: React.FormEvent) => {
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
    setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleNavbarHeightChange = async (height: NavbarHeight) => {
    feedback.playClick();
    await updateSettings({ navbarHeight: height });
  };

  const handleDownloadBackup = async () => {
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
      const text = await file.text();
      const ok = await importDataFromJson(text);
      if (ok) {
        feedback.playClick();
        setImportStatus('Backup restored successfully.');
      } else {
        setImportStatus('Failed to restore: invalid backup schema.');
      }
    } catch {
      setImportStatus('Error reading backup file.');
    }

    setTimeout(() => setImportStatus(null), 3500);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClearAll = () => {
    feedback.playClick();
    requestDelete({
      title: 'Start Fresh?',
      message: 'Clear all tasks, habits, finances, notes, and history so you can start from zero. Your theme and preferences stay intact. This cannot be undone.',
      confirmText: 'Clear All Data',
      cancelText: 'Cancel',
      onConfirm: async () => {
        await clearAllData();
      },
    });
  };

  const handleReset = () => {
    feedback.playClick();
    requestDelete({
      title: 'Reset Starter Data?',
      message: 'Reset your database to starter demo data? This overwrites all current tasks, habits, finance entries, and notes.',
      confirmText: 'Reset Database',
      cancelText: 'Cancel',
      onConfirm: async () => {
        await resetToDefaults();
      },
    });
  };

  useEffect(() => {
    checkUpdatesFromStore().catch(() => {});
  }, [checkUpdatesFromStore]);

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

  return (
    <div className="flex flex-col gap-4 sm:gap-5 max-w-4xl mx-auto w-full pb-28 sm:pb-24 select-none relative z-10">
      {/* Header */}
      <div className="pt-1">
        <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
          Settings
        </h1>
      </div>

      {/* Profile */}
      <div
        className="solid-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl border flex flex-col gap-4"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-card)' }}
      >
        <div className="flex items-center justify-between pb-3 hairline-b">
          <div className="flex items-center gap-2.5">
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
                color: 'var(--accent-primary)',
              }}
            >
              <User className="w-3.5 h-3.5" />
            </div>
            <h2 className="font-display text-sm font-bold text-white tracking-tight">
              Profile
            </h2>
          </div>

          <AnimatePresence>
            {savedNotice && (
              <motion.span
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={SIGNATURE_TRANSITIONS.micro}
                className="flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-emerald-400"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Saved</span>
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        <form onSubmit={handleSavePreferences} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
                Display Name
              </label>
              <div className="relative">
                <User className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={userNameInput}
                  onChange={(e) => setUserNameInput(e.target.value)}
                  placeholder="Your name"
                  className="w-full pl-8 pr-3 py-2 rounded-xl solid-input text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
                Currency
              </label>
              <CustomSelect
                value={currencyInput}
                onChange={handleCurrencyChange}
                options={POPULAR_CURRENCIES.map((c) => ({
                  value: c.symbol,
                  label: c.label,
                }))}
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
                Monthly Budget
              </label>
              <div className="relative">
                <DollarSign className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input
                  type="number"
                  value={budgetInput}
                  onChange={(e) => setBudgetInput(e.target.value)}
                  placeholder="2400"
                  className="w-full pl-8 pr-3 py-2 rounded-xl solid-input text-xs text-white focus:outline-none font-mono font-semibold tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl font-semibold text-xs pressable cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
            >
              Save
            </button>
          </div>
        </form>
      </div>

      {/* Quick Launch Row: Analytics & Focus Shield */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          className="solid-card p-4 rounded-2xl flex items-center justify-between gap-3 border cursor-pointer text-left pressable"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-card)' }}
          onClick={() => {
            feedback.playClick();
            openExecutiveDashboard();
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center border shrink-0"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
                color: 'var(--accent-primary)',
              }}
            >
              <TrendingUp className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm font-bold text-white tracking-tight">
                Analytics
              </h3>
              <p className="text-[11px] text-zinc-400 truncate">
                Trends and progress
              </p>
            </div>
          </div>
          <ArrowUpRight className="w-4 h-4 text-zinc-400 shrink-0" />
        </button>

        <button
          type="button"
          className="solid-card p-4 rounded-2xl flex items-center justify-between gap-3 border cursor-pointer text-left pressable"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-card)' }}
          onClick={() => {
            feedback.playClick();
            openFocusShield();
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center border shrink-0"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
                color: 'var(--accent-primary)',
              }}
            >
              <Shield className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm font-bold text-white tracking-tight">
                Focus Shield
              </h3>
              <p className="text-[11px] text-zinc-400 truncate">
                {settings.focusLockEnabled
                  ? `${settings.focusBlockedApps?.length || 0} ${
                      (settings.focusBlockedApps?.length || 0) === 1 ? 'app' : 'apps'
                    } armed`
                  : 'Off'}
              </p>
            </div>
          </div>
          <GlassButton
            size="sm"
            variant="subtle"
            className="rounded-xl px-3 h-8 text-xs shrink-0"
            onClick={(e) => {
              e.stopPropagation();
              feedback.playClick();
              openFocusShield();
            }}
          >
            <span>Setup</span>
          </GlassButton>
        </button>
      </div>

      {/* Automatic Payment Listener (Android only) */}
      <PaymentListenerControls variant="card" />

      {/* Appearance & Header */}
      <div
        className="solid-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl flex flex-col gap-4 border"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-card)' }}
      >
        <div className="flex items-center gap-2.5 pb-3 hairline-b">
          <div
            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border"
            style={{
              backgroundColor: 'color-mix(in srgb, #a855f7 14%, transparent)',
              borderColor: 'color-mix(in srgb, #a855f7 26%, transparent)',
              color: '#c084fc',
            }}
          >
            <Palette className="w-3.5 h-3.5" />
          </div>
          <h2 className="font-display text-sm font-bold text-white tracking-tight">
            Appearance
          </h2>
        </div>

        <ThemeStudio />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3 hairline-t">
          <div className="flex items-center gap-2.5">
            <PanelTop className="w-3.5 h-3.5 text-zinc-400" />
            <span className="text-xs font-semibold text-white">Header Height</span>
          </div>
          <div className="grid grid-cols-3 gap-1 segmented-track sm:w-64">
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
                  className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer pressable ${
                    isSel ? 'segmented-thumb-active text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {h.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sound & Haptics */}
      <div
        className="solid-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl flex flex-col gap-4 border"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-card)' }}
      >
        <div className="flex items-center justify-between gap-4 pb-3 hairline-b">
          <div className="flex items-center gap-2.5">
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border"
              style={{
                backgroundColor: 'color-mix(in srgb, #f59e0b 14%, transparent)',
                borderColor: 'color-mix(in srgb, #f59e0b 26%, transparent)',
                color: '#fbbf24',
              }}
            >
              <Vibrate className="w-3.5 h-3.5" />
            </div>
            <h2 className="font-display text-sm font-bold text-white tracking-tight">
              Sound & Haptics
            </h2>
          </div>

          <button
            type="button"
            role="switch"
            aria-label="Haptic vibration"
            aria-checked={settings.hapticFeedback !== false}
            onClick={async () => {
              const nextVal = !(settings.hapticFeedback !== false);
              feedback.setHapticsEnabled(nextVal);
              if (nextVal) {
                feedback.playClick();
              }
              await updateSettings({ hapticFeedback: nextVal });
            }}
            className={`w-11 h-6 rounded-full p-0.5 transition-colors duration-200 cursor-pointer shrink-0 flex items-center justify-start pressable ${
              settings.hapticFeedback !== false ? '' : 'bg-white/12'
            }`}
            style={{
              backgroundColor: settings.hapticFeedback !== false ? 'var(--accent-primary)' : undefined,
            }}
          >
            <motion.div
              initial={false}
              animate={{ x: settings.hapticFeedback !== false ? 20 : 0 }}
              transition={SIGNATURE_TRANSITIONS.micro}
              className="w-5 h-5 rounded-full bg-white shadow-sm"
            />
          </button>
        </div>

        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            <Volume2 className="w-3.5 h-3.5 text-zinc-400" />
            <span className="text-xs font-semibold text-white">Click Sound</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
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
                  className={`px-3 py-2 rounded-xl text-xs font-medium border text-center transition-colors pressable cursor-pointer truncate ${
                    isSelected
                      ? 'font-bold'
                      : 'text-zinc-400 hover:text-white border-white/8 hover:bg-white/[0.04]'
                  }`}
                  style={{
                    backgroundColor: isSelected
                      ? 'var(--accent-primary)'
                      : 'color-mix(in srgb, var(--bg-card) 60%, transparent)',
                    borderColor: isSelected ? 'var(--accent-primary)' : 'var(--border-card)',
                    color: isSelected ? 'var(--accent-foreground, #ffffff)' : undefined,
                  }}
                >
                  {sound.label}
                </button>
              );
            })}
          </div>

          {settings.hapticFeedback !== false && (
            <div className="pt-3 hairline-t flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Vibration Strength</span>
                <span className="font-mono text-xs font-bold tabular-nums text-white bg-white/8 px-2 py-0.5 rounded-md">
                  {localHapticIntensity === 0 ? 'Off' : `${localHapticIntensity}%`}
                </span>
              </div>

              <div className="flex items-center gap-3">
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

      {/* Notifications (Timezone-Aware Daily Briefings) */}
      <div
        className="solid-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl flex flex-col gap-4 border"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-card)' }}
      >
        <div className="flex items-center justify-between gap-4 pb-3 hairline-b">
          <div className="flex items-center gap-2.5">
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
            <div>
              <h2 className="font-display text-sm font-bold text-white tracking-tight">
                Notifications
              </h2>
              <p className="text-[11px] text-zinc-400">
                Calm morning and evening summaries in your timezone.
              </p>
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
            className={`w-11 h-6 rounded-full p-0.5 transition-colors duration-200 cursor-pointer shrink-0 flex items-center justify-start pressable ${
              settings.dailyBriefingEnabled !== false ? '' : 'bg-white/12'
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

        <div className="flex flex-col gap-3">
          <div>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
              Timezone
            </label>
            <CustomSelect
              value={settings.userTimeZone || 'auto'}
              onChange={async (val) => {
                feedback.playClick();
                await updateSettings({ userTimeZone: val });
              }}
              options={getCommonTimeZones()}
            />
          </div>

          {settings.dailyBriefingEnabled !== false && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
                  Morning Briefing
                </label>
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
                <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
                  Evening Summary
                </label>
                <CustomTimePicker
                  value={settings.eveningBriefingTime || DEFAULT_EVENING_BRIEFING_TIME}
                  onChange={async (timeStr) => {
                    feedback.playClick();
                    await updateSettings({ eveningBriefingTime: timeStr });
                  }}
                  placeholder="08:00 PM"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Focus Timer (minimal: edge glow + auto screen-off only; curvature & bezel inset auto-fit) */}
      <div
        className="solid-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl flex flex-col gap-3.5 border"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-card)' }}
      >
        <div className="flex items-center gap-2.5 pb-3 hairline-b">
          <div
            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
              borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
              color: 'var(--accent-primary)',
            }}
          >
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <h2 className="font-display text-sm font-bold text-white tracking-tight">
            Focus Timer
          </h2>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-xs font-semibold text-white">Edge Progress Glow</span>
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
            className={`w-11 h-6 rounded-full p-0.5 transition-colors duration-200 cursor-pointer shrink-0 flex items-center justify-start pressable ${
              settings.focusEdgeProgress !== false ? '' : 'bg-white/12'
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

        <div className="flex items-center justify-between gap-4 pt-3 hairline-t">
          <div className="flex items-center gap-2.5 min-w-0">
            <Moon className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white">5s Auto Screen-Off</div>
              <p className="text-[11px] text-zinc-400">Dim display while running; tap to wake.</p>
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
            className={`w-11 h-6 rounded-full p-0.5 transition-colors duration-200 cursor-pointer shrink-0 flex items-center justify-start pressable ${
              settings.focusAutoDim !== false ? '' : 'bg-white/12'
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

      {/* Data & Sync */}
      <div
        className="solid-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl flex flex-col gap-4 border"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-card)' }}
      >
        <div className="flex items-center gap-2.5 pb-3 hairline-b">
          <div
            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border"
            style={{
              backgroundColor: 'color-mix(in srgb, #10b981 14%, transparent)',
              borderColor: 'color-mix(in srgb, #10b981 26%, transparent)',
              color: '#34d399',
            }}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
          </div>
          <h2 className="font-display text-sm font-bold text-white tracking-tight">
            Data & Sync
          </h2>
        </div>

        <AnimatePresence>
          {importStatus && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={SIGNATURE_TRANSITIONS.micro}
              className="p-2.5 rounded-xl bg-white/[0.04] border border-white/8 text-xs text-zinc-200 font-medium"
            >
              {importStatus}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-zinc-200 shrink-0">
              <Wifi className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white">Connected Devices</p>
              <p className="text-[11px] text-zinc-400 truncate inline-flex items-center gap-1.5">
                {deviceSync.isPaired && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      deviceSync.state === 'syncing'
                        ? 'bg-sky-400'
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
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              feedback.playClick();
              setIsPairingSheetOpen(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] border border-white/12 text-xs font-semibold text-white pressable transition-colors cursor-pointer shrink-0"
          >
            {deviceSync.isPaired ? 'Manage' : 'Connect'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3 hairline-t">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/8 text-xs font-medium text-zinc-200 pressable transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-zinc-400" />
            <span>Export Backup</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/8 text-xs font-medium text-zinc-200 pressable transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-zinc-400" />
            <span>Restore Backup</span>
          </button>

          <div className="flex items-center gap-2 ml-auto flex-wrap">
            <button
              type="button"
              onClick={handleClearAll}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-semibold text-rose-300 pressable transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              <span>Clear All Data</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 text-xs font-medium text-zinc-300 pressable transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-zinc-400" />
              <span>Reset Data</span>
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {isPairingSheetOpen && (
          <PairingSheet onClose={() => setIsPairingSheetOpen(false)} />
        )}
      </AnimatePresence>

      {/* Software Updates */}
      <div
        className="solid-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl flex flex-col gap-3.5 border"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-card)' }}
      >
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
              <Download className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-white tracking-tight flex items-center gap-2">
                <span>Software Updates</span>
                <span
                  className="text-[10px] font-mono px-1.5 py-0.5 rounded-md font-semibold"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  v{APP_VERSION}
                </span>
              </h2>
              <p className="text-[11px] font-mono text-zinc-400 truncate mt-0.5">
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
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleManualCheckUpdates}
            disabled={isCheckingUpdates}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/6 hover:bg-white/10 border border-white/8 text-xs font-semibold text-zinc-200 pressable transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isCheckingUpdates ? 'animate-spin' : ''}`} />
            <span>{isCheckingUpdates ? 'Checking' : 'Check for Updates'}</span>
          </button>
        </div>

        {(updaterStatus === 'downloading' || updaterStatus === 'verifying' || updaterStatus === 'restarting') && (
          <div className="flex flex-col gap-2 p-3 rounded-xl bg-black/25 border border-white/6">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white">
                {updaterStatus === 'verifying'
                  ? 'Verifying...'
                  : updaterStatus === 'restarting'
                  ? 'Restarting...'
                  : 'Downloading...'}
              </span>
              <span className="font-mono text-xs font-bold tabular-nums text-[var(--accent-primary)]">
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
            <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 tabular-nums">
              <span>
                {updateBytesDownloaded > 0 ? formatDownloadSize(updateBytesDownloaded) : '0 MB'} /{' '}
                {updateTotalBytes > 0 ? formatDownloadSize(updateTotalBytes) : '—'}
              </span>
            </div>
          </div>
        )}

        {(updaterStatus === 'installing' || updaterStatus === 'completed') && (
          <button
            type="button"
            onClick={relaunchInstaller}
            className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl font-semibold text-xs pressable cursor-pointer w-full sm:w-auto sm:self-start"
            style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Install Update</span>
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
              className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl font-semibold text-xs pressable cursor-pointer w-full sm:w-auto sm:self-start"
              style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Update (v{updateResult.latestVersion})</span>
            </button>
          )}
      </div>

      {/* Keyboard Shortcuts (desktop only) */}
      <KeyboardShortcutsSection />

      {/* Quiet Version Footer */}
      <div className="flex items-center justify-center gap-2 text-[11px] text-zinc-400 font-mono py-2">
        <AppLogoMark size={14} />
        <span>Taskify v{APP_VERSION}</span>
      </div>
    </div>
  );
};
