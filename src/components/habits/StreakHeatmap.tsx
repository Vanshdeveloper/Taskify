import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Calendar, CheckCircle2, Flame, X } from 'lucide-react';
import type { HabitLog } from '../../types';
import { getTodayString } from '../../db';
import { useAppData } from '../../context/AppContext';
import { feedback } from '../../utils/feedback';
import { SIGNATURE_TRANSITIONS } from '../../utils/motion';
import { computeHeatmapFillMap } from '../../utils/analytics';

interface StreakHeatmapProps {
  habitLogs: HabitLog[];
  habitId?: string;
  habitTargetCount?: number;
  habitUnit?: string;
  habitTitle?: string;
  accentColor?: string;
  embedded?: boolean;
}

const ROW_LABELS = [
  { short: 'M', full: 'Monday' },
  { short: 'T', full: 'Tuesday' },
  { short: 'W', full: 'Wednesday' },
  { short: 'T', full: 'Thursday' },
  { short: 'F', full: 'Friday' },
  { short: 'S', full: 'Saturday' },
  { short: 'S', full: 'Sunday' },
] as const;

export const StreakHeatmap: React.FC<StreakHeatmapProps> = ({
  habitLogs,
  habitId,
  habitTargetCount = 1,
  habitUnit = 'times',
  habitTitle = 'All Habits Consistency',
  accentColor = 'var(--accent-primary)',
  embedded = false,
}) => {
  const { tasks, habits } = useAppData();
  const todayStr = getTodayString();

  // Selected tile state for custom interactive day info popover
  const [selectedTile, setSelectedTile] = useState<{
    dateStr: string;
    isToday: boolean;
    isFuture: boolean;
  } | null>(null);

  const handleTileClick = (cell: { dateStr: string; isToday: boolean; isFuture: boolean }) => {
    feedback.playClick();
    setSelectedTile((prev) => (prev?.dateStr === cell.dateStr ? null : cell));
  };

  // Precompute 14-week calendar grid only when day rolls over
  const { weeks, todayDayOfWeek, startDateStr } = useMemo(() => {
    const today = new Date(todayStr + 'T00:00:00');
    const dayIdx = (today.getDay() + 6) % 7;
    const currentWeekMonday = new Date(today);
    currentWeekMonday.setDate(today.getDate() - dayIdx);

    const startMonday = new Date(currentWeekMonday);
    startMonday.setDate(currentWeekMonday.getDate() - 13 * 7);

    const grid: { dateStr: string; dayIndex: number; isToday: boolean; isFuture: boolean }[][] = [];
    for (let w = 0; w < 14; w++) {
      const col: { dateStr: string; dayIndex: number; isToday: boolean; isFuture: boolean }[] = [];
      for (let d = 0; d < 7; d++) {
        const cellDate = new Date(startMonday);
        cellDate.setDate(startMonday.getDate() + (w * 7 + d));
        const y = cellDate.getFullYear();
        const m = String(cellDate.getMonth() + 1).padStart(2, '0');
        const day = String(cellDate.getDate()).padStart(2, '0');
        const dateStr = `${y}-${m}-${day}`;
        col.push({
          dateStr,
          dayIndex: d,
          isToday: dateStr === todayStr,
          isFuture: dateStr > todayStr,
        });
      }
      grid.push(col);
    }

    return {
      weeks: grid,
      todayDayOfWeek: dayIdx,
      startDateStr: grid[0]?.[0]?.dateStr ?? '',
    };
  }, [todayStr]);

  const dateRangeLabel = useMemo(() => {
    if (!startDateStr || !todayStr) return '';
    const dStart = new Date(startDateStr + 'T00:00:00');
    const dEnd = new Date(todayStr + 'T00:00:00');
    const startFmt = dStart.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const endFmt = dEnd.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    return `${startFmt} – ${endFmt}`;
  }, [startDateStr, todayStr]);

  // Single-pass O(N) intensity map supporting partial progress, full completion, and overall balance
  const summaryByDate = useMemo(
    () =>
      computeHeatmapFillMap({
        habitLogs,
        habitId,
        habitTargetCount,
        habits,
        tasks,
      }),
    [habitLogs, habitId, habitTargetCount, habits, tasks]
  );

  // Aggregated tasks and habits metrics for the selected interactive tile
  const selectedDayMetrics = useMemo(() => {
    if (!selectedTile) return null;
    const dateStr = selectedTile.dateStr;
    const summary = summaryByDate.get(dateStr);
    const completedTasksCount = summary?.completedTasks ?? 0;
    const loggedHabitsCount = summary?.loggedHabits ?? 0;
    const habitUnits = summary?.habitUnits ?? 0;

    const dateObj = new Date(dateStr + 'T00:00:00');
    const formattedDate = dateObj.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });

    return {
      dateStr,
      formattedDate,
      isToday: selectedTile.isToday,
      isFuture: selectedTile.isFuture,
      completedTasksCount,
      loggedHabitsCount,
      habitUnits,
      progressPct: summary?.progressPct ?? 0,
    };
  }, [selectedTile, summaryByDate]);

  return (
    <div
      className={
        embedded
          ? 'flex flex-col justify-between relative overflow-hidden select-none'
          : 'p-4 sm:p-5 rounded-3xl border flex flex-col justify-between shadow-md relative overflow-hidden select-none'
      }
      style={
        embedded
          ? undefined
          : {
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-card)',
            }
      }
    >
      {/* Header */}
      {!embedded && (
        <div className="flex items-center justify-between mb-2 relative z-10">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-white tracking-tight">
              {habitTitle}
            </span>
          </div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-400 px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/6 shrink-0">
            14-Week Heatmap
          </span>
        </div>
      )}

      {/* Custom Small Info Popover on Tile Click */}
      <AnimatePresence>
        {selectedDayMetrics && (
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -4 }}
            transition={SIGNATURE_TRANSITIONS.overlay}
            className="mb-3 p-2.5 sm:p-3 rounded-2xl bg-black/75 border border-white/14 flex items-center justify-between gap-2.5 text-xs select-none"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4 text-zinc-300" />
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-white truncate text-xs">
                    {selectedDayMetrics.formattedDate}
                  </span>
                  {selectedDayMetrics.isToday && (
                    <span className="px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[var(--accent-primary)]/20 text-[var(--accent-primary)] border border-[var(--accent-primary)]/30">
                      Today
                    </span>
                  )}
                  {selectedDayMetrics.isFuture && (
                    <span className="px-1.5 py-0.5 rounded-full text-[9px] font-mono text-zinc-400 bg-white/5 border border-white/10">
                      Upcoming
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 sm:gap-3 text-[10px] sm:text-[11px] font-mono pt-0.5 flex-wrap">
                  {habitId ? (
                    <span className="flex items-center gap-1 text-amber-400 font-semibold whitespace-nowrap shrink-0">
                      <Flame className="w-3 h-3 stroke-[2.5] shrink-0" />
                      <span>
                        {selectedDayMetrics.habitUnits}/{habitTargetCount} {habitUnit} ·{' '}
                        {selectedDayMetrics.progressPct}%
                      </span>
                    </span>
                  ) : (
                    <>
                      <span className="flex items-center gap-1 text-emerald-400 font-semibold whitespace-nowrap shrink-0">
                        <CheckCircle2 className="w-3 h-3 stroke-[2.5] shrink-0" />
                        <span>
                          {selectedDayMetrics.completedTasksCount}{' '}
                          {selectedDayMetrics.completedTasksCount === 1 ? 'task' : 'tasks'}
                        </span>
                      </span>
                      <span className="text-zinc-500 shrink-0">•</span>
                      <span className="flex items-center gap-1 text-amber-400 font-semibold whitespace-nowrap shrink-0">
                        <Flame className="w-3 h-3 stroke-[2.5] shrink-0" />
                        <span>
                          {selectedDayMetrics.loggedHabitsCount}{' '}
                          {selectedDayMetrics.loggedHabitsCount === 1 ? 'habit' : 'habits'}
                        </span>
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                feedback.playClick();
                setSelectedTile(null);
              }}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors pressable cursor-pointer shrink-0"
              aria-label="Close day summary"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Grid Canvas with Sticky Day Labels and Lightweight Cells */}
      <div className="flex items-center justify-start overflow-x-auto no-scrollbar py-2 px-1 relative z-10 w-full">
        <div className="flex gap-1.5 sm:gap-2 min-w-max">
          {/* Sticky Day Labels on Left */}
          <div
            className="sticky left-0 z-20 flex flex-col gap-[4px] sm:gap-1.5 pr-1.5 sm:pr-2 shrink-0 hairline-r"
            style={{ backgroundColor: embedded ? 'var(--bg-elevated, var(--bg-card))' : 'var(--bg-card)' }}
          >
            {ROW_LABELS.map((item, rIdx) => {
              const isTodayRow = todayDayOfWeek === rIdx;
              return (
                <div
                  key={rIdx}
                  className="h-[13px] sm:h-4 flex items-center justify-center gap-0.5"
                  title={`${item.full}${isTodayRow ? ' (Today)' : ''}`}
                >
                  <span
                    className={`w-3.5 text-[10px] font-mono text-center font-bold transition-colors ${
                      isTodayRow ? 'text-white font-black' : 'text-zinc-500'
                    }`}
                  >
                    {item.short}
                  </span>
                  {isTodayRow && (
                    <span
                      className="w-1 h-1 rounded-full shrink-0"
                      style={{ backgroundColor: 'var(--accent-primary)' }}
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* 14 Week Columns of Cells */}
          <div className="flex flex-col gap-[4px] sm:gap-1.5">
            {ROW_LABELS.map((_, rIdx) => {
              const rowCells = weeks.map((w) => w[rIdx]);

              return (
                <div key={rIdx} className="flex items-center gap-[4px] sm:gap-1.5">
                  {rowCells.map((cell) => {
                    const summary = cell.isFuture ? undefined : summaryByDate.get(cell.dateStr);
                    const fillLevel = summary?.level ?? 0;
                    const isFilled = fillLevel > 0;

                    let bg = 'rgba(255, 255, 255, 0.05)';
                    if (cell.isFuture) {
                      bg = 'rgba(255, 255, 255, 0.015)';
                    } else if (fillLevel === 3) {
                      bg = accentColor;
                    } else if (fillLevel === 2) {
                      bg = `color-mix(in srgb, ${accentColor} 68%, transparent)`;
                    } else if (fillLevel === 1) {
                      bg = `color-mix(in srgb, ${accentColor} 34%, transparent)`;
                    } else if (cell.isToday) {
                      bg = 'rgba(255, 255, 255, 0.1)';
                    }

                    const isSelected = selectedTile?.dateStr === cell.dateStr;

                    return (
                      <div
                        key={cell.dateStr}
                        onClick={() => handleTileClick(cell)}
                        className={`w-[13px] h-[13px] sm:w-4 sm:h-4 rounded-[3px] sm:rounded-[4px] shrink-0 cursor-pointer ${
                          isSelected
                            ? 'ring-2 ring-white ring-offset-1 ring-offset-[var(--bg-card)] scale-110 z-20'
                            : cell.isToday
                            ? 'ring-1 ring-white/80 z-10'
                            : cell.isFuture
                            ? 'opacity-20 border border-dashed border-white/10'
                            : ''
                        }`}
                        style={{
                          backgroundColor: bg,
                        }}
                        title={`${cell.dateStr}${cell.isToday ? ' (Today)' : ''}: ${
                          cell.isFuture
                            ? 'Upcoming'
                            : isFilled
                            ? `${summary?.progressPct ?? 100}% completed`
                            : 'No entries'
                        }`}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Legend & Date Range Footer: Non-Wrapping, Responsive Alignment */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 mt-2 hairline-t text-xs relative z-10">
        <div className="flex items-center gap-1.5 text-[10px] text-zinc-400 font-mono shrink-0 whitespace-nowrap">
          <span>Less</span>
          <div className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-white/[0.05]" />
            <span
              className="w-2.5 h-2.5 rounded-[2px]"
              style={{ backgroundColor: `color-mix(in srgb, ${accentColor} 34%, transparent)` }}
            />
            <span
              className="w-2.5 h-2.5 rounded-[2px]"
              style={{ backgroundColor: `color-mix(in srgb, ${accentColor} 68%, transparent)` }}
            />
            <span
              className="w-2.5 h-2.5 rounded-[2px]"
              style={{ backgroundColor: accentColor }}
            />
          </div>
          <span>More</span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-400 shrink-0 whitespace-nowrap">
          <span>{dateRangeLabel}</span>
          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-white/10 text-white shrink-0">Today</span>
        </div>
      </div>
    </div>
  );
};
