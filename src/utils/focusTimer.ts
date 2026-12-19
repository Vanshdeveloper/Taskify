/**
 * Feature F14: Integrated Focus / Pomodoro Session Timer
 * Pure drift-free timestamp delta engine, state machine, and observable singleton store.
 */

import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { syncNativeTimer } from './widgetSync';
import type { FocusLockTransition } from './focusShield';

export interface FocusShieldLockHooks {
  startFocusLock?: (transition: FocusLockTransition) => void;
  stopFocusLock?: (transition: FocusLockTransition) => void;
}

export type FocusMode = 'focus' | 'shortBreak' | 'longBreak';
export type FocusTimerStatus = 'idle' | 'running' | 'paused' | 'completed';

export interface FocusTimerConfig {
  focusDuration: number; // in seconds (default 1500 = 25m)
  shortBreakDuration: number; // in seconds (default 300 = 5m)
  longBreakDuration: number; // in seconds (default 900 = 15m)
  sessionsBeforeLongBreak: number; // default 4
}

export const DEFAULT_FOCUS_CONFIG: FocusTimerConfig = {
  focusDuration: 25 * 60,
  shortBreakDuration: 5 * 60,
  longBreakDuration: 15 * 60,
  sessionsBeforeLongBreak: 4,
};

export const DEFAULT_POMODORO_CONFIG = DEFAULT_FOCUS_CONFIG;

export interface FocusTimerSnapshot {
  mode: FocusMode;
  status: FocusTimerStatus;
  durationSeconds: number;
  remainingSeconds: number;
  remainingMs: number;
  progress: number; // 0.0 to 1.0
  isCompleted: boolean;
  completedSessions: number;
  activeTaskId: string | null;
  isMuted: boolean;
  formattedTime: string;
}

/**
 * High-precision MM:SS time formatter
 */
export function formatTimeRemaining(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || isNaN(seconds) || seconds <= 0) {
    return '00:00';
  }
  const totalSecs = Math.floor(seconds);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Progress ring geometry math (SVG stroke-dashoffset)
 */
export function calculateRingMetrics(progress: number, radius = 54) {
  const clampedProgress = Math.max(0, Math.min(1, progress));
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - clampedProgress);
  return {
    radius,
    circumference,
    strokeDashoffset,
    percent: Math.round(clampedProgress * 100),
  };
}

export interface DriftFreeTimerParams {
  startedAt: number | null;
  accumulatedMs?: number;
  durationMs: number;
  currentTime?: number;
  status: FocusTimerStatus;
}

/**
 * Pure drift-free timestamp delta calculations
 */
export function calculateDriftFreeTimer({
  startedAt,
  accumulatedMs = 0,
  durationMs,
  currentTime = Date.now(),
  status,
}: DriftFreeTimerParams) {
  if (status === 'idle') {
    return {
      remainingMs: durationMs,
      remainingSeconds: Math.ceil(durationMs / 1000),
      elapsedMs: 0,
      progress: 0,
      isCompleted: false,
    };
  }

  let totalElapsedMs = accumulatedMs;
  if (status === 'running' && startedAt) {
    const delta = Math.max(0, currentTime - startedAt);
    totalElapsedMs += delta;
  }

  const remainingMs = Math.max(0, durationMs - totalElapsedMs);
  const remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const progress = durationMs > 0 ? Math.min(1, totalElapsedMs / durationMs) : 1;
  const isCompleted = remainingMs <= 0;

  return {
    remainingMs,
    remainingSeconds,
    elapsedMs: Math.min(durationMs, totalElapsedMs),
    progress,
    isCompleted,
  };
}

const FOCUS_NOTIFICATION_ID = 99901;

