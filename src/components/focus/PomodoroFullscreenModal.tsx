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
import { useFocusTimer } from '../../hooks/useFocusTimer';
import { focusTimerStore } from '../../utils/focusTimer';
import { sanitizeBlockedApps } from '../../utils/focusShield';
import {
  buildCircularRemainingTrackPath,
  buildCircularWavyProgressPath,
  shouldStartAutoDimTimer,
} from '../../utils/wavyRing';
import { FOCUS_SESSION_TAGS, FOCUS_SOUNDSCAPE_OPTIONS } from '../../utils/focusSoundscape';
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
}

const POMODORO_PRESETS: PomodoroPresetOption[] = [
  { id: '10s', label: '10s', seconds: 10 },
  { id: '5m', label: '5m', seconds: 5 * 60 },
  { id: '15m', label: '15m', seconds: 15 * 60 },
  { id: '25m', label: '25m', seconds: 25 * 60 },
  { id: '45m', label: '45m', seconds: 45 * 60 },
  { id: '60m', label: '60m', seconds: 60 * 60 },
  { id: '90m', label: '90m', seconds: 90 * 60 },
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
      sessionTag,
      isMuted,
      start,
      pause,
      resume,
      reset,
      setCustomDuration,
      setSessionTag,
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
  const lastMoveResetRef = useRef<number>(0);
  const isImmersiveActiveRef = useRef(false);
  const isDimmedRef = useRef(false);

  useEffect(() => {
    isDimmedRef.current = isDimmed;
  }, [isDimmed]);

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
    window.addEventListener('resize', updateSize, { passive: true });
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
    const handlePointerMove = () => {
      const now = performance.now();
      if (!isDimmedRef.current && now - lastMoveResetRef.current < 450) return;
      lastMoveResetRef.current = now;
      resetInactivityTimer();
    };

    window.addEventListener('pointerdown', handleInteraction, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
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
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('touchstart', handleInteraction);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, resetInactivityTimer, status, pause, resume, start, reset, onClose, isCustomModalOpen, isSettingsOpen, handleSelectPresetSeconds]);

  // Mobile OLED Bar Sync: tint native system bars black without collapsing/hiding them,
  // preventing Android WebView viewport resizing and safe-area inset jumps on open/close.
  useEffect(() => {
    if (!isOpen || isDesktop) return;

    const setImmersive = async (active: boolean) => {
      if (isImmersiveActiveRef.current === active) return;
      isImmersiveActiveRef.current = active;

      if (Capacitor.isNativePlatform()) {
        try {
          if (typeof TaskifyNativeWidget.setImmersiveMode === 'function') {
            await TaskifyNativeWidget.setImmersiveMode({ enabled: active });
          }
        } catch {}
      }
    };

    const enterTimer = setTimeout(() => {
      void setImmersive(true);
    }, 400);

    return () => {
      clearTimeout(enterTimer);
    };
  }, [isOpen, isDesktop]);

  // Restore system bar colors cleanly AFTER the exit slide completes (prevents close flicker)
  useEffect(() => {
    if (isOpen) return;
    if (!isImmersiveActiveRef.current || !Capacitor.isNativePlatform()) return;
    const exitTimer = setTimeout(() => {
      if (!isImmersiveActiveRef.current) return;
      isImmersiveActiveRef.current = false;
      if (typeof TaskifyNativeWidget.setImmersiveMode === 'function') {
        TaskifyNativeWidget.setImmersiveMode({ enabled: false }).catch(() => {});
      }
    }, 410);
    return () => clearTimeout(exitTimer);
  }, [isOpen]);

  // Restore system bar colors on unmount / modal close
  useEffect(() => {
    return () => {
      if (isImmersiveActiveRef.current && Capacitor.isNativePlatform()) {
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

  const [safeArea, setSafeArea] = useState({ top: 0, bottom: 0 });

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
    document.body.appendChild(testEl);
    const computed = window.getComputedStyle(testEl);
    const top = parseFloat(computed.paddingTop) || 0;
    const bottom = parseFloat(computed.paddingBottom) || 0;
    document.body.removeChild(testEl);
    setSafeArea({ top, bottom });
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

  // Minimal Circular Wavy Timer geometry (only compute the active branch)
  const desktopDialSize = 248;
  const desktopDialRadius = 104;
  const mobileDialSize = 276;
  const mobileDialRadius = 116;

  const activeDialSize = isDesktop ? desktopDialSize : mobileDialSize;
  const activeDialRadius = isDesktop ? desktopDialRadius : mobileDialRadius;
  const activeAmplitude = isDesktop ? 3.4 : 3.8;
  const wavyPathRef = useRef<SVGPathElement | null>(null);
  const trackPathRef = useRef<SVGPathElement | null>(null);
  const animAnchorRef = useRef<{ baseProgress: number; timestamp: number }>({
    baseProgress: progressRatio,
    timestamp: 0,
  });

  useEffect(() => {
    animAnchorRef.current = {
      baseProgress: progressRatio,
      timestamp: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    };
  }, [progressRatio, status, durationSeconds]);

  const activeWavyPath = useMemo(
    () =>
      buildCircularWavyProgressPath({
        cx: activeDialSize / 2,
        cy: activeDialSize / 2,
        radius: activeDialRadius,
        progress: progressRatio,
        amplitude: activeAmplitude,
        waveCount: 16,
        samples: 180,
      }),
    [activeDialSize, activeDialRadius, activeAmplitude, progressRatio]
  );

  const remainingTrackPath = useMemo(
    () =>
      buildCircularRemainingTrackPath({
        cx: activeDialSize / 2,
        cy: activeDialSize / 2,
        radius: activeDialRadius,
        progress: progressRatio,
        gapRad: 0.08,
      }),
    [activeDialSize, activeDialRadius, progressRatio]
  );

  // Smooth 60fps direct-DOM wave motion & sub-second progress sweep (zero React re-renders per frame)
  useEffect(() => {
    if (!isOpen || status !== 'running') return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    let rafId = 0;
    const durationMs = Math.max(1000, durationSeconds * 1000);
    const phaseStart = performance.now();
    const cx = activeDialSize / 2;
    const cy = activeDialSize / 2;

    const tick = (now: number) => {
      const elapsedSinceAnchor = Math.max(0, now - animAnchorRef.current.timestamp);
      const smoothProgress = Math.max(
        0,
        Math.min(1, animAnchorRef.current.baseProgress + elapsedSinceAnchor / durationMs)
      );
      const phase = ((now - phaseStart) / 1000) * 2.2;

      if (wavyPathRef.current) {
        const dWave = buildCircularWavyProgressPath({
          cx,
          cy,
          radius: activeDialRadius,
          progress: smoothProgress,
          amplitude: activeAmplitude,
          waveCount: 16,
          samples: 180,
          phase,
        });
        wavyPathRef.current.setAttribute('d', dWave);
      }

      if (trackPathRef.current) {
        const dTrack = buildCircularRemainingTrackPath({
          cx,
          cy,
          radius: activeDialRadius,
          progress: smoothProgress,
          gapRad: 0.08,
        });
        trackPathRef.current.setAttribute('d', dTrack);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, status, durationSeconds, activeDialSize, activeDialRadius, activeAmplitude]);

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

  if (typeof document === 'undefined') return null;

  // =========================================================================
  // MINIMAL FOCUS TIMER SETTINGS SHEET (Curvature & bezel inset auto-fit)
  // =========================================================================
  const renderSettingsModal = () => (
    <AnimatePresence>
      {isSettingsOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 pb-[max(env(safe-area-inset-bottom,0px),1rem)] pt-[max(env(safe-area-inset-top,0px),1rem)] select-none touch-manipulation"
          onClick={(e) => {
            e.stopPropagation();
            feedback.playClick();
            setIsSettingsOpen(false);
          }}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SIGNATURE_TRANSITIONS.overlay}
            className="fixed inset-0 bg-black/80"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={APPLE_SPRINGS.modal}
            className="w-full max-w-sm rounded-3xl border border-white/14 p-5 shadow-2xl flex flex-col gap-3 text-left relative z-10 max-h-[88vh] overflow-y-auto no-scrollbar"
            style={{ backgroundColor: 'var(--bg-card)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 hairline-b shrink-0">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-8 h-8 rounded-xl border flex items-center justify-center"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <h4 className="font-display text-sm font-bold text-white tracking-tight">Timer Settings</h4>
              </div>
              <GlassButton
                size="icon"
                variant="subtle"
                onClick={(e) => {
                  e.stopPropagation();
                  feedback.playClick();
                  setIsSettingsOpen(false);
                }}
                className="w-8 h-8"
                aria-label="Close Settings"
              >
                <X className="w-4 h-4" />
              </GlassButton>
            </div>

            {/* Minimal Toggle Group */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/8 divide-y divide-white/6 overflow-hidden">
              {/* Edge Progress Glow */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                  <span className="text-xs font-semibold text-white truncate">Edge Progress Glow</span>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-label="Edge progress glow"
                  aria-checked={isEdgeProgressOn}
                  onClick={(e) => handleToggleEdgeProgress(e)}
                  className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
                    isEdgeProgressOn ? '' : 'bg-white/14'
                  }`}
                  style={{ backgroundColor: isEdgeProgressOn ? 'var(--accent-primary)' : undefined }}
                >
                  <motion.div
                    initial={false}
                    animate={{ x: isEdgeProgressOn ? 20 : 0 }}
                    transition={SIGNATURE_TRANSITIONS.micro}
                    className="w-5 h-5 rounded-full bg-white shadow-sm"
                  />
                </button>
              </div>

              {/* Completion Chime */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isMuted ? (
                    <VolumeX className="w-4 h-4 text-zinc-400 shrink-0" />
                  ) : (
                    <Volume2 className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                  )}
                  <span className="text-xs font-semibold text-white truncate">Completion Chime</span>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-label="Completion chime"
                  aria-checked={!isMuted}
                  onClick={() => {
                    feedback.playClick();
                    toggleMute();
                  }}
                  className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
                    !isMuted ? '' : 'bg-white/14'
                  }`}
                  style={{ backgroundColor: !isMuted ? 'var(--accent-primary)' : undefined }}
                >
                  <motion.div
                    initial={false}
                    animate={{ x: !isMuted ? 20 : 0 }}
                    transition={SIGNATURE_TRANSITIONS.micro}
                    className="w-5 h-5 rounded-full bg-white shadow-sm"
                  />
                </button>
              </div>

              {/* 5s Auto Screen-Off */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Moon className="w-4 h-4 text-zinc-300 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-white block truncate">5s Auto Screen-Off</span>
                    <span className="text-[11px] text-zinc-400 block truncate">Tap anywhere to wake</span>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-label="5s Auto Screen-Off"
                  aria-checked={isAutoDimOn}
                  onClick={async (e) => {
                    e.stopPropagation();
                    const nextVal = !isAutoDimOn;
                    setLocalAutoDim(nextVal);
                    feedback.playClick();
                    await updateSettings({ focusAutoDim: nextVal });
                  }}
                  className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
                    isAutoDimOn ? '' : 'bg-white/14'
                  }`}
                  style={{ backgroundColor: isAutoDimOn ? 'var(--accent-primary)' : undefined }}
                >
                  <motion.div
                    initial={false}
                    animate={{ x: isAutoDimOn ? 20 : 0 }}
                    transition={SIGNATURE_TRANSITIONS.micro}
                    className="w-5 h-5 rounded-full bg-white shadow-sm"
                  />
                </button>
              </div>

              {/* Auto-start breaks */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Timer className="w-4 h-4 text-zinc-300 shrink-0" />
                  <span className="text-xs font-semibold text-white truncate">Auto-Start Breaks</span>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-label="Auto-start breaks"
                  aria-checked={Boolean(settings.focusAutoStartBreaks)}
                  onClick={async (e) => {
                    e.stopPropagation();
                    feedback.playClick();
                    await updateSettings({ focusAutoStartBreaks: !settings.focusAutoStartBreaks });
                  }}
                  className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
                    settings.focusAutoStartBreaks ? '' : 'bg-white/14'
                  }`}
                  style={{ backgroundColor: settings.focusAutoStartBreaks ? 'var(--accent-primary)' : undefined }}
                >
                  <motion.div
                    initial={false}
                    animate={{ x: settings.focusAutoStartBreaks ? 20 : 0 }}
                    transition={SIGNATURE_TRANSITIONS.micro}
                    className="w-5 h-5 rounded-full bg-white shadow-sm"
                  />
                </button>
              </div>

              {/* Focus Soundscape */}
              <div className="p-3.5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">Ambience</span>
                  <span className="text-[10px] font-mono text-zinc-400">
                    {settings.focusSoundscape && settings.focusSoundscape !== 'off'
                      ? `${settings.focusSoundscapeVolume ?? 40}%`
                      : 'Off'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1 bg-black/30 p-1 rounded-xl border border-white/8">
                  {FOCUS_SOUNDSCAPE_OPTIONS.map((opt) => {
                    const isSel = (settings.focusSoundscape ?? 'off') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          feedback.playClick();
                          await updateSettings({ focusSoundscape: opt.id });
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer pressable transition-colors ${
                          isSel ? '' : 'text-zinc-400 hover:text-white'
                        }`}
                        style={
                          isSel
                            ? {
                                backgroundColor: 'var(--accent-primary)',
                                color: 'var(--accent-foreground, #ffffff)',
                              }
                            : undefined
                        }
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {settings.focusSoundscape && settings.focusSoundscape !== 'off' && (
                  <input
                    type="range"
                    min={5}
                    max={100}
                    value={settings.focusSoundscapeVolume ?? 40}
                    onChange={(e) => {
                      updateSettings({ focusSoundscapeVolume: Number(e.target.value) });
                    }}
                    aria-label="Ambience volume"
                    className="w-full accent-[var(--accent-primary)] h-1.5 cursor-pointer"
                  />
                )}
              </div>
            </div>

            {/* Android Quick Settings Tile Pin */}
            {Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android' && (
              <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/8 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PanelTop className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                    <span className="text-xs font-semibold text-white truncate">Quick Settings Tile</span>
                  </div>
                  <GlassButton
                    size="sm"
                    variant="prominent"
                    onClick={async (e) => {
                      e.stopPropagation();
                      feedback.playClick();
                      const res = await requestAddQuickSettingsTileSafe();
                      if (res.status === 'added') {
                        setQuickTileNotice('Tile added to Quick Settings.');
                      } else if (res.status === 'already_added') {
                        setQuickTileNotice('Already pinned.');
                      } else if (res.status === 'error_in_progress') {
                        setQuickTileNotice('Pin prompt already open — check Quick Settings.');
                      } else if (res.status === 'declined') {
                        setQuickTileNotice('Pin cancelled. You can add "Focus Time" in Quick Settings edit mode.');
                      } else if (!res.supported || res.status.startsWith('error')) {
                        setQuickTileNotice('Open Quick Settings -> Edit -> drag "Focus Time" into active tiles.');
                      } else {
                        setQuickTileNotice('Could not pin automatically. Add "Focus Time" via Quick Settings edit.');
                      }
                    }}
                    className="h-8 px-3 rounded-full text-[11px] shrink-0"
                  >
                    Pin
                  </GlassButton>
                </div>
                {quickTileNotice && (
                  <p className="text-[11px] text-zinc-300 leading-snug">{quickTileNotice}</p>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                feedback.playClick();
                setIsSettingsOpen(false);
              }}
              className="w-full h-10 rounded-xl font-semibold text-xs pressable cursor-pointer flex items-center justify-center gap-1.5 mt-1"
              style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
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
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 pb-[max(env(safe-area-inset-bottom,0px),1rem)] pt-[max(env(safe-area-inset-top,0px),1rem)] select-none touch-manipulation"
          onClick={(e) => {
            e.stopPropagation();
            setIsCustomModalOpen(false);
          }}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SIGNATURE_TRANSITIONS.overlay}
            className="fixed inset-0 bg-black/80"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={SIGNATURE_TRANSITIONS.sheet}
            className="w-full max-w-sm rounded-3xl border border-white/14 p-5 shadow-2xl flex flex-col gap-4 text-left relative z-10"
            style={{ backgroundColor: 'var(--bg-card)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2.5 hairline-b">
              <div className="flex items-center gap-2">
                <div
                  className="w-7 h-7 rounded-lg border flex items-center justify-center"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  <Timer className="w-4 h-4" />
                </div>
                <h4 className="font-display text-sm font-bold text-white">Custom Duration</h4>
              </div>
              <GlassButton
                size="icon"
                variant="subtle"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsCustomModalOpen(false);
                }}
                className="w-8 h-8"
                aria-label="Close custom timer"
              >
                <X className="w-4 h-4" />
              </GlassButton>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { label: '30s', sec: 30 },
                { label: '1m', sec: 60 },
                { label: '2m', sec: 120 },
                { label: '10m', sec: 600 },
                { label: '30m', sec: 1800 },
                { label: '120m', sec: 7200 },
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
                  className="px-2.5 py-1 rounded-lg text-xs font-mono font-medium bg-white/6 hover:bg-white/12 text-zinc-200 border border-white/8 pressable transition-colors cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-zinc-400">Minutes</label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(Math.max(0, Math.min(180, parseInt(e.target.value) || 0)))}
                  className="w-full h-11 px-3 rounded-xl solid-input font-mono text-base tabular-nums focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-zinc-400">Seconds</label>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={customSecondsInput}
                  onChange={(e) => setCustomSecondsInput(Math.max(0, Math.min(59, parseInt(e.target.value) || 0)))}
                  className="w-full h-11 px-3 rounded-xl solid-input font-mono text-base tabular-nums focus:outline-none"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                feedback.playClick();
                const totalSecs = Math.max(10, customMinutes * 60 + customSecondsInput);
                handleSelectPresetSeconds(totalSecs);
                setIsCustomModalOpen(false);
              }}
              className="w-full h-10 rounded-xl font-semibold text-xs pressable cursor-pointer flex items-center justify-center gap-1.5"
              style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
            >
              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Set {formatDurationShort(Math.max(10, customMinutes * 60 + customSecondsInput))}</span>
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  // =========================================================================
  // 1. DESKTOP / PC VIEW: Clean Minimalist Centered Glass Dialog
  // =========================================================================
  if (isDesktop) {
    return createPortal(
      <>
        <AnimatePresence>
          {isOpen && (
            <motion.div
            key="pomodoro-desktop-root"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SIGNATURE_TRANSITIONS.overlay}
            className="fixed inset-0 z-[90] flex flex-col items-center justify-center p-4 select-none touch-manipulation"
            style={{
              backgroundColor: isDimmed ? '#000000' : 'rgba(0, 0, 0, 0.84)',
              transition: 'background-color 0.35s ease',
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
            {/* Fullscreen Edge Perimeter Progress Contour (layered strokes — zero filter rasterization) */}
            {isEdgeProgressOn && (
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none z-30"
                aria-hidden="true"
              >
                <rect
                  x={padding}
                  y={padding}
                  width={rectW}
                  height={rectH}
                  rx={cornerRadius}
                  ry={cornerRadius}
                  fill="none"
                  stroke={isDimmed ? 'none' : 'color-mix(in srgb, var(--accent-primary) 16%, transparent)'}
                  strokeWidth={strokeWidth}
                />
                {/* Soft outer halo stroke (zero filter cost) */}
                <rect
                  x={padding}
                  y={padding}
                  width={rectW}
                  height={rectH}
                  rx={cornerRadius}
                  ry={cornerRadius}
                  fill="none"
                  stroke="var(--accent-primary)"
                  strokeOpacity={0.28}
                  strokeWidth={strokeWidth + 6}
                  strokeDasharray={perimeter}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                  style={{
                    transition: 'stroke-dashoffset 0.7s cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
                <rect
                  x={padding}
                  y={padding}
                  width={rectW}
                  height={rectH}
                  rx={cornerRadius}
                  ry={cornerRadius}
                  fill="none"
                  stroke="var(--accent-primary)"
                  strokeWidth={strokeWidth}
                  strokeDasharray={perimeter}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                  style={{
                    transition: 'stroke-dashoffset 0.7s cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
              </svg>
            )}

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{
                opacity: isDimmed ? 0 : 1,
                scale: isDimmed ? 0.96 : 1,
                y: 0,
              }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={APPLE_SPRINGS.modal}
              className="w-full max-w-md rounded-3xl glass-expo border border-white/15 p-7 flex flex-col items-center relative overflow-hidden z-40 cursor-default"
              style={{ pointerEvents: isDimmed ? 'none' : 'auto' }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="w-full flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 px-3 py-1 rounded-full glass-expo-pill text-xs font-semibold text-zinc-200">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{
                      backgroundColor: status === 'running' ? 'var(--accent-primary)' : status === 'paused' ? '#f59e0b' : 'rgba(255,255,255,0.35)',
                    }}
                  />
                  <span>
                    {status === 'running'
                      ? 'Focusing'
                      : status === 'paused'
                      ? 'Paused'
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
                    title="Focus Shield"
                    aria-label="Open Focus Shield"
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
                    className="w-8 h-8"
                    title="Timer Settings"
                    aria-label="Timer Settings"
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
                    title="Minimize (Esc)"
                  >
                    <X className="w-4 h-4" />
                  </GlassButton>
                </div>
              </div>

              {boundTask && (
                <div
                  className="mb-3 px-3 py-1 rounded-full border flex items-center gap-2 max-w-full"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
                  }}
                >
                  <span className="text-[11px] font-semibold text-white truncate max-w-[240px]">
                    {boundTask.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      feedback.playClick();
                      focusTimerStore.unbindTask();
                    }}
                    className="text-zinc-300 hover:text-white cursor-pointer"
                    aria-label="Clear linked task"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

              {/* Circular Wavy Timer Dial */}
              <div className="relative w-[248px] h-[248px] flex items-center justify-center my-3">
                <svg
                  width={desktopDialSize}
                  height={desktopDialSize}
                  viewBox={`0 0 ${desktopDialSize} ${desktopDialSize}`}
                  className="w-[248px] h-[248px]"
                  aria-hidden="true"
                >
                  <path
                    ref={trackPathRef}
                    d={remainingTrackPath}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.14)"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                  <path
                    ref={wavyPathRef}
                    d={activeWavyPath}
                    fill="none"
                    stroke="var(--accent-primary)"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <div className="flex items-center gap-1.5 text-zinc-400 text-xs font-medium mb-1.5">
                    <Bell className="w-3 h-3 fill-current" />
                    <span className="tabular-nums font-sans">{finishTimeStr}</span>
                  </div>

                  <span
                    className="text-5xl font-light text-white tabular-nums tracking-[-0.045em] leading-none"
                    style={{ fontFamily: '"SF Pro Display", -apple-system, BlinkMacSystemFont, "Inter", sans-serif' }}
                  >
                    {formattedTime}
                  </span>

                  <span className="text-[11px] font-medium tracking-[0.16em] text-zinc-400 uppercase mt-2.5">
                    {mode === 'focus' ? 'Focus' : mode === 'shortBreak' ? 'Short Break' : 'Long Break'}
                  </span>
                </div>
              </div>

              {/* Controls */}
              <div className="flex items-center justify-center gap-4 mt-5">
                <button
                  type="button"
                  onClick={handleReset}
                  className="w-12 h-12 rounded-full glass-expo-interactive flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer"
                  title="Reset (R)"
                  aria-label="Reset Timer"
                >
                  <RotateCcw className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={handleToggleTimer}
                  className="w-16 h-16 rounded-full flex items-center justify-center pressable cursor-pointer border border-white/20"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    color: 'var(--accent-foreground, #ffffff)',
                  }}
                  title={status === 'running' ? 'Pause (Space)' : 'Start (Space)'}
                  aria-label={status === 'running' ? 'Pause Timer' : 'Start Timer'}
                >
                  {status === 'running' ? (
                    <Pause className="w-7 h-7 fill-current stroke-none" />
                  ) : (
                    <Play className="w-7 h-7 fill-current stroke-none ml-0.5" />
                  )}
                </button>
              </div>

              {/* Preset Chips */}
              <div className="flex items-center justify-center gap-2 mt-6 flex-wrap">
                {POMODORO_PRESETS.map((p) => {
                  const isSelected = selectedPresetSeconds === p.seconds;
                  return (
                    <button
                      key={`desktop-preset-${p.id}`}
                      type="button"
                      onClick={() => handleSelectPresetSeconds(p.seconds)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors pressable cursor-pointer ${
                        isSelected
                          ? 'border border-white/20'
                          : 'glass-expo-interactive text-zinc-300 hover:text-white'
                      }`}
                      style={
                        isSelected
                          ? {
                              backgroundColor: 'var(--accent-primary)',
                              color: 'var(--accent-foreground, #ffffff)',
                            }
                          : undefined
                      }
                    >
                      {p.label}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    feedback.playClick();
                    setCustomMinutes(Math.floor(selectedPresetSeconds / 60));
                    setCustomSecondsInput(selectedPresetSeconds % 60);
                    setIsCustomModalOpen(true);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors pressable cursor-pointer flex items-center gap-1.5 ${
                    isCustomSelected
                      ? 'border border-white/20'
                      : 'glass-expo-interactive text-zinc-300 hover:text-white'
                  }`}
                  style={
                    isCustomSelected
                      ? {
                          backgroundColor: 'var(--accent-primary)',
                          color: 'var(--accent-foreground, #ffffff)',
                        }
                      : undefined
                  }
                  aria-label="Custom duration"
                >
                  <Sliders className="w-3 h-3" />
                  <span>{isCustomSelected ? formatDurationShort(selectedPresetSeconds) : 'Custom'}</span>
                </button>
              </div>

              {/* Quiet Session Tag Strip */}
              <div className="flex items-center justify-center gap-1.5 mt-3.5 flex-wrap">
                {FOCUS_SESSION_TAGS.map((tag) => {
                  const isSel = sessionTag === tag;
                  return (
                    <button
                      key={`desk-tag-${tag}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        feedback.playClick();
                        setSessionTag(isSel ? null : tag);
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer pressable transition-colors ${
                        isSel
                          ? 'bg-white/16 border-white/30 text-white'
                          : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>

              {/* Quiet Desktop Shortcut & Dim Hint */}
              <p className="text-[11px] text-zinc-400 font-medium mt-5 text-center">
                Space · R · Esc{isAutoDimOn ? ' · Auto-dims in 5s' : ''}
              </p>
            </motion.div>
          </motion.div>
        )}
        </AnimatePresence>
        {isOpen && renderCustomModal()}
        {isOpen && renderSettingsModal()}
      </>,
      document.body
    );
  }

  // =========================================================================
  // 2. MOBILE VIEW: OLED Black Fullscreen + Edge Perimeter Progress
  // =========================================================================
  return createPortal(
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
          key="pomodoro-mobile-root"
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={SIGNATURE_TRANSITIONS.sheet}
          className="fixed inset-0 z-[90] overflow-hidden flex flex-col items-center justify-between select-none touch-manipulation cursor-pointer"
          style={{
            backgroundColor: '#000000', // Pure OLED Pitch Black (pixels 100% off)
            paddingTop: safeArea.top > 0 ? `${safeArea.top + 16}px` : 'calc(env(safe-area-inset-top, 0px) + 16px)',
            paddingBottom: safeArea.bottom > 0 ? `${safeArea.bottom + 28}px` : 'calc(env(safe-area-inset-bottom, 0px) + 28px)',
            paddingLeft: 'env(safe-area-inset-left, 0px)',
            paddingRight: 'env(safe-area-inset-right, 0px)',
            contain: 'layout paint style',
            willChange: 'transform',
          }}
          onClick={() => {
            resetInactivityTimer();
          }}
        >
          {/* Fullscreen Edge Perimeter Glowing Progress Bar (layered strokes — zero filter rasterization) */}
          {isEdgeProgressOn && (
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none z-30"
              aria-hidden="true"
            >
              <rect
                x={padding}
                y={padding}
                width={rectW}
                height={rectH}
                rx={cornerRadius}
                ry={cornerRadius}
                fill="none"
                stroke={isDimmed ? 'none' : 'color-mix(in srgb, var(--accent-primary) 16%, transparent)'}
                strokeWidth={strokeWidth}
              />
              <rect
                x={padding}
                y={padding}
                width={rectW}
                height={rectH}
                rx={cornerRadius}
                ry={cornerRadius}
                fill="none"
                stroke="var(--accent-primary)"
                strokeOpacity={0.28}
                strokeWidth={strokeWidth + 5}
                strokeDasharray={perimeter}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                style={{
                  transition: 'stroke-dashoffset 0.7s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />
              <rect
                x={padding}
                y={padding}
                width={rectW}
                height={rectH}
                rx={cornerRadius}
                ry={cornerRadius}
                fill="none"
                stroke="var(--accent-primary)"
                strokeWidth={strokeWidth}
                strokeDasharray={perimeter}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                style={{
                  transition: 'stroke-dashoffset 0.7s cubic-bezier(0.22, 1, 0.36, 1)',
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
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-sm flex flex-col items-center justify-between flex-1 px-4 z-40"
            style={{ pointerEvents: isDimmed ? 'none' : 'auto' }}
          >
            {/* Mobile Header */}
            <div className="w-full flex items-center justify-between pt-1 pb-3">
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-900/90 border border-white/10 text-[11px] font-semibold text-zinc-200">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{
                    backgroundColor: status === 'running' ? 'var(--accent-primary)' : status === 'paused' ? '#f59e0b' : 'rgba(255,255,255,0.35)',
                  }}
                />
                <span>{status === 'running' ? 'Focusing' : status === 'paused' ? 'Paused' : 'Ready'}</span>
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
                  aria-label="Open Focus Shield"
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
                  className="w-8 h-8"
                  aria-label="Timer Settings"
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

            {boundTask && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="mb-2 px-3 py-1 rounded-full border flex items-center gap-1.5 max-w-full"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                  borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
                }}
              >
                <span className="text-[11px] font-semibold text-white truncate max-w-[220px]">
                  {boundTask.title}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    feedback.playClick();
                    focusTimerStore.unbindTask();
                  }}
                  className="text-zinc-300 hover:text-white cursor-pointer"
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
                  <path
                    ref={trackPathRef}
                    d={remainingTrackPath}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.14)"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                  <path
                    ref={wavyPathRef}
                    d={activeWavyPath}
                    fill="none"
                    stroke="var(--accent-primary)"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <div className="flex items-center gap-1.5 text-zinc-400 text-xs font-medium mb-2">
                    <Bell className="w-3 h-3 fill-current" />
                    <span className="tabular-nums font-sans">{finishTimeStr}</span>
                  </div>

                  <span
                    className="text-6xl font-light text-white tabular-nums tracking-[-0.045em] leading-none"
                    style={{ fontFamily: '"SF Pro Display", -apple-system, BlinkMacSystemFont, "Inter", sans-serif' }}
                  >
                    {formattedTime}
                  </span>

                  <span className="text-[11px] font-medium tracking-[0.18em] text-zinc-400 uppercase mt-3">
                    {mode === 'focus' ? 'Focus' : mode === 'shortBreak' ? 'Short Break' : 'Long Break'}
                  </span>
                </div>
              </div>

              {/* Controls */}
              <div className="flex items-center justify-center gap-6 mt-9">
                <button
                  type="button"
                  onClick={handleReset}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="w-13 h-13 rounded-full bg-white/[0.08] hover:bg-white/[0.12] border border-white/12 flex items-center justify-center text-zinc-200 pressable cursor-pointer"
                  aria-label="Reset Timer"
                >
                  <RotateCcw className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={handleToggleTimer}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="w-16 h-16 rounded-full flex items-center justify-center pressable cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    color: 'var(--accent-foreground, #ffffff)',
                  }}
                  aria-label={status === 'running' ? 'Pause Timer' : 'Start Timer'}
                >
                  {status === 'running' ? (
                    <Pause className="w-7 h-7 fill-current stroke-none" />
                  ) : (
                    <Play className="w-7 h-7 fill-current stroke-none ml-0.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Bottom Controls Cluster: Presets, Session Tags & Quiet Hint */}
            <div className="w-full flex flex-col items-center gap-3.5 pt-4 pb-1">
              {/* Duration Preset Chips */}
              <div className="w-full flex items-center justify-start sm:justify-center gap-2 overflow-x-auto no-scrollbar px-4 pr-6 scroll-edge-x">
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
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors pressable cursor-pointer shrink-0 ${
                        isSelected
                          ? ''
                          : 'bg-zinc-900 text-zinc-300 border border-white/10 hover:text-white'
                      }`}
                      style={
                        isSelected
                          ? {
                              backgroundColor: 'var(--accent-primary)',
                              color: 'var(--accent-foreground, #ffffff)',
                            }
                          : undefined
                      }
                    >
                      {p.label}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    feedback.playClick();
                    setCustomMinutes(Math.floor(selectedPresetSeconds / 60));
                    setCustomSecondsInput(selectedPresetSeconds % 60);
                    setIsCustomModalOpen(true);
                  }}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors pressable cursor-pointer shrink-0 flex items-center gap-1 ${
                    isCustomSelected
                      ? ''
                      : 'bg-zinc-900 text-zinc-300 border border-white/10 hover:text-white'
                  }`}
                  style={
                    isCustomSelected
                      ? {
                          backgroundColor: 'var(--accent-primary)',
                          color: 'var(--accent-foreground, #ffffff)',
                        }
                      : undefined
                  }
                >
                  <Sliders className="w-3 h-3" />
                  <span>{isCustomSelected ? formatDurationShort(selectedPresetSeconds) : 'Custom'}</span>
                </button>
              </div>

              {/* Mobile Session Tag Chips */}
              <div className="flex items-center justify-center gap-1.5 flex-wrap px-2">
                {FOCUS_SESSION_TAGS.map((tag) => {
                  const isSel = sessionTag === tag;
                  return (
                    <button
                      key={`mob-tag-${tag}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        feedback.playClick();
                        setSessionTag(isSel ? null : tag);
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer pressable transition-colors ${
                        isSel
                          ? 'bg-white/16 border-white/30 text-white'
                          : 'bg-zinc-900/90 border-white/10 text-zinc-400'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>

              <p className="text-[11px] text-zinc-400 font-medium mt-2.5 pb-1 text-center">
                {isAutoDimOn
                  ? 'Auto-dims in 5s · Tap to wake'
                  : 'Display stays on while running'}
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>
      {isOpen && renderCustomModal()}
      {isOpen && renderSettingsModal()}
    </>,
    document.body
  );
};
