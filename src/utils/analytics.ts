import type { Habit, HabitLog, Task, Transaction } from '../types';
import { computeCurrentStreak, formatLocalDate } from './date';

export type HabitAnalyticsPeriod = 7 | 14 | 30 | 'all';

export interface WeekdayStat {
  label: string;
  dayIndex: number;
  completions: number;
  opportunities: number;
  ratePct: number;
}

export interface HabitAnalyticsResult {
  habitId: string;
  currentStreak: number;
  bestStreak: number;
  totalCompletedDays: number;
  totalUnitsLogged: number;
  windowDays: number;
  periodCompletedDays: number;
  completionRatePct: number;
  lastCompletedDate: string | null;
  bestWeekday: WeekdayStat | null;
  weekdayStats: WeekdayStat[];
  recent7Days: Array<{ dateStr: string; shortLabel: string; completed: boolean }>;
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

function parseLocalMiddayTs(dateStr: string): number {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return NaN;
  const y = Number(parts[0]);
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  return new Date(y, m, d, 12, 0, 0, 0).getTime();
}

/**
 * Single-pass O(L) + O(W) per-habit analytics calculator.
 * Computes streaks, adherence %, weekday rhythm, and 7-day strip cleanly in local time.
 */
export function computeHabitAnalytics(
  habit: Pick<Habit, 'id' | 'createdAt'>,
  habitLogs: HabitLog[],
  todayStr: string,
  period: HabitAnalyticsPeriod = 30,
  frozenDates?: ReadonlySet<string>
): HabitAnalyticsResult {
  const completedDates = new Set<string>();
  let totalUnitsLogged = 0;

  for (let i = 0; i < habitLogs.length; i++) {
    const log = habitLogs[i];
    if (log.habitId !== habit.id) continue;
    if (log.currentCount > 0) {
      totalUnitsLogged += log.currentCount;
    }
    if (log.completed && log.date) {
      completedDates.add(log.date);
    }
  }

  return computeFromCompletedDates(habit.id, habit.createdAt, completedDates, totalUnitsLogged, todayStr, period, frozenDates);
}

/**
 * Single-pass O(L + H * W) batch analytics across all habits (avoids O(H * L) repeated scans).
 */
export function computeAllHabitAnalytics(
  habits: Array<Pick<Habit, 'id' | 'createdAt'>>,
  habitLogs: HabitLog[],
  todayStr: string,
  period: HabitAnalyticsPeriod = 30,
  frozenDates?: ReadonlySet<string>
): Map<string, HabitAnalyticsResult> {
  const completedByHabit = new Map<string, Set<string>>();
  const unitsByHabit = new Map<string, number>();

  for (let i = 0; i < habitLogs.length; i++) {
    const log = habitLogs[i];
    if (log.currentCount > 0) {
      unitsByHabit.set(log.habitId, (unitsByHabit.get(log.habitId) ?? 0) + log.currentCount);
    }
    if (log.completed && log.date) {
      let set = completedByHabit.get(log.habitId);
      if (!set) {
        set = new Set<string>();
        completedByHabit.set(log.habitId, set);
      }
      set.add(log.date);
    }
  }

  const results = new Map<string, HabitAnalyticsResult>();
  for (let i = 0; i < habits.length; i++) {
    const h = habits[i];
    results.set(
      h.id,
      computeFromCompletedDates(
        h.id,
        h.createdAt,
        completedByHabit.get(h.id) ?? new Set<string>(),
        unitsByHabit.get(h.id) ?? 0,
        todayStr,
        period,
        frozenDates
      )
    );
  }
  return results;
}

function computeFromCompletedDates(
  habitId: string,
  createdAt: number | undefined,
  completedDates: Set<string>,
  totalUnitsLogged: number,
  todayStr: string,
  period: HabitAnalyticsPeriod,
  frozenDates?: ReadonlySet<string>
): HabitAnalyticsResult {
  const currentStreak = computeCurrentStreak(completedDates, todayStr, frozenDates);

  // Merge completed and frozen dates so freeze shields bridge gaps in bestStreak without inflating count
  const sortedDates = Array.from(completedDates).sort();
  const timelineSet = new Set<string>(completedDates);
  if (frozenDates) {
    frozenDates.forEach((d) => {
      if (d) timelineSet.add(d);
    });
  }
  const sortedTimeline = Array.from(timelineSet).sort();
  let bestStreak = 0;
  let running = 0;
  let prevTs = NaN;

  for (let i = 0; i < sortedTimeline.length; i++) {
    const dateKey = sortedTimeline[i];
    const ts = parseLocalMiddayTs(dateKey);
    if (!Number.isFinite(ts)) continue;
    const isConsecutive = Number.isFinite(prevTs) && Math.round((ts - prevTs) / 86400000) === 1;
    const isDone = completedDates.has(dateKey);
    if (isConsecutive) {
      if (isDone) running++;
    } else {
      running = isDone ? 1 : 0;
    }
    if (running > bestStreak) bestStreak = running;
    prevTs = ts;
  }

  const lastCompletedDate = sortedDates.length > 0 ? sortedDates[sortedDates.length - 1] : null;

  // Determine window length for adherence & weekday rhythm
  let windowDays: number;
  if (period === 'all') {
    const createdStr =
      createdAt && Number.isFinite(createdAt)
        ? formatLocalDate(new Date(createdAt))
        : todayStr;
    const earliestStr =
      lastCompletedDate && sortedDates[0] < createdStr ? sortedDates[0] : createdStr;
    const startTs = parseLocalMiddayTs(earliestStr);
    const todayTs = parseLocalMiddayTs(todayStr);
    const diffDays =
      Number.isFinite(startTs) && Number.isFinite(todayTs)
        ? Math.max(1, Math.round((todayTs - startTs) / 86400000) + 1)
        : 30;
    windowDays = Math.min(730, Math.max(7, diffDays));
  } else {
    windowDays = period;
  }

  const weekdayCounts = new Array<number>(7).fill(0);
  const weekdayOps = new Array<number>(7).fill(0);
  let periodCompletedDays = 0;

  const baseTodayDate = new Date(`${todayStr}T12:00:00`);
  for (let offset = 0; offset < windowDays; offset++) {
    const d = new Date(baseTodayDate);
    d.setDate(baseTodayDate.getDate() - offset);
    const dStr = formatLocalDate(d);
    const weekdayIdx = (d.getDay() + 6) % 7; // Mon=0 ... Sun=6
    weekdayOps[weekdayIdx] += 1;
    if (completedDates.has(dStr)) {
      periodCompletedDays += 1;
      weekdayCounts[weekdayIdx] += 1;
    }
  }

  const weekdayStats: WeekdayStat[] = WEEKDAY_LABELS.map((label, dayIndex) => {
    const ops = weekdayOps[dayIndex];
    const comps = weekdayCounts[dayIndex];
    return {
      label,
      dayIndex,
      completions: comps,
      opportunities: ops,
      ratePct: ops > 0 ? Math.round((comps / ops) * 100) : 0,
    };
  });

  let bestWeekday: WeekdayStat | null = null;
  for (let i = 0; i < weekdayStats.length; i++) {
    const stat = weekdayStats[i];
    if (stat.completions > 0 && (!bestWeekday || stat.ratePct > bestWeekday.ratePct)) {
      bestWeekday = stat;
    }
  }

  const recent7Days: Array<{ dateStr: string; shortLabel: string; completed: boolean }> = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(baseTodayDate);
    d.setDate(baseTodayDate.getDate() - offset);
    const dStr = formatLocalDate(d);
    recent7Days.push({
      dateStr: dStr,
      shortLabel: d.toLocaleDateString(undefined, { weekday: 'narrow' }),
      completed: completedDates.has(dStr),
    });
  }

