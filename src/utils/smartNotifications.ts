/**
 * Local-First Personalized Notification Engine
 *
 * Adapts nudge frequency and timing to each user's actual on-device app visits
 * (24-hour histogram in localStorage, zero servers/tracking) and supports 4 tone
 * archetypes inspired by modern productivity & habit apps:
 * - executive (Direct, Todoist/Superhuman style)
 * - coach     (Calm & supportive, Headspace/Fabulous style)
 * - playful   (Streak-friendly humor, Duolingo style)
 * - explorer  (Momentum & insight, Notion style)
 */

import type { Habit, HabitLog, NotificationStyle, Task } from '../types';
import { getNowInTimeZone } from './daypartGreetings';

export const VISIT_HISTOGRAM_KEY = 'taskify_visit_profile_v1';

export const NOTIFICATION_STYLE_OPTIONS: ReadonlyArray<{
  value: NotificationStyle;
  label: string;
}> = [
  { value: 'executive', label: 'Direct' },
  { value: 'coach', label: 'Calm' },
  { value: 'playful', label: 'Playful' },
  { value: 'explorer', label: 'Insight' },
];

export type SmartNotificationKind =
  | 'peak_visit_nudge'
  | 'streak_saver'
  | 'overdue_rescue'
  | 'comeback_nudge'
  | 'budget_guard'
  | 'milestone';

export interface VisitProfile {
  hourlyVisits: number[]; // length 24, local hours 0..23
  recentVisitDates: Record<string, number>; // YYYY-MM-DD -> count (capped to 14 days)
  lastVisitAt: number;
  totalVisits: number;
}

export interface SmartNotificationContext {
  userName?: string;
  style?: NotificationStyle;
  tasks: Task[];
  habits: Habit[];
  habitLogs: HabitLog[];
  todayStr: string;
  localHour: number;
  streakCount?: number;
  overdueCount?: number;
  topTaskTitle?: string;
  safeToSpendRemaining?: number;
  currencySymbol?: string;
  lastVisitAt?: number;
  nowMs?: number;
  seed?: number;
}

export interface SmartNotificationCopy {
  kind: SmartNotificationKind;
  title: string;
  body: string;
}

export function createEmptyVisitProfile(): VisitProfile {
  return {
    hourlyVisits: new Array<number>(24).fill(0),
    recentVisitDates: {},
    lastVisitAt: 0,
    totalVisits: 0,
  };
}

export function loadVisitProfile(): VisitProfile {
  if (typeof localStorage === 'undefined') return createEmptyVisitProfile();
  try {
    const raw = JSON.parse(localStorage.getItem(VISIT_HISTOGRAM_KEY) || 'null');
    if (!raw || !Array.isArray(raw.hourlyVisits) || raw.hourlyVisits.length !== 24) {
      return createEmptyVisitProfile();
    }
    return {
      hourlyVisits: raw.hourlyVisits.map((n: unknown) => (typeof n === 'number' && n >= 0 ? n : 0)),
      recentVisitDates: raw.recentVisitDates && typeof raw.recentVisitDates === 'object' ? raw.recentVisitDates : {},
      lastVisitAt: typeof raw.lastVisitAt === 'number' ? raw.lastVisitAt : 0,
      totalVisits: typeof raw.totalVisits === 'number' ? raw.totalVisits : 0,
    };
  } catch {
    return createEmptyVisitProfile();
  }
}

export function recordAppVisit(preferredTimeZone?: string, now: Date = new Date()): VisitProfile {
  const profile = loadVisitProfile();
  const zoned = getNowInTimeZone(preferredTimeZone, now);

  profile.hourlyVisits[zoned.hour] = (profile.hourlyVisits[zoned.hour] || 0) + 1;
  profile.recentVisitDates[zoned.dateKey] = (profile.recentVisitDates[zoned.dateKey] || 0) + 1;
  profile.lastVisitAt = now.getTime();
  profile.totalVisits += 1;

  // Keep only the most recent 14 days so visit frequency reflects current habits
  const keys = Object.keys(profile.recentVisitDates).sort();
  while (keys.length > 14) {
    const oldest = keys.shift();
    if (oldest) delete profile.recentVisitDates[oldest];
  }

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(VISIT_HISTOGRAM_KEY, JSON.stringify(profile));
    } catch {}
  }
  return profile;
}

