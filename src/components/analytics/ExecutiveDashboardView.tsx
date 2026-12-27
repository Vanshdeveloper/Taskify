import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  CheckCircle2,
  Calendar,
  Flame,
  Wallet,
  Activity,
  DollarSign,
  Target,
  Award,
  Timer,
  Clock,
  Zap,
  TrendingUp,
  Brain,
  ChevronRight,
  Shield,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { feedback } from '../../utils/feedback';
import { HabitIconRenderer } from '../habits/HabitIconRenderer';
import { HabitAnalyticsSheet } from '../habits/HabitAnalyticsSheet';
import { StreakHeatmap } from '../habits/StreakHeatmap';
import { getCategoryTheme } from '../../utils/category';
import { useFocusTimer } from '../../hooks/useFocusTimer';
import { useTodayString } from '../../hooks/useTodayString';
import { GlassButton } from '../glassyui/GlassButton';
import { NumberTicker } from '../ui/smooth/NumberTicker';
import { detectGlassyHardwareTier } from '../glassyui/GlassSurface';
import { SPRING_PILL, SIGNATURE_TRANSITIONS } from '../../utils/motion';
import {
  computeAllHabitAnalytics,
  computeDailyTimeline,
  computeFinancialPace,
  type DailyAnalyticsBucket,
} from '../../utils/analytics';
import {
  computeFocusAnalytics,
  formatFocusDuration,
  formatReadableAppName,
  formatRelativeEventTime,
} from '../../utils/focusAnalytics';
import { sanitizeBlockedApps } from '../../utils/focusShield';
import { WeeklyReviewSheet } from './WeeklyReviewSheet';

type AnalyticsSection = 'overview' | 'habits' | 'finance' | 'focus';

interface ExecutiveDashboardViewProps {
  onClose: () => void;
}

function formatFullCurrency(amount: number, currency: string): string {
  if (isNaN(amount) || !isFinite(amount)) return `${currency}0`;
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  const formattedNumber = Math.round(abs).toLocaleString();
  return `${sign}${currency}${formattedNumber}`;
}

function getAmountTypographyClass(str: string): string {
  const len = str.length;
  if (len > 22) return 'text-[10px] sm:text-xs leading-tight';
  if (len > 18) return 'text-xs sm:text-sm leading-tight';
  if (len > 14) return 'text-xs sm:text-base leading-tight';
  if (len > 10) return 'text-sm sm:text-lg leading-tight';
  if (len > 7) return 'text-base sm:text-xl leading-tight';
  return 'text-lg sm:text-2xl leading-tight';
}

interface CleanCurveChartProps {
  dailyData: DailyAnalyticsBucket[];
  rangeDays: 7 | 14 | 30;
  metric: 'activity' | 'finance';
  currency: string;
}