  const completionRatePct = Math.min(100, Math.round((periodCompletedDays / Math.max(1, windowDays)) * 100));

  return {
    habitId,
    currentStreak,
    bestStreak,
    totalCompletedDays: completedDates.size,
    totalUnitsLogged,
    windowDays,
    periodCompletedDays,
    completionRatePct,
    lastCompletedDate,
    bestWeekday,
    weekdayStats,
    recent7Days,
  };
}

export interface FinancialPaceMetrics {
  dayOfMonth: number;
  daysInMonth: number;
  monthElapsedPct: number;
  budgetUsedPct: number;
  paceDeltaPct: number;
  projectedMonthSpend: number;
  status: 'no-budget' | 'under' | 'on-track' | 'over';
  label: string;
}

/**
 * Compares % of budget used against % of month elapsed for clear spending velocity feedback.
 */
export function computeFinancialPace(
  monthlyExpenses: number,
  monthlyBudget: number,
  now: Date = new Date()
): FinancialPaceMetrics {
  const daysInMonth = Math.max(1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate());
  const dayOfMonth = Math.min(daysInMonth, Math.max(1, now.getDate()));
  const monthElapsedPct = Math.round((dayOfMonth / daysInMonth) * 100);
  const projectedMonthSpend = Math.round((Math.max(0, monthlyExpenses) / dayOfMonth) * daysInMonth);

  if (!Number.isFinite(monthlyBudget) || monthlyBudget <= 0) {
    return {
      dayOfMonth,
      daysInMonth,
      monthElapsedPct,
      budgetUsedPct: monthlyExpenses > 0 ? 100 : 0,
      paceDeltaPct: 0,
      projectedMonthSpend,
      status: 'no-budget',
      label: 'Set monthly budget',
    };
  }

  const budgetUsedPct = Math.min(999, Math.round((Math.max(0, monthlyExpenses) / monthlyBudget) * 100));
  const paceDeltaPct = budgetUsedPct - monthElapsedPct;

  let status: FinancialPaceMetrics['status'] = 'on-track';
  let label = 'Right on budget pace';
  if (paceDeltaPct > 8) {
    status = 'over';
    label = `${paceDeltaPct}% ahead of monthly pace`;
  } else if (paceDeltaPct < -5) {
    status = 'under';
    label = `${Math.abs(paceDeltaPct)}% under monthly pace`;
  }

  return {
    dayOfMonth,
    daysInMonth,
    monthElapsedPct,
    budgetUsedPct,
    paceDeltaPct,
    projectedMonthSpend,
    status,
    label,
  };
}

