/**
 * Focus Shield — Pure cross-platform state evaluation, safety allowlist & timer synchronization helpers.
 * Keeps Android App Blocker, Quick Settings Tile, and Desktop System Tray Watchdog strictly safe and synced.
 */

import type { FocusMode, FocusTimerStatus } from './focusTimer';

export const DEFAULT_SYSTEM_ALLOWLIST: readonly string[] = [
  // Never lock Taskify itself
  'com.taskify.app',
  'taskify',
  'taskify.exe',
  'electron',
  'electron.exe',
  // Critical Android OS / Emergency / Dialer / Settings / System UI
  'com.android.settings',
  'com.android.dialer',
  'com.google.android.dialer',
  'com.samsung.android.dialer',
  'com.oneplus.dialer',
  'com.miui.contacts',
  'com.android.contacts',
  'com.android.phone',
  'com.android.server.telecom',
  'com.android.systemui',
  'com.android.emergency',
  'com.android.permissioncontroller',
  'com.google.android.permissioncontroller',
  'com.samsung.android.permissioncontroller',
  'com.android.packageinstaller',
  'com.google.android.packageinstaller',
  // Critical Windows / macOS / Linux desktop shells
  'explorer',
  'explorer.exe',
  'taskmgr',
  'taskmgr.exe',
  'searchhost',
  'searchhost.exe',
  'shellexperiencehost',
  'shellexperiencehost.exe',
  'startmenuexperiencehost',
  'startmenuexperiencehost.exe',
  'lockapp',
  'lockapp.exe',
  'dwm',
  'dwm.exe',
  'finder',
  'system settings',
  'system preferences',
  'loginwindow',
];

const ALLOWLIST_SET = new Set(DEFAULT_SYSTEM_ALLOWLIST.map((item) => item.toLowerCase()));

/**
 * Strips whitespace, normalizes, and verifies whether a package or desktop process name
 * is system-critical and MUST NEVER be blocked.
 */
export function isProtectedSystemTarget(identifier: string | null | undefined): boolean {
  if (!identifier || typeof identifier !== 'string') return true;
  const trimmed = identifier.trim().toLowerCase();
  if (!trimmed) return true;
  if (ALLOWLIST_SET.has(trimmed)) return true;

  const baseName = trimmed.endsWith('.exe') ? trimmed.slice(0, -4) : trimmed;
  if (ALLOWLIST_SET.has(baseName) || ALLOWLIST_SET.has(`${baseName}.exe`)) return true;

  if (trimmed.includes('incallui') || trimmed.includes('emergency') || trimmed.includes('telecom')) {
    return true;
  }

  return false;
}

/**
 * Deduplicates blocked targets and strips any protected OS/dialer/Taskify identifiers.
 */
export function sanitizeBlockedApps(apps: readonly string[] | null | undefined): string[] {
  if (!Array.isArray(apps)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];

  for (const raw of apps) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (isProtectedSystemTarget(trimmed)) continue;
    const dedupeKey = trimmed.toLowerCase();
    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      clean.push(trimmed);
    }
  }

  return clean;
}

export interface FocusShieldEvaluationInput {
  status: FocusTimerStatus;
  mode: FocusMode;
  enabled?: boolean;
  blockedApps?: readonly string[];
  remainingMs: number;
  nowMs?: number;
  timerEndTimeMs?: number | null;
}

/**
 * Pure single-source-of-truth check:
 * Focus Shield locks distracting apps ONLY while status === 'running' AND mode === 'focus'
 * AND shield is enabled AND at least 1 non-system target is selected AND time remaining > 0.
 * Short Break, Long Break, Paused, Idle, Completed, or expired timestamps ALWAYS unlock immediately.
 */
export function shouldFocusShieldBeLocked({
  status,
  mode,
  enabled = false,
  blockedApps = [],
  remainingMs,
  nowMs,
  timerEndTimeMs,
}: FocusShieldEvaluationInput): boolean {
  if (!enabled) return false;
  if (status !== 'running') return false;
  if (mode !== 'focus') return false;
  if (typeof remainingMs !== 'number' || Number.isNaN(remainingMs) || remainingMs <= 0) {
    return false;
  }
  if (
    typeof timerEndTimeMs === 'number' &&
    typeof nowMs === 'number' &&
    timerEndTimeMs > 0 &&
    nowMs >= timerEndTimeMs
  ) {
    return false;
  }
  return sanitizeBlockedApps(blockedApps).length > 0;
}

/**
 * Formats quick settings tile / tray subtitle text consistently across platforms.
 */
export function formatFocusShieldSubtitle(
  isLocked: boolean,
  remainingMs: number,
  blockedCount: number
): string {
  if (!isLocked) {
    if (blockedCount > 0) {
      return `Off • ${blockedCount} app${blockedCount === 1 ? '' : 's'} queued`;
    }
    return 'Off • Tap to focus';
  }
  const mins = Math.max(1, Math.ceil(remainingMs / 60000));
  return `${mins}m left • ${blockedCount} app${blockedCount === 1 ? '' : 's'}`;
}

export interface FocusLockTransition {
  active: boolean;
  mode: FocusMode;
  status: FocusTimerStatus;
  remainingMs: number;
  durationMs: number;
}

export interface FocusShieldStatePayload {
  active: boolean;
  enabled: boolean;
  strictMode: boolean;
  tileAutoStartTimer: boolean;
  blockedApps: string[];
  remainingMs: number;
  durationMs: number;
  boundTaskTitle?: string | null;
}