async function scheduleTimerNotification(remainingSeconds: number, mode: FocusMode) {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: FOCUS_NOTIFICATION_ID }] });
    if (remainingSeconds <= 0) return;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: FOCUS_NOTIFICATION_ID,
          title: mode === 'focus' ? '🎉 Focus Session Completed!' : '☕ Break Finished!',
          body:
            mode === 'focus'
              ? 'Great focus! Time to take a well-deserved break.'
              : 'Ready to resume your deep work session?',
          channelId: 'taskify_reminders',
          schedule: { at: new Date(Date.now() + remainingSeconds * 1000) },
          smallIcon: 'ic_stat_taskify',
          iconColor: '#f26a36',
        },
      ],
    });
  } catch {
    // Non-fatal if notifications not permitted
  }
}

async function cancelTimerNotification() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: FOCUS_NOTIFICATION_ID }] });
  } catch {}
}

const FOCUS_TIMER_STORAGE_KEY = 'taskify_focus_timer_state_v1';

interface PersistedFocusTimerState {
  mode: FocusMode;
  status: FocusTimerStatus;
  durationSeconds: number;
  accumulatedMs: number;
  startedAt: number | null;
  completedSessions: number;
  activeTaskId: string | null;
  isMuted: boolean;
  customDurations: Record<FocusMode, number | null>;
}

/**
 * Observable Store / State Machine for Focus / Pomodoro Sessions
 */
export class FocusTimerStore {
  public config: FocusTimerConfig;
  public mode: FocusMode = 'focus';
  public status: FocusTimerStatus = 'idle';
  public durationSeconds: number;
  public accumulatedMs = 0;
  public startedAt: number | null = null;
  public completedSessions = 0;
  public activeTaskId: string | null = null;
  public isMuted = false;
  public completionHistory: Array<{
    mode: FocusMode;
    completedAt: number;
    taskId: string | null;
    sessionNumber: number;
  }> = [];

  private listeners = new Set<(snapshot: FocusTimerSnapshot, event?: string, payload?: any) => void>();
  private intervalId: any = null;
  private cachedSnapshot: FocusTimerSnapshot | null = null;
  private focusLockHooks: FocusShieldLockHooks = {};
  private persistToStorage: boolean;
  private customDurations: Record<FocusMode, number | null> = {
    focus: null,
    shortBreak: null,
    longBreak: null,
  };

  constructor(config: Partial<FocusTimerConfig> = {}, persistToStorage = false) {
    this.config = { ...DEFAULT_FOCUS_CONFIG, ...config };
    this.durationSeconds = this.config.focusDuration;
    this.persistToStorage = persistToStorage;
    if (this.persistToStorage) {
      this.restoreFromStorage();
    }
  }