export function getAverageDailyVisits(profile: VisitProfile): number {
  const counts = Object.values(profile.recentVisitDates);
  if (counts.length === 0) return 0;
  const total = counts.reduce((sum, n) => sum + n, 0);
  return total / counts.length;
}

/**
 * Quiet hours guard: suppress non-explicit smart nudges between 21:30 and 07:30 local time.
 */
export function isQuietHour(hour: number, minute: number = 0): boolean {
  const mins = hour * 60 + minute;
  return mins >= 21 * 60 + 30 || mins < 7 * 60 + 30;
}

/**
 * Adaptive daily nudge cap scales with how frequently the user visits Taskify:
 * - Light (<2 visits/day avg): 1 extra nudge/day
 * - Regular (2–5 visits/day avg): 2 extra nudges/day
 * - Frequent (6+ visits/day avg): 3 extra nudges/day
 */
export function getAdaptiveDailyNudgeCap(profile: VisitProfile): number {
  const avg = getAverageDailyVisits(profile);
  if (avg >= 6) return 3;
  if (avg >= 2) return 2;
  return 1;
}

/**
 * Returns optimal HH:MM smart nudge slots aligned to the user's most frequent
 * non-quiet visit hours (at least 2 hours apart, avoiding morning/evening briefings).
 */
export function getPeakVisitNudgeTimes(
  profile: VisitProfile,
  avoidTimes: string[] = ['09:30', '20:00']
): string[] {
  const cap = getAdaptiveDailyNudgeCap(profile);
  const avoidMinutes = avoidTimes
    .map((t) => {
      const [h, m] = t.split(':').map((v) => parseInt(v, 10));
      return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : -999;
    })
    .filter((v) => v >= 0);

  const ranked = profile.hourlyVisits
    .map((count, hour) => ({ hour, count }))
    .filter(({ hour, count }) => count > 0 && !isQuietHour(hour, 15))
    .sort((a, b) => b.count - a.count || a.hour - b.hour);

  const chosenHours: number[] = [];
  for (const item of ranked) {
    if (chosenHours.length >= cap) break;
    const mins = item.hour * 60 + 15;
    const tooCloseToBriefing = avoidMinutes.some((am) => Math.abs(am - mins) < 75);
    const tooCloseToOther = chosenHours.some((h) => Math.abs(h - item.hour) < 2);
    if (!tooCloseToBriefing && !tooCloseToOther) {
      chosenHours.push(item.hour);
    }
  }

  // Sensible daytime fallbacks before enough visit history accumulates
  const defaults = [13, 16, 11];
  for (const h of defaults) {
    if (chosenHours.length >= cap) break;
    const mins = h * 60 + 15;
    if (
      !avoidMinutes.some((am) => Math.abs(am - mins) < 75) &&
      !chosenHours.some((ch) => Math.abs(ch - h) < 2)
    ) {
      chosenHours.push(h);
    }
  }

  return chosenHours
    .sort((a, b) => a - b)
    .map((h) => `${String(h).padStart(2, '0')}:15`);
}

export function formatPeakSummary(times: string[]): string {
  if (!times.length) return 'Learns from visits';
  return times
    .map((t) => {
      const h = parseInt(t.split(':')[0], 10);
      const ampm = h >= 12 ? 'PM' : 'AM';
      return `${h % 12 || 12} ${ampm}`;
    })
    .join(' · ');
}

