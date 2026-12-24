import type { FocusSessionRecord, ShieldBlockEvent } from '../types';
import { formatLocalDate } from './date';

export interface FocusDailyPoint {
  dateStr: string;
  label: string;
  dayNum: string;
  fullDate: string;
  minutes: number;
  seconds: number;
  sessions: number;
  blocks: number;
}

export interface ShieldedAppStat {
  appId: string;
  appLabel: string;
  blockCount: number;
  sharePct: number;
  lastBlockedAt: number;
}

export interface FocusTaskStat {
  taskKey: string;
  taskTitle: string;
  minutes: number;
  seconds: number;
  sessions: number;
}

export interface FocusAnalyticsResult {
  rangeDays: number;
  totalFocusSeconds: number;
  totalFocusMinutes: number;
  totalFocusHours: string;
  totalBreakMinutes: number;
  completedSessions: number;
  stoppedSessions: number;
  completionRatePct: number;
  avgSessionMinutes: number;
  longestSessionMinutes: number;
  dailyAvgMinutes: number;
  activeFocusDays: number;
  focusStreakDays: number;
  armedSessionsCount: number;
  totalShieldBlocks: number;
  uniqueAppsBlocked: number;
  peakWindow: string;
  dailySeries: FocusDailyPoint[];
  shieldedAppsBreakdown: ShieldedAppStat[];
  topBoundTasks: FocusTaskStat[];
  recentSessions: FocusSessionRecord[];
}

export function formatFocusDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe === 0) return '0m';
  if (safe < 60) return `${safe}s`;
  const totalMins = Math.round(safe / 60);
  if (totalMins < 60) return `${totalMins}m`;
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

export function formatRelativeEventTime(timestamp: number, now = Date.now()): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatReadableAppName(rawIdOrLabel: string): string {
  const trimmed = (rawIdOrLabel || '').trim();
  if (!trimmed) return 'App';
  const withoutExe = trimmed.replace(/\.exe$/i, '');
  // Convert Android package IDs like "com.instagram.android" -> "Instagram" when label wasn't resolved
  if (/^[a-z0-9_]+\.[a-z0-9_.]+$/i.test(withoutExe)) {
    const parts = withoutExe.split('.').filter(Boolean);
    const ignore = new Set(['com', 'org', 'net', 'io', 'app', 'android', 'mobile', 'client', 'lite']);
    const meaningful = parts.filter((p) => !ignore.has(p.toLowerCase()));
    const token = meaningful[meaningful.length - 1] || parts[parts.length - 1] || withoutExe;
    return token.charAt(0).toUpperCase() + token.slice(1);
  }
  return withoutExe.length === 1 ? withoutExe.toUpperCase() : withoutExe;
}

