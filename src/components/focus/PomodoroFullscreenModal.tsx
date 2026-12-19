import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  X,
  Bell,
  RotateCcw,
  Sparkles,
  SlidersHorizontal,
  Sliders,
  Check,
  Timer,
  Settings,
  Volume2,
  VolumeX,
  Moon,
  Shield,
  PanelTop,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { StatusBar } from '@capacitor/status-bar';
import { useFocusTimer } from '../../hooks/useFocusTimer';
import { focusTimerStore } from '../../utils/focusTimer';
import { sanitizeBlockedApps } from '../../utils/focusShield';
import { buildCircularWavyProgressPath, shouldStartAutoDimTimer } from '../../utils/wavyRing';
import { useApp } from '../../context/AppContext';
import { feedback } from '../../utils/feedback';
import { APPLE_SPRINGS, SIGNATURE_TRANSITIONS } from '../../utils/motion';
import {
  TaskifyNativeWidget,
  requestAddQuickSettingsTileSafe,
  syncNativeTimer,
} from '../../utils/widgetSync';
import { GlassButton } from '../glassyui/GlassButton';

interface PomodoroPresetOption {
  id: string;
  label: string;
  seconds: number;
  desc: string;
}

const POMODORO_PRESETS: PomodoroPresetOption[] = [
  { id: '10s', label: '10s', seconds: 10, desc: 'Sprint' },
  { id: '5m', label: '5m', seconds: 5 * 60, desc: 'Micro' },
  { id: '15m', label: '15m', seconds: 15 * 60, desc: 'Quick' },
  { id: '25m', label: '25m', seconds: 25 * 60, desc: 'Classic' },
  { id: '45m', label: '45m', seconds: 45 * 60, desc: 'Deep' },
  { id: '60m', label: '60m', seconds: 60 * 60, desc: '1 Hour' },
  { id: '90m', label: '90m', seconds: 90 * 60, desc: 'Cycle' },
];

function formatDurationShort(totalSecs: number): string {
  if (totalSecs < 60) return `${totalSecs}s`;
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  if (secs === 0) return `${mins}m`;
  return `${mins}m ${secs}s`;
}

interface PomodoroFullscreenModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PomodoroFullscreenModal: React.FC<PomodoroFullscreenModalProps> = ({ isOpen, onClose }) => {
    const {
      status,
      mode,
      durationSeconds,
      formattedTime,
      progress,
      remainingSeconds,
      activeTaskId,
      isMuted,
      start,
      pause,
      resume,
      reset,
      setCustomDuration,
      toggleMute,
    } = useFocusTimer();

  const { settings, updateSettings, tasks, openFocusShield } = useApp();
  const shieldAppsCount = useMemo(
    () => sanitizeBlockedApps(settings.focusBlockedApps).length,
    [settings.focusBlockedApps]
  );
  const isShieldArmed = Boolean(settings.focusLockEnabled) && shieldAppsCount > 0;
  const boundTask = useMemo(
    () => (activeTaskId ? tasks.find((t) => t.id === activeTaskId) ?? null : null),
    [activeTaskId, tasks]
  );
  const [localEdgeProgress, setLocalEdgeProgress] = useState<boolean | null>(null);
  const isEdgeProgressOn = localEdgeProgress !== null ? localEdgeProgress : (settings.focusEdgeProgress !== false);
  const [localAutoDim, setLocalAutoDim] = useState<boolean | null>(null);
  const isAutoDimOn = localAutoDim !== null ? localAutoDim : (settings.focusAutoDim !== false);

  useEffect(() => {
    setLocalEdgeProgress(null);
  }, [settings.focusEdgeProgress]);

  useEffect(() => {
    setLocalAutoDim(null);
  }, [settings.focusAutoDim]);

  const [isDimmed, setIsDimmed] = useState(false);
  const [selectedPresetSeconds, setSelectedPresetSeconds] = useState<number>(
    () => durationSeconds || 25 * 60
  );
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [customMinutes, setCustomMinutes] = useState(() => Math.floor((durationSeconds || 25 * 60) / 60));
  const [customSecondsInput, setCustomSecondsInput] = useState(() => (durationSeconds || 25 * 60) % 60);
  const [quickTileNotice, setQuickTileNotice] = useState<string | null>(null);

  useEffect(() => {
    if (durationSeconds > 0) {
      setSelectedPresetSeconds(durationSeconds);
    }
  }, [durationSeconds]);