function pick<T>(arr: readonly T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

export function generateSmartNotification(ctx: SmartNotificationContext): SmartNotificationCopy | null {
  const style: NotificationStyle = ctx.style || 'executive';
  const name = ctx.userName?.trim() || 'there';
  const seed = ctx.seed ?? ctx.localHour + ctx.tasks.length * 3 + ctx.habits.length * 7;

  const pendingTodayTasks = ctx.tasks.filter((t) => t.status !== 'completed' && t.dueDate === ctx.todayStr);
  const overdueTasks = ctx.tasks.filter((t) => t.status !== 'completed' && t.dueDate && t.dueDate < ctx.todayStr);
  const pendingHabits = ctx.habits.filter((h) => {
    const log = ctx.habitLogs.find((l) => l.habitId === h.id && l.date === ctx.todayStr);
    return !(log?.completed || (log && log.currentCount >= h.targetCount));
  });
  const completedCount =
    ctx.tasks.filter((t) => t.status === 'completed' && t.dueDate === ctx.todayStr).length +
    Math.max(0, ctx.habits.length - pendingHabits.length);

  const overdueCount = ctx.overdueCount ?? overdueTasks.length;
  const streakCount = ctx.streakCount ?? 0;
  const topTask = ctx.topTaskTitle || pendingTodayTasks[0]?.title || overdueTasks[0]?.title;
  const topHabit = pendingHabits[0]?.name;
  const hoursAway =
    ctx.lastVisitAt && (ctx.nowMs ?? Date.now()) > ctx.lastVisitAt
      ? ((ctx.nowMs ?? Date.now()) - ctx.lastVisitAt) / 3_600_000
      : 0;

  // Priority 1: Comeback nudge (inactive 24h+)
  if (hoursAway >= 24 && (pendingTodayTasks.length > 0 || pendingHabits.length > 0 || overdueCount > 0)) {
    const byStyle: Record<NotificationStyle, SmartNotificationCopy> = {
      executive: {
        kind: 'comeback_nudge',
        title: `Quick reset, ${name}`,
        body: `${pendingTodayTasks.length + overdueCount} open. Start with one.`,
      },
      coach: {
        kind: 'comeback_nudge',
        title: 'Fresh start today',
        body: 'No catch-up needed. Pick one small 2-minute win.',
      },
      playful: {
        kind: 'comeback_nudge',
        title: 'Your list missed you',
        body: 'Even a tiny check-off counts. Ready for a comeback?',
      },
      explorer: {
        kind: 'comeback_nudge',
        title: 'Restart the loop',
        body: topTask ? `One quick step on "${topTask}" rebuilds rhythm.` : 'One small check-in restarts momentum.',
      },
    };
    return byStyle[style];
  }

  // Priority 2: Low / exceeded safe-to-spend budget guard
  if (typeof ctx.safeToSpendRemaining === 'number' && ctx.safeToSpendRemaining <= 0) {
    const sym = ctx.currencySymbol || '$';
    const byStyle: Record<NotificationStyle, SmartNotificationCopy> = {
      executive: {
        kind: 'budget_guard',
        title: 'Daily budget reached',
        body: `${sym}0 safe-to-spend left today.`,
      },
      coach: {
        kind: 'budget_guard',
        title: 'Budget check-in',
        body: 'Today’s spending limit is met. Tomorrow resets fresh.',
      },
      playful: {
        kind: 'budget_guard',
        title: 'Wallet on cooldown',
        body: 'Safe-to-spend hit zero today. Keep the card tucked away.',
      },
      explorer: {
        kind: 'budget_guard',
        title: 'Spend velocity alert',
        body: 'Pausing extra spend today protects your monthly goal.',
      },
    };
    return byStyle[style];
  }

  // Priority 3: Streak saver (evening + active streak >= 2 + pending habit)
  if (ctx.localHour >= 17 && streakCount >= 2 && pendingHabits.length > 0) {
    const hName = topHabit || 'your habit';
    const byStyle: Record<NotificationStyle, SmartNotificationCopy> = {
      executive: {
        kind: 'streak_saver',
        title: `${streakCount}-day streak open`,
        body: `Finish ${hName} before midnight.`,
      },
      coach: {
        kind: 'streak_saver',
        title: `Protect ${streakCount} steady days`,
        body: `Just a light check-in on ${hName} keeps it alive.`,
      },
      playful: {
        kind: 'streak_saver',
        title: `Don’t ghost your ${streakCount}-day streak`,
        body: `${hName} takes minutes. Future you says thanks.`,
      },
      explorer: {
        kind: 'streak_saver',
        title: `Day ${streakCount} milestone`,
        body: `Checking off ${hName} locks in another consecutive win.`,
      },
    };
    return byStyle[style];
  }

  // Priority 4: Overdue rescue
  if (overdueCount > 0) {
    const first = overdueTasks[0]?.title || topTask;
    const byStyle: Record<NotificationStyle, SmartNotificationCopy> = {
      executive: {
        kind: 'overdue_rescue',
        title: `${overdueCount} overdue`,
        body: first ? `Next: "${first}". Finish or reschedule.` : 'Review and reschedule.',
      },
      coach: {
        kind: 'overdue_rescue',
        title: 'Carryover check-in',
        body: first ? `Still want "${first}" on today? Ok to move it.` : 'Lighten your list by moving old items.',
      },
      playful: {
        kind: 'overdue_rescue',
        title: `${overdueCount} task${overdueCount === 1 ? '' : 's'} still hanging around`,
        body: first ? `Give "${first}" closure—done or tomorrow.` : 'Clear the backlog in 30 seconds.',
      },
      explorer: {
        kind: 'overdue_rescue',
        title: 'Unblock your week',
        body: first ? `Rescheduling or finishing "${first}" frees mental space.` : 'Tidy overdue items to sharpen focus.',
      },
    };
    return byStyle[style];
  }

  // Priority 5: Milestone celebration when user completed 3+ items today
  if (completedCount >= 3 && pendingTodayTasks.length === 0 && pendingHabits.length === 0) {
    const byStyle: Record<NotificationStyle, SmartNotificationCopy> = {
      executive: {
        kind: 'milestone',
        title: 'All clear today',
        body: `${completedCount} items completed.`,
      },
      coach: {
        kind: 'milestone',
        title: 'Strong finish',
        body: `${completedCount} done today. Take the rest guilt-free.`,
      },
      playful: {
        kind: 'milestone',
        title: 'Clean sweep',
        body: `${completedCount} wins today. You earned a break.`,
      },
      explorer: {
        kind: 'milestone',
        title: 'Momentum logged',
        body: `${completedCount} items closed. Your streak data looks sharp.`,
      },
    };
    return byStyle[style];
  }

  // Priority 6: Peak-visit contextual nudge (when open work remains)
  if (pendingTodayTasks.length === 0 && pendingHabits.length === 0) {
    return null;
  }

  const count = pendingTodayTasks.length + pendingHabits.length;
  const targetLabel = topTask ? `"${topTask}"` : topHabit || 'your next item';

  const pools: Record<NotificationStyle, SmartNotificationCopy[]> = {
    executive: [
      { kind: 'peak_visit_nudge', title: `${count} left today`, body: `Top priority: ${targetLabel}.` },
      { kind: 'peak_visit_nudge', title: 'Focus window', body: `25 minutes on ${targetLabel}?` },
    ],
    coach: [
      { kind: 'peak_visit_nudge', title: 'Gentle check-in', body: `Pick ${targetLabel} whenever you’re ready.` },
      { kind: 'peak_visit_nudge', title: 'One thing at a time', body: `${count} left today—start with ${targetLabel}.` },
    ],
    playful: [
      { kind: 'peak_visit_nudge', title: 'Quick side quest', body: `${targetLabel} is ready when you are.` },
      { kind: 'peak_visit_nudge', title: 'Knock one out', body: `${count} left—clear ${targetLabel} and flex.` },
    ],
    explorer: [
      { kind: 'peak_visit_nudge', title: 'Your peak hour', body: `Best time to tackle ${targetLabel}.` },
      { kind: 'peak_visit_nudge', title: 'Quick momentum check', body: `Finishing ${targetLabel} cuts today’s queue to ${Math.max(0, count - 1)}.` },
    ],
  };

  return pick(pools[style], seed);
}