export interface DailyAnalyticsBucket {
  dateStr: string;
  label: string;
  dayNum: string;
  fullDate: string;
  tasksDone: number;
  habitsDone: number;
  totalDone: number;
  dayExpense: number;
  dayIncome: number;
  netCashflow: number;
}

/**
 * Single-pass O(R + T + H + X) daily timeline aggregation avoiding nested loops per day.
 */
export function computeDailyTimeline(
  rangeDays: number,
  tasks: Task[],
  habitLogs: HabitLog[],
  transactions: Transaction[],
  now: Date = new Date()
): DailyAnalyticsBucket[] {
  const buckets: DailyAnalyticsBucket[] = [];
  const bucketByDate = new Map<string, DailyAnalyticsBucket>();

  for (let i = rangeDays - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const dateStr = formatLocalDate(d);
    const bucket: DailyAnalyticsBucket = {
      dateStr,
      label: d.toLocaleDateString(undefined, { weekday: 'short' }),
      dayNum: String(d.getDate()),
      fullDate: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      tasksDone: 0,
      habitsDone: 0,
      totalDone: 0,
      dayExpense: 0,
      dayIncome: 0,
      netCashflow: 0,
    };
    buckets.push(bucket);
    bucketByDate.set(dateStr, bucket);
  }

  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    if (t.status !== 'completed') continue;
    const key = t.completedAt ? formatLocalDate(new Date(t.completedAt)) : t.dueDate;
    const bucket = bucketByDate.get(key) ?? (t.dueDate ? bucketByDate.get(t.dueDate) : undefined);
    if (bucket) {
      bucket.tasksDone += 1;
      bucket.totalDone += 1;
    }
  }

  for (let i = 0; i < habitLogs.length; i++) {
    const l = habitLogs[i];
    if (!l.completed) continue;
    const bucket = bucketByDate.get(l.date);
    if (bucket) {
      bucket.habitsDone += 1;
      bucket.totalDone += 1;
    }
  }

  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i];
    const key = tx.date ? tx.date.slice(0, 10) : '';
    const bucket = bucketByDate.get(key);
    if (!bucket) continue;
    if (tx.type === 'expense') {
      bucket.dayExpense += tx.amount;
    } else if (tx.type === 'income') {
      bucket.dayIncome += tx.amount;
    }
    bucket.netCashflow = bucket.dayIncome - bucket.dayExpense;
  }

  return buckets;
}