  private saveToStorage() {
    if (!this.persistToStorage || typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
    try {
      const payload: PersistedFocusTimerState = {
        mode: this.mode,
        status: this.status,
        durationSeconds: this.durationSeconds,
        accumulatedMs: this.accumulatedMs,
        startedAt: this.startedAt,
        completedSessions: this.completedSessions,
        activeTaskId: this.activeTaskId,
        isMuted: this.isMuted,
        customDurations: this.customDurations,
      };
      window.localStorage.setItem(FOCUS_TIMER_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore private mode / quota limits
    }
  }

  public restoreFromStorage(now = Date.now()): boolean {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return false;
    try {
      const raw = window.localStorage.getItem(FOCUS_TIMER_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as Partial<PersistedFocusTimerState>;
      if (parsed.customDurations) {
        this.customDurations = {
          focus: typeof parsed.customDurations.focus === 'number' && parsed.customDurations.focus >= 10 ? parsed.customDurations.focus : null,
          shortBreak: typeof parsed.customDurations.shortBreak === 'number' && parsed.customDurations.shortBreak >= 10 ? parsed.customDurations.shortBreak : null,
          longBreak: typeof parsed.customDurations.longBreak === 'number' && parsed.customDurations.longBreak >= 10 ? parsed.customDurations.longBreak : null,
        };
      }
      if (parsed.mode === 'focus' || parsed.mode === 'shortBreak' || parsed.mode === 'longBreak') {
        this.mode = parsed.mode;
      }
      if (typeof parsed.durationSeconds === 'number' && parsed.durationSeconds >= 10) {
        this.durationSeconds = parsed.durationSeconds;
      }
      if (typeof parsed.accumulatedMs === 'number' && parsed.accumulatedMs >= 0) {
        this.accumulatedMs = parsed.accumulatedMs;
      }
      this.startedAt = typeof parsed.startedAt === 'number' ? parsed.startedAt : null;
      if (typeof parsed.completedSessions === 'number' && parsed.completedSessions >= 0) {
        this.completedSessions = parsed.completedSessions;
      }
      this.activeTaskId = typeof parsed.activeTaskId === 'string' ? parsed.activeTaskId : null;
      this.isMuted = Boolean(parsed.isMuted);

      if (parsed.status === 'running' && this.startedAt) {
        const calc = calculateDriftFreeTimer({
          startedAt: this.startedAt,
          accumulatedMs: this.accumulatedMs,
          durationMs: this.durationSeconds * 1000,
          currentTime: now,
          status: 'running',
        });
        if (calc.isCompleted) {
          this.status = 'idle';
          this.startedAt = null;
          this.accumulatedMs = 0;
        } else {
          this.status = 'running';
          this.startTicker();
        }
      } else if (parsed.status === 'paused') {
        this.status = 'paused';
      } else {
        this.status = 'idle';
        this.accumulatedMs = 0;
        this.startedAt = null;
      }
      this.cachedSnapshot = this.getState(now);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Synchronize store silently from Android Quick Tile / Widget state without wiping native end_time.
   */
  public syncFromExternalNative = (params: {
    running: boolean;
    mode?: FocusMode;
    durationMs: number;
    remainingMs: number;
    now?: number;
  }): FocusTimerSnapshot => {
    const now = params.now ?? Date.now();
    const totalSecs = Math.max(10, Math.round(params.durationMs / 1000));
    const remMs = Math.max(0, Math.min(totalSecs * 1000, params.remainingMs));

    if (params.mode === 'focus' || params.mode === 'shortBreak' || params.mode === 'longBreak') {
      this.mode = params.mode;
    }
    this.durationSeconds = totalSecs;
    this.customDurations[this.mode] = totalSecs;

    if (params.running && remMs > 0) {
      this.accumulatedMs = Math.max(0, totalSecs * 1000 - remMs);
      this.startedAt = now;
      this.status = 'running';
      this.startTicker();
      scheduleTimerNotification(Math.ceil(remMs / 1000), this.mode);
    } else if (!params.running && this.status === 'running') {
      if (remMs <= 0 || remMs >= totalSecs * 1000) {
        this.status = 'idle';
        this.accumulatedMs = 0;
        this.startedAt = null;
      } else {
        this.status = 'paused';
        this.accumulatedMs = Math.max(0, totalSecs * 1000 - remMs);
        this.startedAt = null;
      }
      cancelTimerNotification();
      this.stopTicker();
    } else if (!params.running && remMs > 0 && remMs < totalSecs * 1000) {
      this.status = 'paused';
      this.accumulatedMs = Math.max(0, totalSecs * 1000 - remMs);
      this.startedAt = null;
    } else {
      this.status = 'idle';
      this.accumulatedMs = 0;
      this.startedAt = null;
    }

    const snap = this.getState(now);
    this.saveToStorage();
    this.emitLockTransition(this.status === 'running' && this.mode === 'focus', snap);
    this.notify();
    return snap;
  };

  public getDurationForMode(mode: FocusMode): number {
    switch (mode) {
      case 'shortBreak':
        return this.config.shortBreakDuration;
      case 'longBreak':
        return this.config.longBreakDuration;
      case 'focus':
      default:
        return this.config.focusDuration;
    }
  }

  public getSnapshot = (): FocusTimerSnapshot => {
    if (!this.cachedSnapshot) {
      this.cachedSnapshot = this.getState();
    }
    return this.cachedSnapshot;
  };

  public getState = (now = Date.now()): FocusTimerSnapshot => {
    const durationMs = this.durationSeconds * 1000;
    const calc = calculateDriftFreeTimer({
      startedAt: this.startedAt,
      accumulatedMs: this.accumulatedMs,
      durationMs,
      currentTime: now,
      status: this.status,
    });

    return {
      mode: this.mode,
      status: this.status,
      durationSeconds: this.durationSeconds,
      remainingSeconds: calc.remainingSeconds,
      remainingMs: calc.remainingMs,
      progress: calc.progress,
      isCompleted: calc.isCompleted,
      completedSessions: this.completedSessions,
      activeTaskId: this.activeTaskId,
      isMuted: this.isMuted,
      formattedTime: formatTimeRemaining(calc.remainingSeconds),
    };
  };

  private startTicker() {
    if (this.intervalId || typeof window === 'undefined') return;
    this.intervalId = setInterval(() => {
      if (this.status !== 'running') {
        this.stopTicker();
        return;
      }
      const nextState = this.getState();
      if (nextState.isCompleted) {
        this.completeSession();
      } else if (
        nextState.remainingSeconds !== this.cachedSnapshot?.remainingSeconds ||
        nextState.status !== this.cachedSnapshot?.status
      ) {
        this.notify();
      }
    }, 200);
  }

  private stopTicker() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  public start = (now = Date.now()): FocusTimerSnapshot => {
    if (this.status === 'running') return this.getState(now);

    if (this.status === 'completed' || this.status === 'idle') {
      this.accumulatedMs = 0;
    }
    this.startedAt = now;
    this.status = 'running';
    this.startTicker();
    const state = this.getState(now);
    scheduleTimerNotification(state.remainingSeconds, this.mode);
    syncNativeTimer(true, state.remainingSeconds, this.durationSeconds, undefined, this.mode);
    this.emitLockTransition(this.mode === 'focus', state);
    this.notify();
    return state;
  };

  public pause = (now = Date.now()): FocusTimerSnapshot => {
    if (this.status !== 'running') return this.getState(now);

    if (this.startedAt) {
      this.accumulatedMs += Math.max(0, now - this.startedAt);
      this.startedAt = null;
    }
    this.status = 'paused';
    cancelTimerNotification();
    this.stopTicker();
    const state = this.getState(now);
    syncNativeTimer(false, state.remainingSeconds, this.durationSeconds, undefined, this.mode);
    this.emitLockTransition(false, state);
    this.notify();
    return state;
  };

  public resume = (now = Date.now()): FocusTimerSnapshot => {
    return this.start(now);
  };

  public reset = (now = Date.now()): FocusTimerSnapshot => {
    cancelTimerNotification();
    this.status = 'idle';
    this.accumulatedMs = 0;
    this.startedAt = null;
    this.durationSeconds = this.customDurations[this.mode] ?? this.getDurationForMode(this.mode);
    this.stopTicker();
    syncNativeTimer(false, this.durationSeconds, this.durationSeconds, undefined, this.mode);
    const state = this.getState(now);
    this.emitLockTransition(false, state);
    this.notify();
    return state;
  };

  public switchMode = (newMode: FocusMode, now = Date.now()): FocusTimerSnapshot => {
    cancelTimerNotification();
    if (this.mode === newMode && this.status === 'idle') return this.getState(now);
    this.mode = newMode;
    this.status = 'idle';
    this.accumulatedMs = 0;
    this.startedAt = null;
    this.durationSeconds = this.customDurations[newMode] ?? this.getDurationForMode(newMode);
    this.stopTicker();
    syncNativeTimer(false, this.durationSeconds, this.durationSeconds, undefined, newMode);
    const state = this.getState(now);
    this.emitLockTransition(false, state);
    this.notify();
    return state;
  };

  public setCustomDuration = (seconds: number, now = Date.now()): FocusTimerSnapshot => {
    cancelTimerNotification();
    const validatedSeconds = Math.max(10, seconds);
    this.customDurations[this.mode] = validatedSeconds;
    this.status = 'idle';
    this.accumulatedMs = 0;
    this.startedAt = null;
    this.durationSeconds = validatedSeconds;
    this.stopTicker();
    syncNativeTimer(false, validatedSeconds, validatedSeconds, undefined, this.mode);
    const state = this.getState(now);
    this.emitLockTransition(false, state);
    this.notify();
    return state;
  };

  public setFocusLockHooks = (hooks: FocusShieldLockHooks) => {
    this.focusLockHooks = hooks;
  };

  private emitLockTransition(active: boolean, state: FocusTimerSnapshot) {
    const payload: FocusLockTransition = {
      active,
      mode: state.mode,
      status: state.status,
      remainingMs: state.remainingMs,
      durationMs: state.durationSeconds * 1000,
    };
    try {
      if (active) {
        this.focusLockHooks.startFocusLock?.(payload);
      } else {
        this.focusLockHooks.stopFocusLock?.(payload);
      }
    } catch {
      // Isolate hook errors
    }
  }

  public bindTask = (taskId: string | null) => {
    this.activeTaskId = taskId || null;
    this.notify();
    return this.getState();
  };

  public unbindTask = () => {
    this.activeTaskId = null;
    this.notify();
    return this.getState();
  };

  public setMuted = (muted: boolean) => {
    this.isMuted = Boolean(muted);
    this.notify();
    return this.getState();
  };

  public toggleMute = () => {
    this.isMuted = !this.isMuted;
    this.notify();
    return this.getState();
  };

  public getNextRecommendedMode = (): FocusMode => {
    if (this.mode === 'focus') {
      if (this.completedSessions > 0 && this.completedSessions % this.config.sessionsBeforeLongBreak === 0) {
        return 'longBreak';
      }
      return 'shortBreak';
    }
    return 'focus';
  };

  public skip = (now = Date.now()): FocusTimerSnapshot => {
    const nextMode = this.getNextRecommendedMode();
    this.switchMode(nextMode, now);
    return this.getState(now);
  };

  public tick = (now = Date.now()): FocusTimerSnapshot => {
    if (this.status !== 'running') return this.getState(now);

    const state = this.getState(now);
    if (state.isCompleted) {
      this.status = 'completed';
      this.startedAt = null;
      this.accumulatedMs = this.durationSeconds * 1000;
      cancelTimerNotification();
      this.stopTicker();
      syncNativeTimer(false, 0, this.durationSeconds, undefined, this.mode);
      const finishedState = this.getState(now);
      this.emitLockTransition(false, finishedState);

      const completedRecord = {
        mode: this.mode,
        completedAt: now,
        taskId: this.activeTaskId,
        sessionNumber: this.completedSessions + (this.mode === 'focus' ? 1 : 0),
      };
      this.completionHistory.push(completedRecord);

      if (this.mode === 'focus') {
        this.completedSessions += 1;
      }

      this.notify('sessionCompleted', completedRecord);
      return this.getState(now);
    }

    return state;
  };

  public completeSession = (now = Date.now()) => {
    this.tick(now);
  };

  public subscribe = (listener: (snapshot: FocusTimerSnapshot, event?: string, payload?: any) => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private notify(event?: string, payload?: any) {
    this.cachedSnapshot = this.getState();
    this.saveToStorage();
    const snapshot = this.cachedSnapshot;
    this.listeners.forEach((listener) => {
      try {
        listener(snapshot, event, payload);
      } catch {
        // Safe listener failure isolation
      }
    });
  }
}

export const PomodoroStateMachine = FocusTimerStore;

export const focusTimerStore = new FocusTimerStore({}, true);