export function computeFocusAnalytics(params: {
  sessions: FocusSessionRecord[];
  shieldEvents: ShieldBlockEvent[];
  rangeDays: number;
  now?: Date;
}): FocusAnalyticsResult {
  const { sessions, shieldEvents, rangeDays, now = new Date() } = params;
  const safeRange = Math.max(1, Math.floor(rangeDays));

  const dailySeries: FocusDailyPoint[] = [];
  const bucketMap = new Map<string, FocusDailyPoint>();
  for (let i = safeRange - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const dateStr = formatLocalDate(d);
    const bucket: FocusDailyPoint = {
      dateStr,
      label: d.toLocaleDateString(undefined, { weekday: 'short' }),
      dayNum: String(d.getDate()),
      fullDate: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      minutes: 0,
      seconds: 0,
      sessions: 0,
      blocks: 0,
    };
    dailySeries.push(bucket);
    bucketMap.set(dateStr, bucket);
  }

  let totalFocusSeconds = 0;
  let totalBreakSeconds = 0;
  let completedSessions = 0;
  let stoppedSessions = 0;
  let longestSessionSeconds = 0;
  let armedSessionsCount = 0;

  const windowBuckets: Record<string, number> = {
    '6 AM to 12 PM': 0,
    '12 PM to 5 PM': 0,
    '5 PM to 9 PM': 0,
    '9 PM to 6 AM': 0,
  };

  const taskMap = new Map<string, FocusTaskStat>();
  const completedDateSet = new Set<string>();
  const inRangeSessions: FocusSessionRecord[] = [];

  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    if (!s || !s.date) continue;
    if (s.mode === 'focus' && s.status === 'completed') {
      completedDateSet.add(s.date);
    }

    const bucket = bucketMap.get(s.date);
    if (!bucket) continue;

    inRangeSessions.push(s);
    const dur = Math.max(0, Number(s.durationSeconds) || 0);

    if (s.mode !== 'focus') {
      totalBreakSeconds += dur;
      continue;
    }

    totalFocusSeconds += dur;
    bucket.seconds += dur;
    if (dur > longestSessionSeconds) longestSessionSeconds = dur;
    if (s.shieldActive) armedSessionsCount += 1;

    if (s.status === 'completed') {
      completedSessions += 1;
      bucket.sessions += 1;
    } else if (s.status === 'stopped') {
      stoppedSessions += 1;
    }

    const refTs = s.startedAt || s.endedAt;
    if (refTs && Number.isFinite(refTs)) {
      const hour = new Date(refTs).getHours();
      if (hour >= 6 && hour < 12) windowBuckets['6 AM to 12 PM'] += dur;
      else if (hour >= 12 && hour < 17) windowBuckets['12 PM to 5 PM'] += dur;
      else if (hour >= 17 && hour < 21) windowBuckets['5 PM to 9 PM'] += dur;
      else windowBuckets['9 PM to 6 AM'] += dur;
    }

    const title = (s.taskTitle || '').trim();
    if (title) {
      const key = s.taskId || title.toLowerCase();
      const existing = taskMap.get(key);
      if (existing) {
        existing.seconds += dur;
        if (s.status === 'completed') existing.sessions += 1;
      } else {
        taskMap.set(key, {
          taskKey: key,
          taskTitle: title,
          minutes: 0,
          seconds: dur,
          sessions: s.status === 'completed' ? 1 : 0,
        });
      }
    }
  }

  let activeFocusDays = 0;
  for (let i = 0; i < dailySeries.length; i++) {
    const b = dailySeries[i];
    b.minutes = Math.round(b.seconds / 60);
    if (b.seconds > 0) activeFocusDays += 1;
  }

  // Consecutive focus days ending today (or yesterday if today not finished yet)
  let focusStreakDays = 0;
  const checkDate = new Date(now);
  if (!completedDateSet.has(formatLocalDate(checkDate))) {
    checkDate.setDate(checkDate.getDate() - 1);
  }
  while (completedDateSet.has(formatLocalDate(checkDate))) {
    focusStreakDays += 1;
    checkDate.setDate(checkDate.getDate() - 1);
  }

  // Paused/blocked apps aggregation within rangeDays
  let totalShieldBlocks = 0;
  const appMap = new Map<string, { appId: string; appLabel: string; blockCount: number; lastBlockedAt: number }>();
  for (let i = 0; i < shieldEvents.length; i++) {
    const ev = shieldEvents[i];
    if (!ev || !ev.date) continue;
    const bucket = bucketMap.get(ev.date);
    if (!bucket) continue;

    bucket.blocks += 1;
    totalShieldBlocks += 1;
    const appId = (ev.appId || ev.appLabel || 'app').trim();
    const normKey = appId.toLowerCase();
    const label = formatReadableAppName(ev.appLabel || appId);
    const existing = appMap.get(normKey);
    if (existing) {
      existing.blockCount += 1;
      if (ev.timestamp > existing.lastBlockedAt) {
        existing.lastBlockedAt = ev.timestamp;
        if (label && label !== appId) existing.appLabel = label;
      }
    } else {
      appMap.set(normKey, {
        appId,
        appLabel: label,
        blockCount: 1,
        lastBlockedAt: ev.timestamp || 0,
      });
    }
  }

  const shieldedAppsBreakdown: ShieldedAppStat[] = Array.from(appMap.values())
    .sort((a, b) => b.blockCount - a.blockCount || b.lastBlockedAt - a.lastBlockedAt)
    .map((entry) => ({
      ...entry,
      sharePct: totalShieldBlocks > 0 ? Math.round((entry.blockCount / totalShieldBlocks) * 100) : 0,
    }));

  const topBoundTasks: FocusTaskStat[] = Array.from(taskMap.values())
    .map((t) => ({ ...t, minutes: Math.max(1, Math.round(t.seconds / 60)) }))
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, 5);

  const sortedWindows = Object.entries(windowBuckets).sort((a, b) => b[1] - a[1]);
  const peakWindow = sortedWindows[0]?.[1] > 0 ? sortedWindows[0][0] : 'No sessions yet';

  const totalAttempts = completedSessions + stoppedSessions;
  const totalFocusMinutes = Math.round(totalFocusSeconds / 60);
  const avgSessionMinutes =
    completedSessions > 0
      ? Math.round(totalFocusMinutes / completedSessions)
      : totalAttempts > 0
      ? Math.round(totalFocusMinutes / totalAttempts)
      : 0;

  const recentSessions = [...inRangeSessions]
    .sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0))
    .slice(0, 8);

  return {
    rangeDays: safeRange,
    totalFocusSeconds,
    totalFocusMinutes,
    totalFocusHours: (totalFocusSeconds / 3600).toFixed(1),
    totalBreakMinutes: Math.round(totalBreakSeconds / 60),
    completedSessions,
    stoppedSessions,
    completionRatePct: totalAttempts > 0 ? Math.round((completedSessions / totalAttempts) * 100) : 0,
    avgSessionMinutes,
    longestSessionMinutes: Math.round(longestSessionSeconds / 60),
    dailyAvgMinutes: activeFocusDays > 0 ? Math.round(totalFocusMinutes / activeFocusDays) : 0,
    activeFocusDays,
    focusStreakDays,
    armedSessionsCount,
    totalShieldBlocks,
    uniqueAppsBlocked: shieldedAppsBreakdown.length,
    peakWindow,
    dailySeries,
    shieldedAppsBreakdown,
    topBoundTasks,
    recentSessions,
  };
}
