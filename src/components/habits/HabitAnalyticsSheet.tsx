import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Edit3, Minus, Plus, X } from 'lucide-react';
import type { Habit, HabitLog } from '../../types';
import { GlassSheet } from '../glassyui/GlassSheet';
import { GlassButton } from '../glassyui/GlassButton';
import { HabitIconRenderer } from './HabitIconRenderer';
import { StreakHeatmap } from './StreakHeatmap';
import { computeHabitAnalytics, type HabitAnalyticsPeriod } from '../../utils/analytics';
import { useAppData } from '../../context/AppContext';
import { useTodayString } from '../../hooks/useTodayString';
import { feedback } from '../../utils/feedback';
import { SIGNATURE_TRANSITIONS } from '../../utils/motion';

interface HabitAnalyticsSheetProps {
  habit: Habit | null;
  habitLogs: HabitLog[];
  onClose: () => void;
  onEdit: (habit: Habit) => void;
  onDelete: (habit: Habit) => void;
  onIncrement: (habitId: string, e?: React.MouseEvent) => void;
  onDecrement: (habitId: string) => void;
  onToggle: (habitId: string, e?: React.MouseEvent) => void;
  zIndexClass?: string;
}

export const HabitAnalyticsSheet: React.FC<HabitAnalyticsSheetProps> = ({
  habit,
  habitLogs,
  onClose,
  onEdit,
  onIncrement,
  onDecrement,
  onToggle,
  zIndexClass = 'z-50',
}) => {
  const { frozenDates } = useAppData();
  const frozenDatesSet = useMemo(() => new Set(frozenDates), [frozenDates]);
  const todayStr = useTodayString();
  const [period, setPeriod] = useState<HabitAnalyticsPeriod>(30);

  const analytics = useMemo(() => {
    if (!habit) return null;
    return computeHabitAnalytics(habit, habitLogs, todayStr, period, frozenDatesSet);
  }, [habit, habitLogs, todayStr, period, frozenDatesSet]);

  const todayLog = useMemo(() => {
    if (!habit) return undefined;
    return habitLogs.find((l) => l.habitId === habit.id && l.date === todayStr);
  }, [habit, habitLogs, todayStr]);

  if (typeof document === 'undefined') return null;

  const accentColor = habit?.color || 'var(--accent-primary)';
  const todayCount = todayLog?.currentCount ?? 0;
  const isCompletedToday = todayLog?.completed ?? false;
  const todayPct = habit
    ? Math.min(100, Math.round((todayCount / Math.max(1, habit.targetCount)) * 100))
    : 0;

  return createPortal(
    <AnimatePresence>
      {habit && analytics && (
        <GlassSheet
          onClose={onClose}
          maxWidthClass="max-w-lg"
          zIndexClass={zIndexClass}
          className="px-4 pt-2 sm:p-6 gap-4"
        >
          {/* Clean Header: Icon, Name, Single Line Subtitle & 2 Consistent Icon Buttons */}
          <div className="flex items-center justify-between gap-3 pb-3 hairline-b shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center border shrink-0"
                style={{
                  backgroundColor: `color-mix(in srgb, ${accentColor} 16%, transparent)`,
                  borderColor: `color-mix(in srgb, ${accentColor} 32%, transparent)`,
                  color: accentColor,
                }}
              >
                <HabitIconRenderer icon={habit.icon} className="w-5 h-5 stroke-[2.2]" />
              </div>

              <div className="min-w-0">
                <h3 className="font-display text-base sm:text-lg font-black text-white tracking-tight truncate">
                  {habit.name}
                </h3>
                <p className="text-[11px] font-mono text-zinc-400 capitalize truncate">
                  {habit.category} · {habit.timeOfDay} · {habit.targetCount} {habit.unit}/day
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <GlassButton
                size="icon"
                variant="subtle"
                onClick={() => {
                  feedback.playClick();
                  onClose();
                  onEdit(habit);
                }}
                title="Edit routine"
                aria-label="Edit routine"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </GlassButton>

              <GlassButton
                size="icon"
                variant="subtle"
                onClick={() => {
                  feedback.playClick();
                  onClose();
                }}
                aria-label="Close habit details"
              >
                <X className="w-4 h-4" />
              </GlassButton>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar flex flex-col gap-3.5 pb-4 sm:pb-0">
          {/* Clean 3-Stat Hairline Strip */}
          <div className="glassy-ios-surface rounded-2xl grid grid-cols-3 divide-x divide-white/8 shrink-0">
            <div className="p-3.5 flex flex-col items-center justify-center text-center">
              <span className="text-xl sm:text-2xl font-bold text-white font-mono tabular-nums tracking-tight">
                {analytics.currentStreak}d
              </span>
              <span className="text-[10px] font-mono text-zinc-400 mt-0.5">
                Current
              </span>
            </div>

            <div className="p-3.5 flex flex-col items-center justify-center text-center">
              <span className="text-xl sm:text-2xl font-bold text-white font-mono tabular-nums tracking-tight">
                {analytics.bestStreak}d
              </span>
              <span className="text-[10px] font-mono text-zinc-400 mt-0.5">
                Best Run
              </span>
            </div>

            <div className="p-3.5 flex flex-col items-center justify-center text-center">
              <span
                className="text-xl sm:text-2xl font-bold font-mono tabular-nums tracking-tight"
                style={{ color: accentColor }}
              >
                {analytics.completionRatePct}%
              </span>
              <span className="text-[10px] font-mono text-zinc-400 mt-0.5">
                {period === 'all' ? 'All Time' : `${period}D Rate`}
              </span>
            </div>
          </div>

          {/* History Heatmap Section */}
          <div className="glassy-ios-surface rounded-2xl p-4 flex flex-col gap-3 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-xs font-bold text-white block">
                  History
                </span>
                <span className="text-[10px] font-mono text-zinc-400 block truncate">
                  {analytics.totalCompletedDays} total check-ins
                  {analytics.bestWeekday ? ` · Best on ${analytics.bestWeekday.label}` : ''}
                </span>
              </div>

              <div className="segmented-track flex items-center gap-0.5 p-0.5 shrink-0">
                {(
                  [
                    { id: 7, label: '7D' },
                    { id: 30, label: '30D' },
                    { id: 'all', label: 'All' },
                  ] as const
                ).map((tab) => {
                  const isSel = period === tab.id;
                  return (
                    <button
                      key={String(tab.id)}
                      type="button"
                      onClick={() => {
                        feedback.playClick();
                        setPeriod(tab.id);
                      }}
                      className={`relative px-2.5 py-1 rounded-md text-[11px] font-bold pressable cursor-pointer transition-colors ${
                        isSel ? 'text-white segmented-thumb-active' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <StreakHeatmap
              habitLogs={habitLogs}
              habitId={habit.id}
              habitTargetCount={habit.targetCount}
              habitUnit={habit.unit}
              habitTitle={habit.name}
              accentColor={accentColor}
              embedded
            />
          </div>

          {/* Today Progress & Uniform Action Controls */}
          <div className="glassy-ios-surface rounded-2xl p-3.5 flex flex-col gap-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-1.5 font-mono min-w-0">
                <span className="font-display text-lg font-black text-white tabular-nums">
                  {todayCount}
                </span>
                <span className="text-xs text-zinc-400 truncate">
                  / {habit.targetCount} {habit.unit} today
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <GlassButton
                  size="icon"
                  variant="subtle"
                  onClick={() => onDecrement(habit.id)}
                  disabled={todayCount <= 0}
                  className="w-8 h-8 rounded-xl disabled:opacity-30"
                  aria-label="Decrement today"
                >
                  <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                </GlassButton>
                <GlassButton
                  size="icon"
                  variant="subtle"
                  onClick={(e) => onIncrement(habit.id, e)}
                  className="w-8 h-8 rounded-xl"
                  aria-label="Increment today"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                </GlassButton>
                <GlassButton
                  size="sm"
                  variant={isCompletedToday ? 'subtle' : 'prominent'}
                  onClick={(e) => onToggle(habit.id, e)}
                  className={
                    isCompletedToday
                      ? 'h-8 px-3 rounded-full border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'h-8 px-3.5 rounded-full'
                  }
                >
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>{isCompletedToday ? 'Completed' : 'Check In'}</span>
                </GlassButton>
              </div>
            </div>

            <div className="w-full h-1.5 rounded-full bg-black/40 overflow-hidden">
              <motion.div
                initial={false}
                animate={{ scaleX: todayPct / 100 }}
                transition={SIGNATURE_TRANSITIONS.micro}
                className="w-full h-full rounded-full origin-left"
                style={{ backgroundColor: isCompletedToday ? '#10b981' : accentColor }}
              />
            </div>
          </div>
          </div>
        </GlassSheet>
      )}
    </AnimatePresence>,
    document.body
  );
};