  const isCustomSelected = !POMODORO_PRESETS.some((p) => p.seconds === selectedPresetSeconds);
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === 'undefined') return false;
    return !Capacitor.isNativePlatform() && window.innerWidth >= 768;
  });
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 360,
    height: typeof window !== 'undefined' ? window.innerHeight : 780,
  }));

  const inactivityTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isImmersiveActiveRef = useRef(false);

  // Measure window size & platform mode (Desktop vs Mobile)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updateSize = () => {
      setViewportSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
      setIsDesktop(!Capacitor.isNativePlatform() && window.innerWidth >= 768);
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Reset inactivity timer (Auto-dims into pitch-black OLED mode after 5s when running and enabled)
  const resetInactivityTimer = useCallback(() => {
    setIsDimmed(false);
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }
    if (shouldStartAutoDimTimer(status, isAutoDimOn)) {
      inactivityTimerRef.current = setTimeout(() => {
        setIsDimmed(true);
      }, 5000);
    }
  }, [status, isAutoDimOn]);

  const handleSelectPresetSeconds = useCallback((secs: number) => {
    feedback.playClick();
    setSelectedPresetSeconds(secs);
    setCustomDuration(secs);
    resetInactivityTimer();
  }, [setCustomDuration, resetInactivityTimer]);

  useEffect(() => {
    if (!isOpen) {
      setIsDimmed(false);
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
      }
      return;
    }

    resetInactivityTimer();

    const handleInteraction = () => {
      resetInactivityTimer();
    };

    window.addEventListener('pointerdown', handleInteraction, { passive: true });
    window.addEventListener('pointermove', handleInteraction, { passive: true });
    window.addEventListener('touchstart', handleInteraction, { passive: true });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        feedback.playClick();
        if (isCustomModalOpen) {
          setIsCustomModalOpen(false);
        } else if (isSettingsOpen) {
          setIsSettingsOpen(false);
        } else {
          onClose();
        }
      } else if (e.code === 'Space') {
        if (isCustomModalOpen || isSettingsOpen) return;
        e.preventDefault();
        feedback.playClick();
        if (status === 'running') {
          pause();
        } else if (status === 'paused') {
          resume();
        } else {
          start();
        }
        resetInactivityTimer();
      } else if (e.key === 'r' || e.key === 'R') {
        if (isCustomModalOpen || isSettingsOpen) return;
        e.preventDefault();
        feedback.playClick();
        reset();
        resetInactivityTimer();
      } else if (e.key === '1') {
        e.preventDefault();
        handleSelectPresetSeconds(10);
      } else if (e.key === '2') {
        e.preventDefault();
        handleSelectPresetSeconds(300);
      } else if (e.key === '3') {
        e.preventDefault();
        handleSelectPresetSeconds(900);
      } else if (e.key === '4') {
        e.preventDefault();
        handleSelectPresetSeconds(1500);
      } else if (e.key === '5') {
        e.preventDefault();
        handleSelectPresetSeconds(2700);
      } else if (e.key === '6') {
        e.preventDefault();
        handleSelectPresetSeconds(3600);
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
      }
      window.removeEventListener('pointerdown', handleInteraction);
      window.removeEventListener('pointermove', handleInteraction);
      window.removeEventListener('touchstart', handleInteraction);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, resetInactivityTimer, status, pause, resume, start, reset, onClose, isCustomModalOpen, isSettingsOpen, handleSelectPresetSeconds]);

  // Mobile Native Immersive Mode: stay steadily immersive while modal is open
  // so pressing Start / Pause / Reset / Auto-Dim never shifts safe-area heights or realigns UI.
  useEffect(() => {
    if (!isOpen || isDesktop) return;

    const setImmersive = async (active: boolean) => {
      if (isImmersiveActiveRef.current === active) return;
      isImmersiveActiveRef.current = active;

      if (Capacitor.isNativePlatform()) {
        try {
          if (active) {
            await StatusBar.hide();
          } else {
            await StatusBar.show();
          }
        } catch {}

        try {
          if (typeof TaskifyNativeWidget.setImmersiveMode === 'function') {
            await TaskifyNativeWidget.setImmersiveMode({ enabled: active });
          }
        } catch {}
      }
    };

    void setImmersive(true);
  }, [isOpen, isDesktop]);

  // Restore system bars cleanly whenever modal closes or unmounts
  useEffect(() => {
    if (isOpen) return;
    if (isImmersiveActiveRef.current && Capacitor.isNativePlatform()) {
      isImmersiveActiveRef.current = false;
      StatusBar.show().catch(() => {});
      if (typeof TaskifyNativeWidget.setImmersiveMode === 'function') {
        TaskifyNativeWidget.setImmersiveMode({ enabled: false }).catch(() => {});
      }
    }
  }, [isOpen]);

  // Restore system bars on unmount / modal close
  useEffect(() => {
    return () => {
      if (isImmersiveActiveRef.current && Capacitor.isNativePlatform()) {
        StatusBar.show().catch(() => {});
        if (typeof TaskifyNativeWidget.setImmersiveMode === 'function') {
          TaskifyNativeWidget.setImmersiveMode({ enabled: false }).catch(() => {});
        }
      }
    };
  }, []);

  // Screen Wake Lock while timer is actively running
  useEffect(() => {
    if (!isOpen || status !== 'running') return;
    let wakeLock: any = null;

    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      (navigator as any).wakeLock
        .request('screen')
        .then((lock: any) => {
          wakeLock = lock;
        })
        .catch(() => {});
    }

    return () => {
      if (wakeLock) {
        wakeLock.release().catch(() => {});
      }
    };
  }, [isOpen, status]);

  // Target finish timestamp (e.g. 14:44)
  const finishTimeStr = useMemo(() => {
    const finishDate = new Date(Date.now() + remainingSeconds * 1000);
    const hours = String(finishDate.getHours()).padStart(2, '0');
    const mins = String(finishDate.getMinutes()).padStart(2, '0');
    return `${hours}:${mins}`;
  }, [remainingSeconds]);

  const [safeArea, setSafeArea] = useState({ top: 0, bottom: 0, left: 0, right: 0 });

  // Measure hardware safe area insets dynamically to detect display notch, dynamic island, or curved bezel
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const testEl = document.createElement('div');
    testEl.style.position = 'fixed';
    testEl.style.left = '0';
    testEl.style.top = '0';
    testEl.style.width = '0';
    testEl.style.height = '0';
    testEl.style.visibility = 'hidden';
    testEl.style.paddingTop = 'env(safe-area-inset-top, 0px)';
    testEl.style.paddingBottom = 'env(safe-area-inset-bottom, 0px)';
    testEl.style.paddingLeft = 'env(safe-area-inset-left, 0px)';
    testEl.style.paddingRight = 'env(safe-area-inset-right, 0px)';
    document.body.appendChild(testEl);
    const computed = window.getComputedStyle(testEl);
    const top = parseFloat(computed.paddingTop) || 0;
    const bottom = parseFloat(computed.paddingBottom) || 0;
    const left = parseFloat(computed.paddingLeft) || 0;
    const right = parseFloat(computed.paddingRight) || 0;
    document.body.removeChild(testEl);
    setSafeArea({ top, bottom, left, right });
  }, []);

  // Intelligent Corner Radius & Inset Auto-Adaptation based on hardware screen metrics
  const autoCalculatedRadius = useMemo(() => {
    if (isDesktop) return 24;
    const maxSafe = Math.max(safeArea.top, safeArea.bottom);
    if (maxSafe >= 44) return 50;
    if (maxSafe >= 28) return 42;
    return Capacitor.isNativePlatform() ? 40 : 32;
  }, [isDesktop, safeArea.top, safeArea.bottom]);

  const autoCalculatedInset = useMemo(() => {
    if (isDesktop) return 2;
    const maxSafe = Math.max(safeArea.top, safeArea.bottom);
    if (maxSafe >= 44) return 5;
    if (maxSafe >= 28) return 4;
    return 3;
  }, [isDesktop, safeArea.top, safeArea.bottom]);

  const isAutoRadius = settings.focusEdgeRadius === 'auto' || !settings.focusEdgeRadius;
  const effectiveRadius = isAutoRadius ? autoCalculatedRadius : Number(settings.focusEdgeRadius);
  const effectiveInset = settings.focusEdgeInset !== undefined ? Number(settings.focusEdgeInset) : autoCalculatedInset;

  // Screen perimeter math for the edge progress contour with adaptive device curvature
  const strokeWidth = 4;
  const cornerRadius = effectiveRadius;
  const padding = effectiveInset;
  const rectW = Math.max(10, viewportSize.width - padding * 2);
  const rectH = Math.max(10, viewportSize.height - padding * 2);
  const perimeter = 2 * (rectW + rectH) - 8 * cornerRadius + 2 * Math.PI * cornerRadius;
  const progressRatio = Math.max(0, Math.min(1, progress));
  const strokeDashoffset = perimeter * (1 - progressRatio);

  // Minimal Circular Wavy Timer geometry (computed strictly when progress changes)
  const desktopDialSize = 248;
  const desktopDialRadius = 104;
  const mobileDialSize = 276;
  const mobileDialRadius = 116;

  const desktopWavyPath = useMemo(
    () =>
      buildCircularWavyProgressPath({
        cx: desktopDialSize / 2,
        cy: desktopDialSize / 2,
        radius: desktopDialRadius,
        progress: progressRatio,
        amplitude: 3.4,
        waveCount: 16,
        samples: 160,
      }),
    [progressRatio]
  );

  const mobileWavyPath = useMemo(
    () =>
      buildCircularWavyProgressPath({
        cx: mobileDialSize / 2,
        cy: mobileDialSize / 2,
        radius: mobileDialRadius,
        progress: progressRatio,
        amplitude: 3.8,
        waveCount: 16,
        samples: 160,
      }),
    [progressRatio]
  );

  const handleToggleTimer = (e: React.MouseEvent) => {
    e.stopPropagation();
    feedback.playClick();
    if (status === 'running') {
      pause();
    } else if (status === 'paused') {
      resume();
    } else {
      start();
    }
    const afterSnap = focusTimerStore.getSnapshot();
    void syncNativeTimer(
      afterSnap.status === 'running',
      afterSnap.remainingSeconds,
      afterSnap.durationSeconds,
      Math.round(afterSnap.durationSeconds / 60),
      afterSnap.mode,
      boundTask?.title ?? null
    );
    resetInactivityTimer();
  };

  const handleReset = (e: React.MouseEvent) => {
    e.stopPropagation();
    feedback.playClick();
    reset();
    resetInactivityTimer();
  };

  const handleToggleEdgeProgress = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const nextVal = !isEdgeProgressOn;
    setLocalEdgeProgress(nextVal);
    feedback.playClick();
    await updateSettings({ focusEdgeProgress: nextVal });
  };

  if (!isOpen || typeof document === 'undefined') return null;

  // =========================================================================
  // DEDICATED APPLE FROSTED GLASS POMODORO SETTINGS SHEET
  // =========================================================================
  const renderSettingsModal = () => (
    <AnimatePresence>
      {isSettingsOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/85 select-none touch-manipulation"
          onClick={(e) => {
            e.stopPropagation();
            feedback.playClick();
            setIsSettingsOpen(false);
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 14 }}
            transition={APPLE_SPRINGS.modal}
            className="w-full max-w-md rounded-3xl bg-zinc-900/95 border border-white/15 p-5 sm:p-6 shadow-2xl flex flex-col gap-4 text-left relative z-10 max-h-[88vh] overflow-y-auto no-scrollbar"
            onClick={(e) => e.stopPropagation()}
            style={{ willChange: 'transform, opacity', transform: 'translateZ(0)' }}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-display text-sm font-bold text-white">Timer & Display Settings</h4>
                  <p className="text-[10px] text-zinc-400 font-mono">Edge glow, sound chimes & curvature</p>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  feedback.playClick();
                  setIsSettingsOpen(false);
                }}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white pressable cursor-pointer"
                title="Close Settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Section 1: Screen Edge Progress Bar Toggle */}
            <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/8 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 text-orange-400" />
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-white">Screen Edge Progress Glow</span>
                  <span className="text-[10px] text-zinc-400 leading-tight">
                    Glowing perimeter contour along display edges
                  </span>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={isEdgeProgressOn}
                onClick={(e) => handleToggleEdgeProgress(e)}
                className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
                  isEdgeProgressOn ? 'bg-[#F26A36]' : 'bg-zinc-700'
                }`}
              >
                <motion.div
                  initial={false}
                  animate={{ x: isEdgeProgressOn ? 20 : 0 }}
                  transition={SIGNATURE_TRANSITIONS.micro}
                  className="w-5 h-5 rounded-full bg-white shadow-md"
                />
              </button>
            </div>

            {/* Section 2: Corner Curvature Calibration */}
            <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/8 flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sliders className="w-3.5 h-3.5 text-orange-400" />
                  <span className="text-xs font-semibold text-white">Corner Curvature (Radius)</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    feedback.playClick();
                    await updateSettings({
                      focusEdgeRadius: isAutoRadius ? 38 : 'auto',
                    });
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                    isAutoRadius
                      ? 'bg-orange-500 text-white border-orange-400'
                      : 'bg-zinc-800 text-zinc-400 border-white/10'
                  }`}
                >
                  {isAutoRadius ? 'Auto Fit Active' : 'Manual'}
                </button>
              </div>

              <div className="grid grid-cols-6 gap-1.5 pt-1">
                {[
                  { label: 'Auto', val: 'auto', desc: 'Auto' },
                  { label: '0px', val: 0, desc: 'Square' },
                  { label: '24px', val: 24, desc: 'Subtle' },
                  { label: '38px', val: 38, desc: 'Normal' },
                  { label: '48px', val: 48, desc: 'Curved' },
                  { label: '56px', val: 56, desc: 'Extreme' },
                ].map((item) => {
                  const isSelected =
                    item.val === 'auto'
                      ? isAutoRadius
                      : !isAutoRadius && effectiveRadius === item.val;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={async () => {
                        feedback.playClick();
                        await updateSettings({ focusEdgeRadius: item.val as any });
                      }}
                      className={`py-1 px-1 rounded-xl text-center flex flex-col items-center justify-center border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-orange-500 text-white border-orange-400 shadow-sm font-bold'
                          : 'bg-zinc-800/80 text-zinc-400 border-white/8 hover:text-white hover:bg-zinc-800'
                      }`}
                    >
                      <span className="text-xs font-bold leading-tight">{item.label}</span>
                      <span className="text-[8px] opacity-75">{item.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Section 3: Bezel Inset (Padding) */}
            <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/8 flex flex-col gap-2">
              <span className="text-xs font-semibold text-white">Bezel Inset (Glass Padding)</span>
              <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                {[
                  { label: '2px', val: 2, desc: 'Edge' },
                  { label: '4px', val: 4, desc: 'Standard' },
                  { label: '6px', val: 6, desc: 'Deep' },
                  { label: '8px', val: 8, desc: 'Safe' },
                ].map((item) => {
                  const isSelected = effectiveInset === item.val;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={async () => {
                        feedback.playClick();
                        await updateSettings({ focusEdgeInset: item.val });
                      }}
                      className={`py-1 px-1 rounded-xl text-center flex flex-col items-center justify-center border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-orange-500 text-white border-orange-400 shadow-sm font-bold'
                          : 'bg-zinc-800/80 text-zinc-400 border-white/8 hover:text-white hover:bg-zinc-800'
                      }`}
                    >
                      <span className="text-xs font-bold leading-tight">{item.label}</span>
                      <span className="text-[8px] opacity-75">{item.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Section 4: Audio Chimes */}
            <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/8 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center shrink-0">
                  {isMuted ? (
                    <VolumeX className="w-4 h-4 text-zinc-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-orange-400" />
                  )}
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-white">Solfeggio Milestone Chimes</span>
                  <span className="text-[10px] text-zinc-400 leading-tight">
                    Harmonic bell chime plays when focus cycle completes
                  </span>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={!isMuted}
                onClick={() => {
                  feedback.playClick();
                  toggleMute();
                }}
                className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
                  !isMuted ? 'bg-[#F26A36]' : 'bg-zinc-700'
                }`}
              >
                <motion.div
                  initial={false}
                  animate={{ x: !isMuted ? 20 : 0 }}
                  transition={SIGNATURE_TRANSITIONS.micro}
                  className="w-5 h-5 rounded-full bg-white shadow-md"
                />
              </button>
            </div>

            {/* Section 5: 5-Second OLED Auto Screen-Off Toggle */}
            <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/8 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-zinc-800 border border-white/10 flex items-center justify-center shrink-0 text-zinc-300">
                  <Moon className="w-4 h-4" />
                </div>
                <div className="flex flex-col text-left min-w-0">
                  <span className="text-xs font-semibold text-zinc-200">5s Auto Screen-Off</span>
                  <span className="text-[10px] text-zinc-500 leading-tight">
                    Turn screen pitch-black after 5s while timer runs. Tap to wake.
                  </span>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={isAutoDimOn}
                onClick={async (e) => {
                  e.stopPropagation();
                  const nextVal = !isAutoDimOn;
                  setLocalAutoDim(nextVal);
                  feedback.playClick();
                  await updateSettings({ focusAutoDim: nextVal });
                }}
                className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
                  isAutoDimOn ? 'bg-[#F26A36]' : 'bg-zinc-700'
                }`}
              >
                <motion.div
                  initial={false}
                  animate={{ x: isAutoDimOn ? 20 : 0 }}
                  transition={SIGNATURE_TRANSITIONS.micro}
                  className="w-5 h-5 rounded-full bg-white shadow-md"
                />
              </button>
            </div>

            {/* Section 6: Android Control Center Focus Tile Pin */}
            {Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android' && (
              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/8 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center shrink-0 text-orange-400">
                      <PanelTop className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-white block">Control Center Quick Tile</span>
                      <span className="text-[10px] text-zinc-400 block truncate">
                        Start Focus Time from Android Quick Settings
                      </span>
                    </div>
                  </div>
                  <GlassButton
                    size="sm"
                    variant="prominent"
                    onClick={async (e) => {
                      e.stopPropagation();
                      feedback.playClick();
                      const res = await requestAddQuickSettingsTileSafe();
                      if (res.status === 'added') {
                        setQuickTileNotice('Focus Time tile added to Quick Settings.');
                      } else if (res.status === 'already_added') {
                        setQuickTileNotice('Focus Time tile is already pinned.');
                      } else if (!res.supported) {
                        setQuickTileNotice('Swipe down Quick Settings twice -> Edit -> drag "Focus Time".');
                      } else {
                        setQuickTileNotice('Pin cancelled — you can add "Focus Time" in Quick Settings edit mode.');
                      }
                    }}
                    className="h-8 px-3 rounded-full text-[11px] shrink-0"
                  >
                    Pin Tile
                  </GlassButton>
                </div>
                {quickTileNotice && (
                  <p className="text-[10px] font-mono text-zinc-300 leading-relaxed">{quickTileNotice}</p>
                )}
              </div>
            )}

            {/* Done Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                feedback.playClick();
                setIsSettingsOpen(false);
              }}
              className="w-full h-11 rounded-xl font-bold text-xs text-white bg-orange-500 hover:bg-orange-600 transition-colors pressable shadow-lg shadow-orange-500/20 cursor-pointer flex items-center justify-center gap-1.5 mt-1"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>Done</span>
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  // =========================================================================
  // CUSTOM TIMER DURATION MODAL
  // =========================================================================
  const renderCustomModal = () => (
    <AnimatePresence>
      {isCustomModalOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/85 select-none touch-manipulation"
          onClick={(e) => {
            e.stopPropagation();
            setIsCustomModalOpen(false);
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SIGNATURE_TRANSITIONS.sheet}
            className="w-full max-w-sm rounded-3xl bg-zinc-900 border border-white/15 p-5 shadow-2xl flex flex-col gap-4 text-left relative z-10"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400">
                  <Timer className="w-4 h-4" />
                </div>
                <h4 className="font-display text-sm font-bold text-white">Custom Focus Timer</h4>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsCustomModalOpen(false);
                }}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white pressable cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider">Quick Presets</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { label: '10s', sec: 10 },
                  { label: '30s', sec: 30 },
                  { label: '1m', sec: 60 },
                  { label: '2m', sec: 120 },
                  { label: '10m', sec: 600 },
                  { label: '30m', sec: 1800 },
                  { label: '90m', sec: 5400 },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      feedback.playClick();
                      setCustomMinutes(Math.floor(item.sec / 60));
                      setCustomSecondsInput(item.sec % 60);
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-mono font-medium bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white border border-white/8 pressable cursor-pointer"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Minutes & Seconds Inputs */}
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-mono text-zinc-400 uppercase">Minutes</label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(Math.max(0, Math.min(180, parseInt(e.target.value) || 0)))}
                  className="w-full h-11 px-3 rounded-xl bg-black/60 border border-white/10 text-white font-mono text-base focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-mono text-zinc-400 uppercase">Seconds</label>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={customSecondsInput}
                  onChange={(e) => setCustomSecondsInput(Math.max(0, Math.min(59, parseInt(e.target.value) || 0)))}
                  className="w-full h-11 px-3 rounded-xl bg-black/60 border border-white/10 text-white font-mono text-base focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <p className="text-[11px] text-zinc-500 leading-tight">
              Minimum duration is 10 seconds. Focus timer will reset to this duration immediately.
            </p>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                feedback.playClick();
                const totalSecs = Math.max(10, customMinutes * 60 + customSecondsInput);
                handleSelectPresetSeconds(totalSecs);
                setIsCustomModalOpen(false);
              }}
              className="w-full h-10 rounded-xl font-bold text-xs text-white bg-orange-500 hover:bg-orange-600 transition-colors pressable shadow-lg shadow-orange-500/20 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Set Focus Timer ({formatDurationShort(Math.max(10, customMinutes * 60 + customSecondsInput))})</span>
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  // =========================================================================
  // 1. DESKTOP / PC VIEW: Clean Minimalist Apple Centered Glass Dialog
  // =========================================================================
  if (isDesktop) {
    return createPortal(
      <AnimatePresence>
        <div
          className="fixed inset-0 z-[90] flex flex-col items-center justify-center p-4 select-none touch-manipulation"
          style={{
            backgroundColor: isDimmed ? '#000000' : 'rgba(0, 0, 0, 0.86)',
            backdropFilter: isDimmed ? 'none' : 'blur(var(--lg-blur, 18px)) saturate(180%)',
            WebkitBackdropFilter: isDimmed ? 'none' : 'blur(var(--lg-blur, 18px)) saturate(180%)',
            transition: 'background-color 0.45s ease',
            cursor: isDimmed ? 'pointer' : 'default',
          }}
          onClick={(e) => {
            if (isDimmed) {
              resetInactivityTimer();
            } else if (e.target === e.currentTarget) {
              feedback.playClick();
              onClose();
            }
          }}
        >
          {/* Fullscreen Edge Perimeter Glowing Progress Bar */}
          {isEdgeProgressOn && (
            <svg
              className="fixed inset-0 w-full h-full pointer-events-none z-30"
              style={{
                filter: 'drop-shadow(0 0 8px rgba(242, 106, 54, 0.75))',
              }}
            >
              {/* Subtle dim track */}
              <rect
                x={padding}
                y={padding}
                width={rectW}
                height={rectH}
                rx={cornerRadius}
                ry={cornerRadius}
                fill="none"
                stroke={isDimmed ? 'none' : 'rgba(242, 106, 54, 0.12)'}
                strokeWidth={strokeWidth}
              />
              {/* Active glowing orange contour */}
              <rect
                x={padding}
                y={padding}
                width={rectW}
                height={rectH}
                rx={cornerRadius}
                ry={cornerRadius}
                fill="none"
                stroke="#F26A36"
                strokeWidth={strokeWidth}
                strokeDasharray={perimeter}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                style={{
                  transition: 'stroke-dashoffset 0.8s cubic-bezier(0.2, 0.8, 0.2, 1)',
                }}
              />
            </svg>
          )}

          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{
              opacity: isDimmed ? 0 : 1,
              scale: isDimmed ? 0.95 : 1,
              y: 0,
            }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-md rounded-3xl glass-expo shadow-[0_32px_80px_rgba(0,0,0,0.85)] border border-white/15 p-7 flex flex-col items-center relative overflow-hidden z-40 cursor-default"
            style={{ pointerEvents: isDimmed ? 'none' : 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Clean Header: Session Status Pill, Settings Button, Close Button */}
            <div className="w-full flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 px-3 py-1 rounded-full glass-expo-pill text-xs font-semibold text-zinc-300">
                <span
                  className={`w-2 h-2 rounded-full bg-[#F26A36] ${
                    status === 'running' ? 'animate-pulse' : ''
                  }`}
                />
                <span>
                  {status === 'running'
                    ? 'Focus Session Active'
                    : status === 'paused'
                    ? 'Session Paused'
                    : 'Ready'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <GlassButton
                  size="sm"
                  variant={isShieldArmed ? 'prominent' : 'subtle'}
                  onClick={() => {
                    feedback.playClick();
                    openFocusShield();
                  }}
                  className="h-8 px-2.5 rounded-full text-[11px]"
                  title="Configure App Shield"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>{shieldAppsCount > 0 ? `Shield (${shieldAppsCount})` : 'Shield'}</span>
                </GlassButton>

                <GlassButton
                  size="icon"
                  variant="subtle"
                  onClick={() => {
                    feedback.playClick();
                    setIsSettingsOpen(true);
                  }}
                  className={`w-8 h-8 ${
                    isSettingsOpen ? 'text-orange-400 border-orange-500/40 bg-orange-500/20' : ''
                  }`}
                  title="Timer & Display Settings"
                >
                  <Settings className="w-3.5 h-3.5" />
                </GlassButton>

                <GlassButton
                  size="icon"
                  variant="subtle"
                  onClick={() => {
                    feedback.playClick();
                    onClose();
                  }}
                  className="w-8 h-8"
                  aria-label="Close Focus Dialog"
                  title="Close to Background (Esc)"
                >
                  <X className="w-4 h-4" />
                </GlassButton>
              </div>
            </div>

            {boundTask && (
              <div className="mb-3 px-3 py-1 rounded-full bg-orange-500/12 border border-orange-500/25 flex items-center gap-2 max-w-full">
                <span className="text-[11px] font-semibold text-orange-200 truncate max-w-[240px]">
                  {boundTask.title}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    feedback.playClick();
                    focusTimerStore.unbindTask();
                  }}
                  className="text-orange-300/70 hover:text-white cursor-pointer"
                  title="Clear linked task"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* Minimal Circular Wavy Timer Dial */}
            <div className="relative w-[248px] h-[248px] flex items-center justify-center my-3">
              <svg
                width={desktopDialSize}
                height={desktopDialSize}
                viewBox={`0 0 ${desktopDialSize} ${desktopDialSize}`}
                className="w-[248px] h-[248px]"
                aria-hidden="true"
              >
                <circle
                  cx={desktopDialSize / 2}
                  cy={desktopDialSize / 2}
                  r={desktopDialRadius}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.09)"
                  strokeWidth="4"
                />
                {desktopWavyPath && (
                  <path
                    d={desktopWavyPath}
                    fill="none"
                    stroke="#F26A36"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </svg>

              {/* Dial Interior Content: Finish Time, iOS Numerals & Mode */}
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <div className="flex items-center gap-1.5 text-zinc-400 text-xs font-medium mb-1.5">
                  <Bell className="w-3 h-3 fill-current text-zinc-500" />
                  <span className="tabular-nums font-sans">{finishTimeStr}</span>
                </div>

                <span
                  className="font-sans text-5xl font-light text-white tabular-nums tracking-[-0.045em] leading-none"
                  style={{
                    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui, sans-serif',
                    fontFeatureSettings: '"tnum"',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {formattedTime}
                </span>

                <span className="text-[11px] font-medium tracking-[0.16em] text-zinc-500 uppercase mt-2.5">
                  {mode === 'focus' ? 'Focus' : mode === 'shortBreak' ? 'Short Break' : 'Long Break'}
                </span>
              </div>
            </div>

            {/* Tactile Control Buttons: Play/Pause & Reset */}
            <div className="flex items-center justify-center gap-4 mt-5">
              <button
                type="button"
                onClick={handleReset}
                className="w-12 h-12 rounded-full glass-expo-interactive flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer shadow-md"
                title="Reset Timer (R)"
                aria-label="Reset Timer"
              >
                <RotateCcw className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={handleToggleTimer}
                className="w-16 h-16 rounded-full bg-[#F26A36] hover:bg-[#ff7944] text-white flex items-center justify-center pressable shadow-[0_4px_20px_rgba(242,106,54,0.45)] hover:shadow-[0_6px_24px_rgba(242,106,54,0.55)] active:scale-95 transition-all cursor-pointer border border-white/20"
                title={status === 'running' ? 'Pause (Space)' : 'Start (Space)'}
                aria-label={status === 'running' ? 'Pause Timer' : 'Start Timer'}
              >
                {status === 'running' ? (
                  <Pause className="w-7 h-7 fill-white stroke-none" />
                ) : (
                  <Play className="w-7 h-7 fill-white stroke-none ml-0.5" />
                )}
              </button>
            </div>

            {/* Duration Preset Chips & Custom Time Trigger */}
            <div className="flex items-center justify-center gap-2 mt-6 flex-wrap">
              {POMODORO_PRESETS.map((p, idx) => {
                const isSelected = selectedPresetSeconds === p.seconds;
                return (
                  <button
                    key={`desktop-preset-${p.id}`}
                    type="button"
                    onClick={() => handleSelectPresetSeconds(p.seconds)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all pressable cursor-pointer active:scale-95 ${
                      isSelected
                        ? 'bg-[#F26A36] text-white shadow-md shadow-orange-500/25 border border-white/20'
                        : 'glass-expo-interactive text-zinc-400 hover:text-white'
                    }`}
                  >
                    {p.label}
                    {idx < 6 && (
                      <span className="ml-1 text-[9px] opacity-60 font-mono">[{idx + 1}]</span>
                    )}
                  </button>
                );
              })}

              {/* Custom Duration Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  feedback.playClick();
                  setCustomMinutes(Math.floor(selectedPresetSeconds / 60));
                  setCustomSecondsInput(selectedPresetSeconds % 60);
                  setIsCustomModalOpen(true);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all pressable cursor-pointer flex items-center gap-1.5 active:scale-95 ${
                  isCustomSelected
                    ? 'bg-[#F26A36] text-white shadow-md shadow-orange-500/25 border border-white/20'
                    : 'glass-expo-interactive text-zinc-400 hover:text-white'
                }`}
                title="Set exact custom timer (down to 10s)"
              >
                <Sliders className="w-3 h-3" />
                <span>{isCustomSelected ? formatDurationShort(selectedPresetSeconds) : '+ Custom'}</span>
              </button>
            </div>

            {/* Desktop Keyboard Shortcuts Reference */}
            <div className="w-full flex items-center justify-center gap-3 mt-6 pt-4 border-t border-white/[0.06] text-[11px] text-zinc-500 font-medium">
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-white/10 text-[10px] text-zinc-400 font-mono">
                  Space
                </kbd>{' '}
                {status === 'running' ? 'Pause' : 'Play'}
              </span>
              <span>•</span>
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-white/10 text-[10px] text-zinc-400 font-mono">
                  R
                </kbd>{' '}
                Reset
              </span>
              <span>•</span>
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-white/10 text-[10px] text-zinc-400 font-mono">
                  Esc
                </kbd>{' '}
                Minimize
              </span>
            </div>

            {/* Tactile Inactivity Hint */}
            <p className="text-[10px] text-zinc-600 font-medium tracking-wide mt-3 text-center">
              {isAutoDimOn
                ? 'Turns off screen in 5s • Move mouse or tap to wake'
                : 'Screen stays on while timer runs'}
            </p>
          </motion.div>
        </div>
        {renderCustomModal()}
        {renderSettingsModal()}
      </AnimatePresence>,
      document.body
    );
  }

  // =========================================================================
  // 2. MOBILE VIEW: Exact Approved Dynamic Island Replica + Edge Glowing OLED
  // =========================================================================
  return createPortal(
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[90] overflow-hidden flex flex-col items-center justify-between select-none touch-manipulation cursor-pointer"
        style={{
          backgroundColor: '#000000', // Pure OLED Pitch Black (pixels 100% off)
          paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)',
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 24px)',
        }}
        onClick={() => {
          // Single tap wakes up UI if dimmed, or resets inactivity timer
          resetInactivityTimer();
        }}
      >
        {/* Fullscreen Edge Perimeter Glowing Progress Bar */}
        {isEdgeProgressOn && (
          <svg
            className="fixed inset-0 w-full h-full pointer-events-none z-30"
            style={{
              filter: 'drop-shadow(0 0 6px rgba(242, 106, 54, 0.75))',
            }}
          >
            {/* Subtle dim track */}
            <rect
              x={padding}
              y={padding}
              width={rectW}
              height={rectH}
              rx={cornerRadius}
              ry={cornerRadius}
              fill="none"
              stroke={isDimmed ? 'none' : 'rgba(242, 106, 54, 0.12)'}
              strokeWidth={strokeWidth}
            />
            {/* Active glowing orange contour */}
            <rect
              x={padding}
              y={padding}
              width={rectW}
              height={rectH}
              rx={cornerRadius}
              ry={cornerRadius}
              fill="none"
              stroke="#F26A36"
              strokeWidth={strokeWidth}
              strokeDasharray={perimeter}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              style={{
                transition: 'stroke-dashoffset 0.8s cubic-bezier(0.2, 0.8, 0.2, 1)',
              }}
            />
          </svg>
        )}

        {/* Main Controls Overlay: Fades out in OLED Black Auto-Dim mode */}
        <motion.div
          animate={{
            opacity: isDimmed ? 0 : 1,
            scale: isDimmed ? 0.96 : 1,
          }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-sm flex flex-col items-center justify-between flex-1 px-4 z-40"
          style={{ pointerEvents: isDimmed ? 'none' : 'auto' }}
        >
          {/* Clean Mobile Header Row: Status Pill, Settings Button & Close Button */}
          <div className="w-full flex items-center justify-between pt-1 pb-3">
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-900/80 border border-white/8 text-[11px] font-semibold text-zinc-400">
              <span className="w-2 h-2 rounded-full bg-[#F26A36] animate-pulse" />
              <span>{status === 'running' ? 'Focus Session' : 'Ready'}</span>
            </div>

            <div className="flex items-center gap-2">
              <GlassButton
                size="sm"
                variant={isShieldArmed ? 'prominent' : 'subtle'}
                onClick={(e) => {
                  e.stopPropagation();
                  feedback.playClick();
                  openFocusShield();
                }}
                className="h-8 px-2.5 rounded-full text-[11px]"
                title="Configure App Shield"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>{shieldAppsCount > 0 ? `Shield (${shieldAppsCount})` : 'Shield'}</span>
              </GlassButton>

              <GlassButton
                size="icon"
                variant="subtle"
                onClick={(e) => {
                  e.stopPropagation();
                  feedback.playClick();
                  setIsSettingsOpen(true);
                }}
                className={`w-8 h-8 ${
                  isSettingsOpen ? 'text-orange-400 border-orange-500/40 bg-orange-500/20' : ''
                }`}
                title="Timer & Display Settings"
              >
                <Settings className="w-3.5 h-3.5" />
              </GlassButton>

              <GlassButton
                size="icon"
                variant="subtle"
                onClick={(e) => {
                  e.stopPropagation();
                  feedback.playClick();
                  onClose();
                }}
                className="w-8 h-8"
                aria-label="Close Fullscreen Timer"
              >
                <X className="w-4 h-4" />
              </GlassButton>
            </div>
          </div>

          {/* Top Pill Capsule: Compact Pill */}
          {boundTask && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="mb-2 px-3 py-1 rounded-full bg-orange-500/15 border border-orange-500/25 flex items-center gap-1.5 max-w-full"
            >
              <span className="text-[11px] font-semibold text-orange-200 truncate max-w-[220px]">
                {boundTask.title}
              </span>
              <button
                type="button"
                onClick={() => {
                  feedback.playClick();
                  focusTimerStore.unbindTask();
                }}
                className="text-orange-300/75 hover:text-white cursor-pointer"
                aria-label="Clear linked task"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
          {/* Centerpiece Minimal Circular Wavy Timer */}
          <div className="flex flex-col items-center justify-center my-auto w-full">
            <div className="relative w-[276px] h-[276px] flex items-center justify-center">
              <svg
                width={mobileDialSize}
                height={mobileDialSize}
                viewBox={`0 0 ${mobileDialSize} ${mobileDialSize}`}
                className="w-[276px] h-[276px]"
                aria-hidden="true"
              >
                <circle
                  cx={mobileDialSize / 2}
                  cy={mobileDialSize / 2}
                  r={mobileDialRadius}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.09)"
                  strokeWidth="4"
                />
                {mobileWavyPath && (
                  <path
                    d={mobileWavyPath}
                    fill="none"
                    stroke="#F26A36"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </svg>

              {/* Calm Open Dial Center */}
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <div className="flex items-center gap-1.5 text-zinc-500 text-xs font-medium mb-2">
                  <Bell className="w-3 h-3 fill-current text-zinc-500" />
                  <span className="tabular-nums font-sans">{finishTimeStr}</span>
                </div>

                <span
                  className="font-sans text-6xl font-light text-white tabular-nums tracking-[-0.045em] leading-none"
                  style={{
                    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui, sans-serif',
                    fontFeatureSettings: '"tnum"',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {formattedTime}
                </span>

                <span className="text-[11px] font-medium tracking-[0.18em] text-zinc-500 uppercase mt-3">
                  {mode === 'focus' ? 'Focus' : mode === 'shortBreak' ? 'Short Break' : 'Long Break'}
                </span>
              </div>
            </div>

            {/* Clean Minimalist Circular Controls */}
            <div className="flex items-center justify-center gap-6 mt-9">
              <button
                type="button"
                onClick={handleReset}
                onPointerDown={(e) => e.stopPropagation()}
                className="w-13 h-13 rounded-full bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 flex items-center justify-center text-zinc-300 pressable active:scale-95 transition-transform cursor-pointer"
                aria-label="Reset Timer"
              >
                <RotateCcw className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={handleToggleTimer}
                onPointerDown={(e) => e.stopPropagation()}
                className="w-16 h-16 rounded-full bg-[#F26A36] hover:bg-[#ff7944] text-white flex items-center justify-center pressable active:scale-95 transition-transform cursor-pointer shadow-[0_6px_22px_rgba(242,106,54,0.38)]"
                aria-label={status === 'running' ? 'Pause Timer' : 'Start Timer'}
              >
                {status === 'running' ? (
                  <Pause className="w-7 h-7 fill-white stroke-none" />
                ) : (
                  <Play className="w-7 h-7 fill-white stroke-none ml-0.5" />
                )}
              </button>
            </div>
          </div>

          {/* Bottom Duration Preset Chips & Custom Trigger */}
          <div className="w-full flex items-center justify-start sm:justify-center gap-2 pt-6 pb-2 overflow-x-auto no-scrollbar px-4">
            {POMODORO_PRESETS.map((p) => {
              const isSelected = selectedPresetSeconds === p.seconds;
              return (
                <button
                  key={`mobile-preset-${p.id}`}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectPresetSeconds(p.seconds);
                  }}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all pressable cursor-pointer shrink-0 active:scale-95 ${
                    isSelected
                      ? 'bg-[#F26A36] text-white shadow-md'
                      : 'bg-zinc-900 text-zinc-400 border border-white/8 hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}

            {/* Custom Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                feedback.playClick();
                setCustomMinutes(Math.floor(selectedPresetSeconds / 60));
                setCustomSecondsInput(selectedPresetSeconds % 60);
                setIsCustomModalOpen(true);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all pressable cursor-pointer shrink-0 flex items-center gap-1 active:scale-95 ${
                isCustomSelected
                  ? 'bg-[#F26A36] text-white shadow-md'
                  : 'bg-zinc-900 text-zinc-400 border border-white/8 hover:text-white'
              }`}
            >
              <Sliders className="w-3 h-3" />
              <span>{isCustomSelected ? formatDurationShort(selectedPresetSeconds) : '+ Custom'}</span>
            </button>
          </div>

          {/* Tactile Inactivity Hint */}
          <p className="text-[10px] text-zinc-600 font-medium tracking-wide pb-1">
            {isAutoDimOn
              ? 'Turns off screen in 5s • Tap anywhere to wake'
              : 'Screen stays on while timer runs'}
          </p>
        </motion.div>
      </div>

      {renderCustomModal()}
      {renderSettingsModal()}
    </AnimatePresence>,
    document.body
  );
};