export interface HeatmapDateSummary {
  level: 0 | 1 | 2 | 3;
  progressPct: number;
  completedTasks: number;
  loggedHabits: number;
  habitUnits: number;
}

/**
 * Computes Less -> More (0..3) intensity levels and metrics across both single-habit
 * inspection (crediting partial currentCount/targetCount ratios) and multi-habit overview.
 */
export function computeHeatmapFillMap(params: {
  habitLogs: HabitLog[];
  habitId?: string;
  habitTargetCount?: number;
  habits?: Habit[];
  tasks?: Task[];
}): Map<string, HeatmapDateSummary> {
  const { habitLogs, habitId, habitTargetCount = 1, habits = [], tasks = [] } = params;
  const result = new Map<string, HeatmapDateSummary>();

  const getOrInit = (date: string): HeatmapDateSummary => {
    let entry = result.get(date);
    if (!entry) {
      entry = { level: 0, progressPct: 0, completedTasks: 0, loggedHabits: 0, habitUnits: 0 };
      result.set(date, entry);
    }
    return entry;
  };

  if (habitId) {
    const safeTarget = Math.max(1, habitTargetCount);
    for (let i = 0; i < habitLogs.length; i++) {
      const log = habitLogs[i];
      if (log.habitId !== habitId) continue;
      const units = Math.max(0, Number(log.currentCount) || 0);
      if (!log.completed && units <= 0) continue;

      const ratio = log.completed ? Math.max(1, units / safeTarget) : units / safeTarget;
      const entry = getOrInit(log.date);
      entry.habitUnits += units || (log.completed ? safeTarget : 0);
      if (log.completed) entry.loggedHabits += 1;
      entry.progressPct = Math.min(100, Math.round(ratio * 100));

      if (ratio >= 1) {
        entry.level = 3;
      } else if (ratio >= 0.5) {
        entry.level = 2;
      } else if (ratio > 0) {
        entry.level = 1;
      }
    }

    for (let i = 0; i < tasks.length; i++) {
      const t = tasks[i];
      if (t.status !== 'completed') continue;
      const key = t.completedAt ? formatLocalDate(new Date(t.completedAt)) : t.dueDate;
      if (!key) continue;
      const entry = result.get(key);
      if (entry) entry.completedTasks += 1;
    }

    return result;
  }

  const habitTargets = new Map<string, number>();
  for (let i = 0; i < habits.length; i++) {
    habitTargets.set(habits[i].id, Math.max(1, habits[i].targetCount || 1));
  }

  const habitCreditsByDate = new Map<string, number>();
  for (let i = 0; i < habitLogs.length; i++) {
    const log = habitLogs[i];
    const target = habitTargets.get(log.habitId) ?? 1;
    const units = Math.max(0, Number(log.currentCount) || 0);
    if (!log.completed && units <= 0) continue;

    const credit = log.completed ? 1 : Math.min(0.95, units / target);
    if (credit <= 0) continue;

    const entry = getOrInit(log.date);
    entry.habitUnits += units || (log.completed ? target : 0);
    if (log.completed) entry.loggedHabits += 1;
    habitCreditsByDate.set(log.date, (habitCreditsByDate.get(log.date) ?? 0) + credit);
  }

  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    if (t.status !== 'completed') continue;
    const key = t.completedAt ? formatLocalDate(new Date(t.completedAt)) : t.dueDate;
    if (!key) continue;
    const entry = getOrInit(key);
    entry.completedTasks += 1;
  }

  const dailyBaseline = Math.max(2, habits.length || 3);
  for (const [date, entry] of result.entries()) {
    const habitCredits = habitCreditsByDate.get(date) ?? 0;
    const weightedScore = habitCredits + entry.completedTasks * 0.5;
    if (weightedScore <= 0) {
      entry.level = 0;
      entry.progressPct = 0;
      continue;
    }
    const ratio = weightedScore / dailyBaseline;
    entry.progressPct = Math.min(100, Math.round(ratio * 100));
    if (ratio >= 0.85 || weightedScore >= 3) {
      entry.level = 3;
    } else if (ratio >= 0.4) {
      entry.level = 2;
    } else {
      entry.level = 1;
    }
  }

  return result;
}