const CleanTrendChart: React.FC<CleanCurveChartProps> = ({
  dailyData,
  rangeDays,
  metric,
  currency,
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const isPointerDownRef = useRef(false);
  const pointerStartXRef = useRef(0);
  const scrollStartXRef = useRef(0);
  const hasMovedDistanceRef = useRef(false);
  const scrollRafRef = useRef<number | null>(null);
  const lastScrubSoundRef = useRef(0);

  useEffect(() => {
    setHoveredIndex(null);
  }, [rangeDays, metric]);

  const updateScrollState = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 6);
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 6);
  }, []);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const rafId = requestAnimationFrame(() => {
      el.scrollLeft = el.scrollWidth - el.clientWidth;
      updateScrollState();
    });
    return () => {
      cancelAnimationFrame(rafId);
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
    };
  }, [rangeDays, metric, updateScrollState]);

  const height = 180;
  const paddingX = 26;
  const paddingTop = 22;
  const paddingBottom = 18;

  const chartWidth = useMemo(() => {
    const minDayWidth = rangeDays === 7 ? 68 : rangeDays === 14 ? 56 : 48;
    return Math.max(680, dailyData.length * minDayWidth);
  }, [dailyData.length, rangeDays]);

  const maxVal = useMemo(() => {
    if (metric === 'finance') {
      const peak = Math.max(...dailyData.map((p) => p.dayExpense), 10);
      return Math.ceil(peak / 10) * 10;
    }
    const peak = Math.max(...dailyData.map((p) => p.totalDone), 4);
    return Math.ceil(peak / 2) * 2;
  }, [dailyData, metric]);

  const coords = useMemo(() => {
    const stepX = (chartWidth - paddingX * 2) / Math.max(1, dailyData.length - 1);
    const usableHeight = height - paddingTop - paddingBottom;
    return dailyData.map((p, idx) => {
      const x = paddingX + idx * stepX;
      const value = metric === 'finance' ? p.dayExpense : p.totalDone;
      const ratio = maxVal > 0 ? Math.min(1, value / maxVal) : 0;
      const y = paddingTop + (1 - ratio) * usableHeight;
      return { x, y, point: p };
    });
  }, [dailyData, maxVal, chartWidth, metric]);

  const { linePath, areaPath } = useMemo(() => {
    if (coords.length === 0) return { linePath: '', areaPath: '' };
    if (coords.length === 1) {
      return {
        linePath: `M ${coords[0].x} ${coords[0].y}`,
        areaPath: `M ${coords[0].x} ${coords[0].y} L ${coords[0].x} ${height - paddingBottom} Z`,
      };
    }

    let d = `M ${coords[0].x} ${coords[0].y}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const curr = coords[i];
      const next = coords[i + 1];
      const cx1 = curr.x + (next.x - curr.x) / 2;
      const cx2 = curr.x + (next.x - curr.x) / 2;
      d += ` C ${cx1} ${curr.y}, ${cx2} ${next.y}, ${next.x} ${next.y}`;
    }

    const first = coords[0];
    const last = coords[coords.length - 1];
    const bottomY = height - paddingBottom;
    return {
      linePath: d,
      areaPath: `${d} L ${last.x} ${bottomY} L ${first.x} ${bottomY} Z`,
    };
  }, [coords]);

  const totalPeriodDone = useMemo(
    () => dailyData.reduce((sum, p) => sum + p.totalDone, 0),
    [dailyData]
  );

  const totalPeriodExpense = useMemo(
    () => dailyData.reduce((sum, p) => sum + p.dayExpense, 0),
    [dailyData]
  );

  const inspectedPoint =
    hoveredIndex !== null && dailyData[hoveredIndex]
      ? dailyData[hoveredIndex]
      : dailyData[dailyData.length - 1] || null;

  const accentStroke = metric === 'finance' ? '#f43f5e' : 'var(--accent-primary)';

  const handleScrub = useCallback(
    (idx: number) => {
      if (hoveredIndex !== idx) {
        const now = performance.now();
        if (now - lastScrubSoundRef.current > 70) {
          lastScrubSoundRef.current = now;
          feedback.playClick();
        }
        setHoveredIndex(idx);
      }
    },
    [hoveredIndex]
  );

  return (
    <div className="glassy-ios-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl border flex flex-col gap-4 relative overflow-hidden w-full">
      {/* Live Metric Header */}
      <div className="flex items-baseline justify-between gap-3 pb-3 hairline-b">
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-zinc-400">
            {metric === 'activity' ? (
              <Activity className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
            ) : (
              <DollarSign className="w-3.5 h-3.5 shrink-0 text-rose-400" />
            )}
            <span>
              {hoveredIndex !== null
                ? inspectedPoint?.fullDate || 'Inspected Day'
                : `${rangeDays}-Day ${metric === 'activity' ? 'Activity' : 'Spending'}`}
            </span>
          </div>

          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-display text-2xl sm:text-3xl font-black text-white font-mono tabular-nums">
              {metric === 'activity'
                ? hoveredIndex !== null
                  ? inspectedPoint?.totalDone
                  : totalPeriodDone
                : hoveredIndex !== null
                ? `${currency}${inspectedPoint?.dayExpense.toFixed(2)}`
                : formatFullCurrency(totalPeriodExpense, currency)}
            </span>
            <span className="text-xs font-medium text-zinc-400">
              {metric === 'activity' ? 'items completed' : 'spent'}
            </span>
          </div>
        </div>

        <div className="text-right shrink-0">
          {metric === 'activity' ? (
            <span className="text-[11px] font-mono text-zinc-400">
              {hoveredIndex !== null
                ? `${inspectedPoint?.tasksDone} tasks, ${inspectedPoint?.habitsDone} habits`
                : `Avg ${(totalPeriodDone / rangeDays).toFixed(1)} / day`}
            </span>
          ) : (
            <div className="flex flex-col items-end">
              <span className="text-[11px] font-mono text-zinc-400">
                {hoveredIndex !== null
                  ? `Net: ${inspectedPoint && inspectedPoint.netCashflow >= 0 ? '+' : '-'}${currency}${Math.abs(inspectedPoint?.netCashflow || 0).toFixed(2)}`
                  : `Avg ${currency}${(totalPeriodExpense / rangeDays).toFixed(2)} / day`}
              </span>
              {hoveredIndex !== null && inspectedPoint && inspectedPoint.dayIncome > 0 && (
                <span className="text-[10px] font-mono text-emerald-400">
                  +{currency}{inspectedPoint.dayIncome.toFixed(2)} earned
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Smooth Clean SVG Curve */}
      <div className="relative pt-1 w-full overflow-hidden rounded-xl">
        <div
          className={`absolute left-0 top-0 bottom-0 w-8 pointer-events-none bg-gradient-to-r from-[var(--bg-card)] to-transparent z-10 transition-opacity duration-200 ${
            canScrollLeft ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <div
          className={`absolute right-0 top-0 bottom-0 w-8 pointer-events-none bg-gradient-to-l from-[var(--bg-card)] to-transparent z-10 transition-opacity duration-200 ${
            canScrollRight ? 'opacity-100' : 'opacity-0'
          }`}
        />

        <div
          ref={scrollContainerRef}
          onScroll={updateScrollState}
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            isPointerDownRef.current = true;
            hasMovedDistanceRef.current = false;
            pointerStartXRef.current = e.clientX;
            scrollStartXRef.current = scrollContainerRef.current?.scrollLeft || 0;
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!isPointerDownRef.current || !scrollContainerRef.current) return;
            const dx = e.clientX - pointerStartXRef.current;
            if (Math.abs(dx) > 4) hasMovedDistanceRef.current = true;
            const nextLeft = scrollStartXRef.current - dx;
            if (scrollRafRef.current === null) {
              scrollRafRef.current = requestAnimationFrame(() => {
                scrollRafRef.current = null;
                if (scrollContainerRef.current) {
                  scrollContainerRef.current.scrollLeft = nextLeft;
                  updateScrollState();
                }
              });
            }
          }}
          onPointerUp={(e) => {
            isPointerDownRef.current = false;
            e.currentTarget.releasePointerCapture?.(e.pointerId);
          }}
          onPointerCancel={(e) => {
            isPointerDownRef.current = false;
            e.currentTarget.releasePointerCapture?.(e.pointerId);
          }}
          onPointerLeave={() => {
            isPointerDownRef.current = false;
          }}
          className="w-full overflow-x-auto overflow-y-hidden select-none touch-pan-x cursor-grab active:cursor-grabbing no-scrollbar"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div style={{ width: `${chartWidth}px`, minWidth: `${chartWidth}px` }} className="relative flex flex-col">
            <svg
              viewBox={`0 0 ${chartWidth} ${height}`}
              style={{ width: `${chartWidth}px`, height: `${height}px` }}
              className="select-none overflow-visible"
            >
              <defs>
                <linearGradient id={`curveArea-${metric}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={accentStroke} stopOpacity="0.24" />
                  <stop offset="100%" stopColor={accentStroke} stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {[0, 0.5, 1].map((ratio, idx) => {
                const y = paddingTop + ratio * (height - paddingTop - paddingBottom);
                return (
                  <line
                    key={idx}
                    x1={paddingX}
                    y1={y}
                    x2={chartWidth - paddingX}
                    y2={y}
                    stroke="rgba(255, 255, 255, 0.05)"
                    strokeWidth="1"
                  />
                );
              })}

              <path d={areaPath} fill={`url(#curveArea-${metric})`} />

              <path
                d={linePath}
                fill="none"
                stroke={accentStroke}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {coords.map((c, idx) => {
                const isActive = hoveredIndex === idx || (hoveredIndex === null && idx === coords.length - 1);
                return (
                  <g
                    key={c.point.dateStr}
                    className="cursor-pointer"
                    onClick={() => {
                      if (!hasMovedDistanceRef.current) handleScrub(idx);
                    }}
                    onPointerEnter={() => {
                      if (!isPointerDownRef.current) handleScrub(idx);
                    }}
                  >
                    <rect
                      x={c.x - 18}
                      y={paddingTop}
                      width={36}
                      height={height - paddingTop - paddingBottom}
                      fill="transparent"
                    />

                    {isActive && (
                      <line
                        x1={c.x}
                        y1={paddingTop}
                        x2={c.x}
                        y2={height - paddingBottom}
                        stroke={accentStroke}
                        strokeOpacity="0.35"
                        strokeWidth="1.5"
                        strokeDasharray="3 3"
                      />
                    )}

                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={isActive ? 5.5 : 3}
                      fill="var(--bg-card)"
                      stroke={accentStroke}
                      strokeWidth={isActive ? '2.75' : '2'}
                    />

                    {metric === 'finance' && c.point.dayIncome > 0 && (
                      <circle cx={c.x} cy={paddingTop + 5} r={2.5} fill="#10b981" />
                    )}
                  </g>
                );
              })}
            </svg>

            <div className="relative w-full h-12 pt-1 border-t border-white/6">
              {coords.map((c, idx) => {
                const isActive = hoveredIndex === idx || (hoveredIndex === null && idx === coords.length - 1);
                return (
                  <button
                    key={c.point.dateStr}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!hasMovedDistanceRef.current) handleScrub(idx);
                    }}
                    style={{
                      position: 'absolute',
                      left: `${c.x}px`,
                      transform: 'translateX(-50%)',
                    }}
                    className={`flex flex-col items-center justify-center transition-colors cursor-pointer rounded-lg px-2 py-1 ${
                      isActive ? 'bg-white/10 text-white font-bold' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                    title={c.point.fullDate}
                  >
                    <span className="text-[11px] font-mono font-semibold tracking-tight uppercase whitespace-nowrap">
                      {c.point.label}
                    </span>
                    <span className="text-[9px] font-mono text-zinc-400 whitespace-nowrap">
                      {c.point.dayNum}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ExecutiveDashboardView: React.FC<ExecutiveDashboardViewProps> = ({ onClose }) => {
  const {
    tasks,
    habits,
    habitLogs,
    transactions,
    financeStats,
    settings,
    getHabitStreak,
    frozenDates,
    focusSessions,
    shieldBlockEvents,
    incrementHabit,
    decrementHabit,
    toggleHabit,
    openEditHabitModal,
    deleteHabit,
    requestDelete,
  } = useApp();

  const todayStr = useTodayString();
  const isPerfTier = useMemo(() => detectGlassyHardwareTier() === 'performance', []);
  const [section, setSection] = useState<AnalyticsSection>('overview');
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);
  const [inspectedHabitId, setInspectedHabitId] = useState<string | null>(null);
  const [isWeeklyOpen, setIsWeeklyOpen] = useState(false);

  const inspectedHabit = useMemo(
    () => (inspectedHabitId ? habits.find((h) => h.id === inspectedHabitId) ?? null : null),
    [habits, inspectedHabitId]
  );

  const dailyData = useMemo(
    () => computeDailyTimeline(rangeDays, tasks, habitLogs, transactions),
    [rangeDays, tasks, habitLogs, transactions]
  );

  const totalTasksCompleted = useMemo(
    () => tasks.filter((t) => t.status === 'completed').length,
    [tasks]
  );

  const totalHabitCheckins = useMemo(
    () => habitLogs.filter((l) => l.completed).length,
    [habitLogs]
  );

  const activeDays = useMemo(
    () => dailyData.filter((p) => p.totalDone > 0).length,
    [dailyData]
  );

  const consistencyRate = useMemo(() => {
    if (!dailyData.length) return 0;
    return Math.round((activeDays / dailyData.length) * 100);
  }, [activeDays, dailyData.length]);

  const timerSnapshot = useFocusTimer();
  const focusAnalytics = useMemo(
    () =>
      computeFocusAnalytics({
        sessions: focusSessions,
        shieldEvents: shieldBlockEvents,
        rangeDays,
      }),
    [focusSessions, shieldBlockEvents, rangeDays]
  );
  const armedShieldApps = useMemo(
    () => sanitizeBlockedApps(settings.focusBlockedApps),
    [settings.focusBlockedApps]
  );
  const [hoveredFocusIdx, setHoveredFocusIdx] = useState<number | null>(null);
  const maxFocusBarMinutes = useMemo(
    () => Math.max(15, ...focusAnalytics.dailySeries.map((d) => d.minutes)),
    [focusAnalytics.dailySeries]
  );
  const completedPomodoroSessions = focusAnalytics.completedSessions;
  const totalFocusMinutes = focusAnalytics.totalFocusMinutes;
  const totalFocusHours = focusAnalytics.totalFocusHours;
  const focusToTaskRatio = useMemo(() => {
    if (totalTasksCompleted === 0 && completedPomodoroSessions === 0) return '0%';
    if (totalTasksCompleted === 0) return '100%';
    const ratio = Math.min(100, Math.round((completedPomodoroSessions / totalTasksCompleted) * 100));
    return `${ratio}%`;
  }, [completedPomodoroSessions, totalTasksCompleted]);

  const peakFocusWindow = useMemo(() => {
    if (focusAnalytics.completedSessions > 0 || focusAnalytics.stoppedSessions > 0) {
      return focusAnalytics.peakWindow;
    }
    const buckets: Record<string, number> = {
      '6 AM to 12 PM': 0,
      '12 PM to 5 PM': 0,
      '5 PM to 9 PM': 0,
      '9 PM to 6 AM': 0,
    };
    const recordTimestamp = (ts?: number) => {
      if (!ts || !Number.isFinite(ts)) return;
      const hour = new Date(ts).getHours();
      if (hour >= 6 && hour < 12) buckets['6 AM to 12 PM']++;
      else if (hour >= 12 && hour < 17) buckets['12 PM to 5 PM']++;
      else if (hour >= 17 && hour < 21) buckets['5 PM to 9 PM']++;
      else buckets['9 PM to 6 AM']++;
    };
    tasks.forEach((t) => {
      if (t.status === 'completed') recordTimestamp(t.completedAt);
    });
    habitLogs.forEach((l) => {
      if (l.completed) recordTimestamp(l.timestamp);
    });
    const sorted = Object.entries(buckets).sort((a, b) => b[1] - a[1]);
    return sorted[0]?.[1] > 0 ? sorted[0][0] : 'No activity yet';
  }, [focusAnalytics, tasks, habitLogs]);

  const activityBreakdown = useMemo(() => {
    const total = completedPomodoroSessions + totalTasksCompleted + totalHabitCheckins;
    if (total === 0) return { focusPct: 0, tasksPct: 0, habitsPct: 0 };
    const focusPct = Math.round((completedPomodoroSessions / total) * 100);
    const tasksPct = Math.round((totalTasksCompleted / total) * 100);
    const habitsPct = Math.max(0, 100 - focusPct - tasksPct);
    return { focusPct, tasksPct, habitsPct };
  }, [completedPomodoroSessions, totalTasksCompleted, totalHabitCheckins]);

  const categoryStats = useMemo(() => {
    const map: Record<string, { total: number; completed: number }> = {};
    tasks.forEach((t) => {
      const cat = t.category || 'General';
      if (!map[cat]) map[cat] = { total: 0, completed: 0 };
      map[cat].total += 1;
      if (t.status === 'completed') map[cat].completed += 1;
    });
    return Object.entries(map)
      .map(([category, data]) => ({
        category,
        total: data.total,
        completed: data.completed,
        percent: Math.round((data.completed / Math.max(1, data.total)) * 100),
      }))
      .sort((a, b) => b.total - a.total);
  }, [tasks]);

  const frozenDatesSet = useMemo(() => new Set(frozenDates), [frozenDates]);

  const habitRanking = useMemo(() => {
    const analyticsMap = computeAllHabitAnalytics(habits, habitLogs, todayStr, rangeDays, frozenDatesSet);
    return habits
      .map((h) => {
        const analytics = analyticsMap.get(h.id);
        return {
          ...h,
          streak: analytics?.currentStreak ?? getHabitStreak(h.id),
          bestStreak: analytics?.bestStreak ?? 0,
          adherencePct: analytics?.completionRatePct ?? 0,
          totalCompletedDays: analytics?.totalCompletedDays ?? 0,
        };
      })
      .sort((a, b) => b.streak - a.streak || b.adherencePct - a.adherencePct);
  }, [habits, habitLogs, getHabitStreak, todayStr, rangeDays, frozenDatesSet]);

  const expenseCategoryStats = useMemo(() => {
    const map: Record<string, number> = {};
    let totalExpense = 0;
    transactions.forEach((tx) => {
      if (tx.type === 'expense') {
        map[tx.category] = (map[tx.category] || 0) + tx.amount;
        totalExpense += tx.amount;
      }
    });
    return Object.entries(map)
      .map(([category, amount]) => ({
        category,
        amount,
        percent: Math.round((amount / Math.max(1, totalExpense)) * 100),
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [transactions]);

  const paceMetrics = useMemo(
    () => computeFinancialPace(financeStats.monthlyExpenses, financeStats.monthlyBudget),
    [financeStats.monthlyExpenses, financeStats.monthlyBudget]
  );

  const dailySafeStr = useMemo(
    () => formatFullCurrency(financeStats.dailySafeToSpend, settings.currency),
    [financeStats.dailySafeToSpend, settings.currency]
  );
  const spentTodayStr = useMemo(
    () => formatFullCurrency(financeStats.todaySpend, settings.currency),
    [financeStats.todaySpend, settings.currency]
  );
  const monthlyBudgetStr = useMemo(
    () => formatFullCurrency(financeStats.monthlyBudget, settings.currency),
    [financeStats.monthlyBudget, settings.currency]
  );
  const monthlySpentStr = useMemo(
    () => formatFullCurrency(financeStats.monthlyExpenses, settings.currency),
    [financeStats.monthlyExpenses, settings.currency]
  );
  const netBalanceStr = useMemo(() => {
    const prefix = financeStats.netBalance > 0 ? '+' : '';
    return `${prefix}${formatFullCurrency(financeStats.netBalance, settings.currency)}`;
  }, [financeStats.netBalance, settings.currency]);
  const monthlyIncomeStr = useMemo(
    () => formatFullCurrency(financeStats.monthlyIncome, settings.currency),
    [financeStats.monthlyIncome, settings.currency]
  );

  const handleDeleteHabit = (habitId: string, name: string) => {
    requestDelete({
      title: `Delete "${name}"?`,
      message: 'This routine and its history logs will be removed from this device.',
      confirmText: 'Delete',
      cancelText: 'Cancel',
      onConfirm: () => deleteHabit(habitId),
    });
  };

  const pacePillClass =
    paceMetrics.status === 'over'
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : paceMetrics.status === 'under'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : 'bg-sky-500/15 text-sky-300 border-sky-500/30';

  return (
    <div className="flex flex-col gap-5 max-w-5xl mx-auto w-full pb-28 sm:pb-16 select-none relative z-10">
      {/* Unified Header */}
      <div className="flex flex-col gap-3 pt-1">
        <div className="flex items-center justify-between w-full gap-2">
          <GlassButton
            size="sm"
            variant="standard"
            onClick={() => {
              feedback.playClick();
              onClose();
            }}
            className="h-9 px-3.5 rounded-full"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </GlassButton>

          <div className="segmented-track flex items-center gap-1 p-1">
            {([7, 14, 30] as const).map((days) => {
              const isSel = rangeDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => {
                    feedback.playClick();
                    setRangeDays(days);
                  }}
                  className={`relative px-3 py-1 text-xs font-bold rounded-lg glassy-pressable cursor-pointer ${
                    isSel ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {isSel && (
                    <motion.div
                      layoutId={isPerfTier ? undefined : 'analyticsRangePill'}
                      transition={SPRING_PILL}
                      className="absolute inset-0 rounded-lg segmented-thumb-active"
                    />
                  )}
                  <span className="relative z-10">{days}D</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-3 sm:pt-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white leading-tight">
                Analytics
              </h1>
              <p className="text-xs text-zinc-400 mt-1">
                Tasks, habits, spending, and focus.
              </p>
            </div>
            <GlassButton
              size="sm"
              variant="subtle"
              onClick={() => {
                feedback.playClick();
                setIsWeeklyOpen(true);
              }}
              className="h-8 px-3 rounded-full shrink-0 sm:ml-2 mt-0.5"
            >
              <span>Weekly Recap</span>
            </GlassButton>
          </div>

          {/* Segmented Apple Health Style Sub-Tabs */}
          <div className="segmented-track flex items-center gap-1 p-1 self-start sm:self-auto overflow-x-auto no-scrollbar max-w-full">
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'habits', label: 'Habits' },
                { id: 'finance', label: 'Finance' },
                { id: 'focus', label: 'Focus' },
              ] as const
            ).map((tab) => {
              const isActive = section === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    feedback.playClick();
                    setSection(tab.id);
                  }}
                  className={`relative px-3.5 py-1.5 rounded-xl text-xs font-bold glassy-pressable whitespace-nowrap cursor-pointer ${
                    isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId={isPerfTier ? undefined : 'analyticsTabPill'}
                      transition={SPRING_PILL}
                      className="absolute inset-0 rounded-xl segmented-thumb-active"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tab Content Area */}
      <AnimatePresence mode="wait" initial={false}>
        {section === 'overview' && (
          <motion.div
            key="analytics-overview"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={SIGNATURE_TRANSITIONS.micro}
            className="flex flex-col gap-4"
          >
            {/* 4 Key Vitals */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
              <div className="glassy-ios-card p-3.5 sm:p-4 rounded-2xl border flex flex-col justify-between min-w-0">
                <div className="flex items-center justify-between text-zinc-400 gap-1 min-w-0">
                  <span className="text-[11px] font-medium truncate">Tasks Finished</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                </div>
                <span className="font-display text-xl sm:text-2xl font-black text-white font-mono tabular-nums mt-2">
                  <NumberTicker value={totalTasksCompleted} />
                </span>
                <span className="text-[10px] text-zinc-400 mt-0.5 font-mono truncate tabular-nums">
                  {Math.max(0, tasks.length - totalTasksCompleted)} remaining
                </span>
              </div>

              <div className="glassy-ios-card p-3.5 sm:p-4 rounded-2xl border flex flex-col justify-between min-w-0">
                <div className="flex items-center justify-between text-zinc-400 gap-1 min-w-0">
                  <span className="text-[11px] font-medium truncate">Consistency</span>
                  <Calendar className="w-4 h-4 text-sky-400 shrink-0" />
                </div>
                <span className="font-display text-xl sm:text-2xl font-black text-white font-mono tabular-nums mt-2">
                  <NumberTicker value={consistencyRate} suffix="%" />
                </span>
                <span className="text-[10px] text-zinc-400 mt-0.5 font-mono truncate tabular-nums">
                  {activeDays} / {rangeDays} days
                </span>
              </div>

              <div className="glassy-ios-card p-3.5 sm:p-4 rounded-2xl border flex flex-col justify-between min-w-0">
                <div className="flex items-center justify-between text-zinc-400 gap-1 min-w-0">
                  <span className="text-[11px] font-medium truncate">Habit Check-Ins</span>
                  <Flame className="w-4 h-4 text-amber-500 shrink-0" />
                </div>
                <span className="font-display text-xl sm:text-2xl font-black text-white font-mono tabular-nums mt-2">
                  <NumberTicker value={totalHabitCheckins} />
                </span>
                <span className="text-[10px] text-zinc-400 mt-0.5 font-mono truncate tabular-nums">
                  {habits.length} habits
                </span>
              </div>

              <div className="glassy-ios-card p-3.5 sm:p-4 rounded-2xl border flex flex-col justify-between min-w-0 overflow-hidden">
                <div className="flex items-center justify-between text-zinc-400 gap-1 min-w-0">
                  <span className="text-[11px] font-medium truncate">Safe Daily Spend</span>
                  <Wallet className="w-4 h-4 text-emerald-400 shrink-0" />
                </div>
                <div className="mt-2 min-w-0" title={dailySafeStr}>
                  <span
                    className={`font-display font-black text-emerald-400 font-mono tabular-nums truncate block ${getAmountTypographyClass(dailySafeStr)}`}
                  >
                    {dailySafeStr}
                  </span>
                </div>
                <span className="text-[10px] text-zinc-400 mt-0.5 font-mono truncate tabular-nums">
                  Today: {spentTodayStr}
                </span>
              </div>
            </div>

            {/* Clean Activity Curve */}
            <CleanTrendChart
              dailyData={dailyData}
              rangeDays={rangeDays}
              metric="activity"
              currency={settings.currency}
            />

            {/* Two-Column Overview Details */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {/* Tasks by Category */}
              <div className="glassy-ios-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl border flex flex-col gap-3.5 min-w-0">
                <div className="flex items-center justify-between pb-2.5 hairline-b gap-2">
                  <div className="flex items-center gap-2">
                    <Target className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                      Tasks by Category
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-400">{tasks.length} total</span>
                </div>

                {categoryStats.length === 0 ? (
                  <span className="text-xs text-zinc-400 py-4 text-center">No categories yet</span>
                ) : (
                  <div className="flex flex-col gap-3">
                    {categoryStats.map((cat) => {
                      const theme = getCategoryTheme(cat.category);
                      return (
                        <div key={cat.category} className="flex flex-col gap-1.5 min-w-0">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span
                              className="font-mono font-bold text-[11px] px-2 py-0.5 rounded-md border truncate max-w-[160px]"
                              style={{
                                backgroundColor: theme.bg,
                                color: theme.text,
                                borderColor: theme.border,
                              }}
                            >
                              {cat.category}
                            </span>
                            <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                              {cat.completed}/{cat.total} ({cat.percent}%)
                            </span>
                          </div>
                          <div className="w-full bg-black/40 rounded-full h-1.5 overflow-hidden">
                            <div
                              className="h-full w-full rounded-full origin-left transition-transform duration-300 ease-out"
                              style={{
                                transform: `scaleX(${cat.percent / 100})`,
                                backgroundColor: theme.text || 'var(--accent-primary)',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Top Habits Leaderboard */}
              <div className="glassy-ios-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl border flex flex-col gap-3.5 min-w-0">
                <div className="flex items-center justify-between pb-2.5 hairline-b gap-2">
                  <div className="flex items-center gap-2">
                    <Award className="w-4 h-4 text-amber-400 shrink-0" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                      Top Habits
                    </h4>
                  </div>
                </div>

                {habitRanking.length === 0 ? (
                  <span className="text-xs text-zinc-400 py-4 text-center">No habits yet</span>
                ) : (
                  <div className="flex flex-col gap-2">
                    {habitRanking.slice(0, 5).map((h) => {
                      const accentColor = h.color || 'var(--accent-primary)';
                      return (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => {
                            feedback.playClick();
                            setInspectedHabitId(h.id);
                          }}
                          className="w-full p-2.5 rounded-xl glassy-ios-surface flex items-center justify-between gap-3 text-left glassy-pressable cursor-pointer hover:border-white/20"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border"
                              style={{
                                backgroundColor: `color-mix(in srgb, ${accentColor} 18%, transparent)`,
                                borderColor: `color-mix(in srgb, ${accentColor} 32%, transparent)`,
                                color: accentColor,
                              }}
                            >
                              <HabitIconRenderer icon={h.icon} className="w-3.5 h-3.5 stroke-[2]" />
                            </div>
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-white truncate block">
                                {h.name}
                              </span>
                              <span className="text-[10px] font-mono text-zinc-400">
                                {h.adherencePct}% ({rangeDays}D)
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-bold border tabular-nums"
                              style={{
                                backgroundColor: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
                                color: 'var(--accent-primary)',
                                borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
                              }}
                            >
                              <Flame className="w-3 h-3 fill-current text-amber-500" />
                              {h.streak}d
                            </span>
                            <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {section === 'habits' && (
          <motion.div
            key="analytics-habits"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={SIGNATURE_TRANSITIONS.micro}
            className="flex flex-col gap-4"
          >
            <StreakHeatmap
              habitLogs={habitLogs}
              habitTitle="Habit Consistency"
            />

            <div className="glassy-ios-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl border flex flex-col gap-3">
              <div className="flex items-center justify-between pb-2.5 hairline-b">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-400 shrink-0" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    All Habits
                  </h4>
                </div>
                <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                  {habits.length} active
                </span>
              </div>

              {habitRanking.length === 0 ? (
                <span className="text-xs text-zinc-400 py-4 text-center">No habits yet</span>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {habitRanking.map((h) => {
                    const accentColor = h.color || 'var(--accent-primary)';
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => {
                          feedback.playClick();
                          setInspectedHabitId(h.id);
                        }}
                        className="p-3 rounded-2xl glassy-ios-surface flex items-center justify-between gap-3 text-left glassy-pressable cursor-pointer hover:border-white/22"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border"
                            style={{
                              backgroundColor: `color-mix(in srgb, ${accentColor} 18%, transparent)`,
                              borderColor: `color-mix(in srgb, ${accentColor} 32%, transparent)`,
                              color: accentColor,
                            }}
                          >
                            <HabitIconRenderer icon={h.icon} className="w-4 h-4 stroke-[2]" />
                          </div>
                          <div className="min-w-0">
                            <span className="text-xs sm:text-sm font-bold text-white truncate block">
                              {h.name}
                            </span>
                            <span className="text-[10px] font-mono text-zinc-400 block mt-0.5 tabular-nums">
                              {h.adherencePct}% ({rangeDays}D) · Best {h.bestStreak}d
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-mono font-bold border tabular-nums"
                            style={{
                              backgroundColor: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
                              color: 'var(--accent-primary)',
                              borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
                            }}
                          >
                            <Flame className="w-3 h-3 fill-current text-amber-500" />
                            {h.streak}d
                          </span>
                          <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        )}

        {section === 'finance' && (
          <motion.div
            key="analytics-finance"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={SIGNATURE_TRANSITIONS.micro}
            className="flex flex-col gap-4"
          >
            {/* 3 Wallet Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="glassy-ios-card p-4 rounded-2xl border flex flex-col justify-between min-w-0 overflow-hidden">
                <span className="text-[10px] font-mono text-zinc-400 uppercase">Safe Daily Spend</span>
                <span className={`font-display font-black text-emerald-400 font-mono tabular-nums mt-1.5 truncate ${getAmountTypographyClass(dailySafeStr)}`}>
                  {dailySafeStr}
                </span>
                <span className="text-[10px] text-zinc-400 font-mono mt-1 tabular-nums">
                  Today: {spentTodayStr}
                </span>
              </div>

              <div className="glassy-ios-card p-4 rounded-2xl border flex flex-col justify-between min-w-0 overflow-hidden">
                <span className="text-[10px] font-mono text-zinc-400 uppercase">Expenses</span>
                <div className="flex items-baseline gap-1 mt-1.5 min-w-0">
                  <span className={`font-display font-black text-white font-mono tabular-nums truncate ${getAmountTypographyClass(monthlySpentStr)}`}>
                    {monthlySpentStr}
                  </span>
                  <span className="text-xs text-zinc-400 font-mono shrink-0">
                    of {monthlyBudgetStr}
                  </span>
                </div>
                <span className="text-[10px] text-zinc-400 font-mono mt-1 tabular-nums">
                  Projected: {formatFullCurrency(paceMetrics.projectedMonthSpend, settings.currency)}
                </span>
              </div>

              <div className="glassy-ios-card p-4 rounded-2xl border flex flex-col justify-between min-w-0 overflow-hidden">
                <span className="text-[10px] font-mono text-zinc-400 uppercase">Net Balance</span>
                <span
                  className={`font-display font-black font-mono tabular-nums mt-1.5 truncate ${
                    financeStats.netBalance >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  } ${getAmountTypographyClass(netBalanceStr)}`}
                >
                  {netBalanceStr}
                </span>
                <span className="text-[10px] text-zinc-400 font-mono mt-1 tabular-nums">
                  Income: {monthlyIncomeStr}
                </span>
              </div>
            </div>

            {/* Daily Financial Pace Meter */}
            <div className="glassy-ios-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl border flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-400 shrink-0" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Spending Pace
                  </h4>
                </div>
                <span className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border ${pacePillClass}`}>
                  {paceMetrics.label}
                </span>
              </div>

              <div className="relative w-full h-3 rounded-full bg-black/45 overflow-hidden border border-white/8">
                <div
                  className="h-full w-full rounded-full origin-left transition-transform duration-300 ease-out"
                  style={{
                    transform: `scaleX(${Math.min(100, paceMetrics.budgetUsedPct) / 100})`,
                    backgroundColor:
                      paceMetrics.status === 'over'
                        ? '#f43f5e'
                        : paceMetrics.status === 'under'
                        ? '#10b981'
                        : 'var(--accent-primary)',
                  }}
                />
                {/* Month Time Elapsed Marker */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-white/90"
                  style={{ left: `${Math.min(99, Math.max(1, paceMetrics.monthElapsedPct))}%` }}
                  title={`Day ${paceMetrics.dayOfMonth} of ${paceMetrics.daysInMonth}`}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                <span>Budget used: {paceMetrics.budgetUsedPct}%</span>
                <span>
                  Month elapsed: {paceMetrics.monthElapsedPct}% (Day {paceMetrics.dayOfMonth}/{paceMetrics.daysInMonth})
                </span>
              </div>
            </div>

            <CleanTrendChart
              dailyData={dailyData}
              rangeDays={rangeDays}
              metric="finance"
              currency={settings.currency}
            />

            {expenseCategoryStats.length > 0 && (
              <div className="glassy-ios-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl border flex flex-col gap-3">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                  Expenses by Category
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {expenseCategoryStats.map((exp) => (
                    <div
                      key={exp.category}
                      className="p-3 rounded-xl glassy-ios-surface flex flex-col justify-between min-w-0"
                    >
                      <span className="text-[10px] font-mono text-zinc-400 truncate">
                        {exp.category}
                      </span>
                      <div className="flex items-baseline justify-between mt-1 font-mono gap-1">
                        <span className="text-xs font-bold text-white truncate">
                          {formatFullCurrency(exp.amount, settings.currency)}
                        </span>
                        <span className="text-[10px] text-zinc-500 shrink-0">{exp.percent}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}

        {section === 'focus' && (
          <motion.div
            key="analytics-focus"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={SIGNATURE_TRANSITIONS.micro}
            className="flex flex-col gap-4 min-w-0"
          >
            {/* 4 Executive Focus KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
              <div className="glassy-ios-card p-3.5 sm:p-4 rounded-2xl border flex flex-col justify-between min-w-0">
                <div className="flex items-center justify-between text-zinc-400 gap-1">
                  <span className="text-[11px] font-medium truncate">Focus Time</span>
                  <Clock className="w-4 h-4 text-orange-400 shrink-0" />
                </div>
                <span className="font-display font-black text-xl sm:text-2xl text-white font-mono tabular-nums mt-2">
                  {formatFocusDuration(focusAnalytics.totalFocusSeconds)}
                </span>
                <span className="text-[10px] text-zinc-400 font-mono truncate tabular-nums mt-0.5">
                  Avg {focusAnalytics.avgSessionMinutes}m / session
                </span>
              </div>

              <div className="glassy-ios-card p-3.5 sm:p-4 rounded-2xl border flex flex-col justify-between min-w-0">
                <div className="flex items-center justify-between text-zinc-400 gap-1">
                  <span className="text-[11px] font-medium truncate">Sessions</span>
                  <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                </div>
                <span className="font-display font-black text-xl sm:text-2xl text-white font-mono tabular-nums mt-2">
                  <NumberTicker value={focusAnalytics.completedSessions} />
                </span>
                <span className="text-[10px] text-zinc-400 font-mono truncate tabular-nums mt-0.5">
                  {focusAnalytics.completionRatePct}% done · {focusAnalytics.stoppedSessions} stopped
                </span>
              </div>

              <div className="glassy-ios-card p-3.5 sm:p-4 rounded-2xl border flex flex-col justify-between min-w-0">
                <div className="flex items-center justify-between text-zinc-400 gap-1">
                  <span className="text-[11px] font-medium truncate">Apps Paused</span>
                  <Shield className="w-4 h-4 text-sky-400 shrink-0" />
                </div>
                <span className="font-display font-black text-xl sm:text-2xl text-sky-400 font-mono tabular-nums mt-2">
                  <NumberTicker value={focusAnalytics.totalShieldBlocks} />
                </span>
                <span className="text-[10px] text-zinc-400 font-mono truncate tabular-nums mt-0.5">
                  {focusAnalytics.uniqueAppsBlocked > 0
                    ? `${focusAnalytics.uniqueAppsBlocked} app${focusAnalytics.uniqueAppsBlocked === 1 ? '' : 's'} intercepted`
                    : `${armedShieldApps.length} armed`}
                </span>
              </div>

              <div className="glassy-ios-card p-3.5 sm:p-4 rounded-2xl border flex flex-col justify-between min-w-0">
                <div className="flex items-center justify-between text-zinc-400 gap-1">
                  <span className="text-[11px] font-medium truncate">Peak Window</span>
                  <Brain className="w-4 h-4 text-purple-400 shrink-0" />
                </div>
                <span className="font-display font-black text-sm sm:text-base text-white tracking-tight truncate block mt-2">
                  {peakFocusWindow}
                </span>
                <span className="text-[10px] text-zinc-400 font-mono truncate tabular-nums mt-0.5">
                  Longest {focusAnalytics.longestSessionMinutes}m · {focusAnalytics.focusStreakDays}d streak
                </span>
              </div>
            </div>

              {/* Focus Trend & Daily Session Chart */}
            <div className="glassy-ios-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl border flex flex-col gap-3.5 min-w-0 overflow-hidden">
              <div className="flex items-baseline justify-between gap-3 pb-3 hairline-b">
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                    <Timer className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                    <span>
                      {hoveredFocusIdx !== null && focusAnalytics.dailySeries[hoveredFocusIdx]
                        ? focusAnalytics.dailySeries[hoveredFocusIdx].fullDate
                        : `${rangeDays}-Day Focus Trend`}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="font-display text-2xl sm:text-3xl font-black text-white font-mono tabular-nums">
                      {hoveredFocusIdx !== null && focusAnalytics.dailySeries[hoveredFocusIdx]
                        ? formatFocusDuration(focusAnalytics.dailySeries[hoveredFocusIdx].seconds)
                        : `${totalFocusHours}h`}
                    </span>
                    <span className="text-xs font-medium text-zinc-400 tabular-nums">
                      {hoveredFocusIdx !== null && focusAnalytics.dailySeries[hoveredFocusIdx]
                        ? `${focusAnalytics.dailySeries[hoveredFocusIdx].sessions} sessions · ${focusAnalytics.dailySeries[hoveredFocusIdx].blocks} paused`
                        : `${totalFocusMinutes} min · ${focusAnalytics.dailyAvgMinutes}m/active day`}
                    </span>
                  </div>
                </div>
                {timerSnapshot.status === 'running' && (
                  <span
                    className="text-[10px] font-mono font-semibold px-2.5 py-1 rounded-full border shrink-0 tabular-nums"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                      borderColor: 'color-mix(in srgb, var(--accent-primary) 30%, transparent)',
                      color: 'var(--accent-primary)',
                    }}
                  >
                    Live {timerSnapshot.formattedTime}
                  </span>
                )}
              </div>

              {focusAnalytics.totalFocusSeconds === 0 ? (
                <div className="py-7 px-4 rounded-xl bg-black/25 border border-white/[0.06] flex flex-col items-center justify-center text-center gap-1">
                  <span className="text-xs font-semibold text-zinc-300">No focus sessions in this window</span>
                  <span className="text-[11px] font-mono text-zinc-500">
                    Start a timer to plot daily focus minutes and trends.
                  </span>
                </div>
              ) : (
                (() => {
                  const series = focusAnalytics.dailySeries;
                  const chartW = Math.max(600, series.length * (rangeDays === 7 ? 76 : rangeDays === 14 ? 54 : 40));
                  const chartH = 196;
                  const padL = 18;
                  const padR = 44;
                  const padT = 18;
                  const padB = 34;
                  const usableW = chartW - padL - padR;
                  const usableH = chartH - padT - padB;
                  const yMax = Math.max(30, Math.ceil(maxFocusBarMinutes / 15) * 15);
                  const stepX = series.length > 1 ? usableW / (series.length - 1) : 0;
                  const barW = Math.max(10, Math.min(28, (usableW / Math.max(1, series.length)) * 0.56));
                  const baseY = padT + usableH;

                  const pts = series.map((d, i) => {
                    const x = series.length > 1 ? padL + i * stepX : padL + usableW / 2;
                    const ratio = Math.min(1, d.minutes / yMax);
                    const y = baseY - ratio * usableH;
                    return { x, y, day: d, i };
                  });

                  let lineD = '';
                  if (pts.length > 0) {
                    lineD = `M ${pts[0].x} ${pts[0].y}`;
                    for (let i = 0; i < pts.length - 1; i++) {
                      const curr = pts[i];
                      const next = pts[i + 1];
                      const cx = (curr.x + next.x) / 2;
                      lineD += ` C ${cx} ${curr.y}, ${cx} ${next.y}, ${next.x} ${next.y}`;
                    }
                  }

                  const activeIdx = hoveredFocusIdx !== null ? hoveredFocusIdx : pts.length - 1;
                  const activePt = pts[activeIdx] || null;
                  const gridTicks = [yMax, Math.round(yMax / 2), 0];

                  return (
                    <div className="w-full overflow-x-auto no-scrollbar pt-1">
                      <svg
                        viewBox={`0 0 ${chartW} ${chartH}`}
                        className="w-full h-[196px] min-w-[320px] select-none"
                        style={{ minWidth: rangeDays === 30 ? '620px' : rangeDays === 14 ? '440px' : '100%' }}
                        onMouseLeave={() => setHoveredFocusIdx(null)}
                      >
                        {/* Horizontal reference gridlines & right-side axis labels */}
                        {gridTicks.map((tick) => {
                          const ty = baseY - (tick / yMax) * usableH;
                          return (
                            <g key={tick}>
                              <line
                                x1={padL}
                                x2={chartW - padR}
                                y1={ty}
                                y2={ty}
                                stroke="rgba(255,255,255,0.08)"
                                strokeDasharray={tick === 0 ? undefined : '4 4'}
                              />
                              <text
                                x={chartW - padR + 8}
                                y={ty + 3.5}
                                fill="rgba(161,161,170,0.75)"
                                fontSize="10"
                                fontFamily="ui-monospace, SFMono-Regular, monospace"
                              >
                                {tick}m
                              </text>
                            </g>
                          );
                        })}

                        {/* Matte daily vertical bars */}
                        {pts.map((pt) => {
                          const barH = Math.max(pt.day.minutes > 0 ? 4 : 0, baseY - pt.y);
                          const isActive = pt.i === activeIdx && hoveredFocusIdx !== null;
                          return (
                            <rect
                              key={`bar-${pt.day.dateStr}`}
                              x={pt.x - barW / 2}
                              y={baseY - barH}
                              width={barW}
                              height={barH}
                              rx={Math.min(6, barW / 2)}
                              fill="var(--accent-primary)"
                              fillOpacity={pt.day.minutes > 0 ? (isActive ? 0.42 : 0.2) : 0}
                            />
                          );
                        })}

                        {/* Smooth trend curve */}
                        {lineD && (
                          <path
                            d={lineD}
                            fill="none"
                            stroke="var(--accent-primary)"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}

                        {/* Active day hairline & point ring */}
                        {activePt && hoveredFocusIdx !== null && (
                          <line
                            x1={activePt.x}
                            x2={activePt.x}
                            y1={padT}
                            y2={baseY}
                            stroke="rgba(255,255,255,0.18)"
                            strokeDasharray="3 3"
                          />
                        )}
                        {pts.map((pt) => {
                          const isSel = hoveredFocusIdx === pt.i;
                          if (pt.day.minutes === 0 && !isSel) return null;
                          return (
                            <circle
                              key={`dot-${pt.day.dateStr}`}
                              cx={pt.x}
                              cy={pt.y}
                              r={isSel ? 5 : 3}
                              fill={isSel ? 'var(--bg-card)' : 'var(--accent-primary)'}
                              stroke="var(--accent-primary)"
                              strokeWidth={isSel ? 2.5 : 0}
                            />
                          );
                        })}

                        {/* X-axis date ticks */}
                        {pts.map((pt) => {
                          const showLabel =
                            series.length <= 14 || pt.i % 3 === 0 || pt.i === series.length - 1;
                          if (!showLabel) return null;
                          return (
                            <text
                              key={`lbl-${pt.day.dateStr}`}
                              x={pt.x}
                              y={chartH - 10}
                              textAnchor="middle"
                              fill={hoveredFocusIdx === pt.i ? '#ffffff' : 'rgba(161,161,170,0.75)'}
                              fontSize="10"
                              fontWeight={hoveredFocusIdx === pt.i ? '700' : '500'}
                              fontFamily="ui-monospace, SFMono-Regular, monospace"
                            >
                              {pt.day.dayNum}
                            </text>
                          );
                        })}

                        {/* Generous invisible hit targets for touch & hover */}
                        {pts.map((pt) => (
                          <rect
                            key={`hit-${pt.day.dateStr}`}
                            x={pt.x - Math.max(14, barW)}
                            y={0}
                            width={Math.max(28, barW * 2)}
                            height={chartH}
                            fill="transparent"
                            style={{ cursor: 'pointer' }}
                            onMouseEnter={() => setHoveredFocusIdx(pt.i)}
                            onClick={() => setHoveredFocusIdx((prev) => (prev === pt.i ? null : pt.i))}
                          />
                        ))}
                      </svg>
                    </div>
                  );
                })()
              )}
            </div>

            {/* Two-Column Pro Details: Paused Apps + Recent Sessions */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {/* Paused / Shielded Apps Breakdown */}
              <div className="glassy-ios-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl border flex flex-col gap-3.5 min-w-0">
                <div className="flex items-center justify-between pb-2.5 hairline-b gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Shield className="w-4 h-4 text-sky-400 shrink-0" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300 truncate">
                      Paused Apps
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-400 shrink-0 tabular-nums">
                    {focusAnalytics.totalShieldBlocks} pause{focusAnalytics.totalShieldBlocks === 1 ? '' : 's'}
                  </span>
                </div>

                {focusAnalytics.shieldedAppsBreakdown.length > 0 ? (
                  <div className="flex flex-col gap-2.5">
                    {focusAnalytics.shieldedAppsBreakdown.slice(0, 6).map((appStat) => (
                      <div key={appStat.appId} className="p-3 rounded-xl glassy-ios-surface flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <div className="flex flex-col min-w-0">
                            <span className="text-xs font-semibold text-white truncate">
                              {appStat.appLabel}
                            </span>
                            <span className="text-[10px] font-mono text-zinc-400 truncate">
                              Last paused {formatRelativeEventTime(appStat.lastBlockedAt)}
                            </span>
                          </div>
                          <div className="flex items-baseline gap-1.5 shrink-0 font-mono tabular-nums">
                            <span className="text-xs font-bold text-sky-400">{appStat.blockCount}×</span>
                            <span className="text-[10px] text-zinc-500">{appStat.sharePct}%</span>
                          </div>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-black/40 overflow-hidden">
                          <div
                            className="h-full w-full rounded-full bg-sky-400 origin-left transition-transform duration-300 ease-out"
                            style={{ transform: `scaleX(${Math.max(0.04, appStat.sharePct / 100)})` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl glassy-ios-surface flex flex-col gap-2.5">
                    <span className="text-xs font-medium text-zinc-300">
                      No distracting apps paused in this {rangeDays}-day window.
                    </span>
                    {armedShieldApps.length > 0 ? (
                      <div className="flex flex-col gap-1.5 pt-1">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                          Armed for next focus session
                        </span>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          {armedShieldApps.slice(0, 6).map((app) => (
                            <span
                              key={app}
                              className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-[10px] font-medium text-zinc-300 truncate max-w-[160px]"
                            >
                              {formatReadableAppName(app)}
                            </span>
                          ))}
                          {armedShieldApps.length > 6 && (
                            <span className="px-2 py-0.5 rounded-md bg-white/[0.04] text-[10px] font-mono text-zinc-500">
                              +{armedShieldApps.length - 6}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="text-[11px] text-zinc-500">
                        Arm apps in Focus Shield to automatically pause them while the timer runs.
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Recent Sessions & Top Focused Tasks */}
              <div className="glassy-ios-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl border flex flex-col gap-3.5 min-w-0">
                <div className="flex items-center justify-between pb-2.5 hairline-b gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300 truncate">
                      Session Log
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-400 shrink-0 tabular-nums">
                    {focusAnalytics.armedSessionsCount} shielded
                  </span>
                </div>

                {focusAnalytics.recentSessions.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {focusAnalytics.recentSessions.slice(0, 6).map((sess) => {
                      const modeLabel =
                        sess.mode === 'shortBreak'
                          ? 'Short Break'
                          : sess.mode === 'longBreak'
                          ? 'Long Break'
                          : 'Focus';
                      return (
                        <div
                          key={sess.id}
                          className="p-2.5 rounded-xl glassy-ios-surface flex items-center justify-between gap-3 min-w-0"
                        >
                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-semibold text-white truncate">
                                {sess.taskTitle || modeLabel}
                              </span>
                              {sess.shieldActive && (
                                <Shield className="w-3 h-3 text-sky-400 shrink-0" aria-label="Focus Shield active" />
                              )}
                            </div>
                            <span className="text-[10px] font-mono text-zinc-400 truncate">
                              {sess.tag ? `${sess.tag} · ` : ''}{modeLabel} · {formatRelativeEventTime(sess.endedAt)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-mono font-bold text-white tabular-nums">
                              {formatFocusDuration(sess.durationSeconds)}
                            </span>
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md border ${
                                sess.status === 'completed'
                                  ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25'
                                  : 'bg-zinc-500/15 text-zinc-300 border-white/10'
                              }`}
                            >
                              {sess.status === 'completed' ? 'Done' : 'Stopped'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl glassy-ios-surface text-xs text-zinc-400">
                    Complete a Focus session to start tracking exact duration, tasks, and streaks.
                  </div>
                )}

                {focusAnalytics.topBoundTasks.length > 0 && (
                  <div className="pt-2 hairline-t flex flex-col gap-1.5">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                      Top Tasks by Focus Time
                    </span>
                    {focusAnalytics.topBoundTasks.slice(0, 3).map((t) => (
                      <div key={t.taskKey} className="flex items-center justify-between text-xs gap-2 min-w-0">
                        <span className="text-zinc-300 truncate">{t.taskTitle}</span>
                        <span className="font-mono text-zinc-400 shrink-0 tabular-nums">
                          {formatFocusDuration(t.seconds)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Activity Mix Summary */}
            <div className="glassy-ios-card p-4 rounded-2xl border flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                <span>Work Mix</span>
                <span className="tabular-nums">{focusToTaskRatio} focus / tasks · {focusAnalytics.totalBreakMinutes}m breaks</span>
              </div>

              <div className="w-full bg-black/40 rounded-full h-2.5 overflow-hidden flex">
                <div style={{ width: `${activityBreakdown.focusPct}%` }} className="bg-orange-500 h-full" />
                <div style={{ width: `${activityBreakdown.tasksPct}%` }} className="bg-sky-500 h-full" />
                <div style={{ width: `${activityBreakdown.habitsPct}%` }} className="bg-emerald-500 h-full" />
              </div>

              <div className="flex items-center justify-center text-[10px] font-mono text-zinc-400 pt-0.5 flex-wrap gap-x-5 gap-y-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-orange-500" />
                  <span>Focus ({activityBreakdown.focusPct}%)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-sky-500" />
                  <span>Tasks ({activityBreakdown.tasksPct}%)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span>Habits ({activityBreakdown.habitsPct}%)</span>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Per-Habit Analytics Drill-Down Sheet from Analytics */}
      <HabitAnalyticsSheet
        habit={inspectedHabit}
        habitLogs={habitLogs}
        onClose={() => setInspectedHabitId(null)}
        onEdit={(h) => {
          onClose();
          openEditHabitModal(h);
        }}
        onDelete={(h) => handleDeleteHabit(h.id, h.name)}
        onIncrement={(id, e) => incrementHabit(id, e)}
        onDecrement={(id) => decrementHabit(id)}
        onToggle={(id, e) => toggleHabit(id, e)}
        zIndexClass="z-[70]"
      />

      <WeeklyReviewSheet isOpen={isWeeklyOpen} onClose={() => setIsWeeklyOpen(false)} />
    </div>
  );
};
