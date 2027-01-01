import React, { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  Repeat,
  Plus,
  Minus,
  Check,
  Flame,
  Trash2,
  CheckCircle2,
  LayoutGrid,
  List,
  Bell,
} from 'lucide-react';
import { useAppData, useAppNavigation } from '../../context/AppContext';
import { useTodayString } from '../../hooks/useTodayString';
import type { HabitLog, HabitTimeOfDay } from '../../types';
import { SPRING_PILL } from '../../utils/motion';
import { HabitIconRenderer } from './HabitIconRenderer';
import { getRandomDeletePrompt } from '../../utils/genz';
import { SectionHeader } from '../ui/SectionHeader';
import { BulkSelectBar } from '../ui/BulkSelectBar';
import { NumberTicker } from '../ui/smooth/NumberTicker';
import { HabitAnalyticsSheet } from './HabitAnalyticsSheet';
import { GlassButton } from '../glassyui/GlassButton';
import { detectGlassyHardwareTier } from '../glassyui/GlassSurface';
import { feedback } from '../../utils/feedback';

export const HabitsView: React.FC = () => {
  const {
    habits,
    habitLogs,
    incrementHabit,
    decrementHabit,
    toggleHabit,
    deleteHabit,
    bulkDeleteHabits,
    getHabitStreak,
  } = useAppData();
  const {
    requestDelete,
    openHabitModal,
    openEditHabitModal,
  } = useAppNavigation();

  const today = useTodayString();
  const isPerfTier = useMemo(() => detectGlassyHardwareTier() === 'performance', []);

  // View state: Bento Cards vs Compact List
  const [viewMode, setViewMode] = useState<'cards' | 'compact'>('cards');
  const [inspectedHabitId, setInspectedHabitId] = useState<string | null>(null);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const toggleSelectId = (id: string) => {
    feedback.playClick();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const inspectedHabit = useMemo(
    () => (inspectedHabitId ? habits.find((h) => h.id === inspectedHabitId) ?? null : null),
    [habits, inspectedHabitId]
  );

  // Filters
  const [timeFilter, setTimeFilter] = useState<'all' | HabitTimeOfDay>('all');

  const filteredHabits = useMemo(() => {
    if (timeFilter === 'all') return habits;
    return habits.filter((h) => h.timeOfDay === timeFilter);
  }, [habits, timeFilter]);

  const { completedHabitIdSet, todayLogByHabitMap } = useMemo(() => {
    const completedSet = new Set<string>();
    const logMap = new Map<string, HabitLog>();
    for (let i = 0; i < habitLogs.length; i++) {
      const l = habitLogs[i];
      if (l.date === today) {
        logMap.set(l.habitId, l);
        if (l.completed) {
          completedSet.add(l.habitId);
        }
      }
    }
    return { completedHabitIdSet: completedSet, todayLogByHabitMap: logMap };
  }, [habitLogs, today]);

  const habitsDoneToday = useMemo(() => {
    return habits.filter((h) => completedHabitIdSet.has(h.id)).length;
  }, [habits, completedHabitIdSet]);

  const progressPercent = habits.length > 0 ? Math.round((habitsDoneToday / habits.length) * 100) : 0;

  const handleDeleteHabit = (habitId: string, name: string) => {
    const prompt = getRandomDeletePrompt('habit', name);
    requestDelete({
      title: prompt.title,
      message: prompt.message,
      confirmText: prompt.confirmText,
      cancelText: prompt.cancelText,
      onConfirm: () => deleteHabit(habitId),
    });
  };

  const handleBatchDeleteHabits = () => {
    const count = selectedIds.size;
    if (count === 0) return;
    requestDelete({
      title: `Delete ${count} Habit${count > 1 ? 's' : ''}?`,
      message: `Permanently delete ${count} habit${count > 1 ? 's' : ''} and their logs? This cannot be undone.`,
      confirmText: `Delete ${count}`,
      cancelText: 'Cancel',
      onConfirm: async () => {
        await bulkDeleteHabits(Array.from(selectedIds));
        setSelectedIds(new Set());
        setIsSelectMode(false);
      },
    });
  };

  return (
    <div className="flex flex-col gap-6 max-w-5xl mx-auto w-full pb-28 sm:pb-20 md:pb-12 select-none relative z-10">
      {/* 1. Standardized Section Header */}
      <SectionHeader
        title="Habits"
        subtitle="Daily habits and streaks."
        actions={
          <div className="flex items-center gap-2">
            {filteredHabits.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  feedback.playClick();
                  setIsSelectMode((prev) => {
                    if (prev) setSelectedIds(new Set());
                    return !prev;
                  });
                }}
                className={`h-9 px-3.5 rounded-full text-xs font-semibold border transition-colors pressable cursor-pointer ${
                  isSelectMode
                    ? 'bg-white/15 text-white border-white/25'
                    : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:text-white'
                }`}
              >
                {isSelectMode ? 'Done' : 'Select'}
              </button>
            )}
            <GlassButton
              size="sm"
              variant="prominent"
              onClick={openHabitModal}
              className="h-9 px-4 rounded-full"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>New Habit</span>
            </GlassButton>
          </div>
        }
      />

      {/* 2. Today's Progress */}
      <div
        className="solid-card p-4 sm:p-5 flex flex-col gap-2.5 shadow-xl"
        style={{ backgroundColor: 'var(--bg-card)' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <Repeat className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-display font-bold text-white text-sm sm:text-base">
              Today's Progress
            </span>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto font-mono">
            <span className="text-xs text-zinc-400 tabular-nums">
              <NumberTicker value={habitsDoneToday} /> of {habits.length} done
            </span>
            <span
              className="px-2 py-0.5 rounded-full text-[11px] font-bold border tabular-nums"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                borderColor: 'color-mix(in srgb, var(--accent-primary) 28%, transparent)',
                color: 'var(--accent-primary)',
              }}
            >
              <NumberTicker value={progressPercent} suffix="%" />
            </span>
          </div>
        </div>

        <div className="w-full bg-black/40 rounded-full h-2 overflow-hidden">
          <motion.div
            initial={false}
            animate={{ scaleX: progressPercent / 100 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="h-full w-full rounded-full origin-left"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          />
        </div>
      </div>

      {/* 3. Segmented Time-of-Day Filter Bar & View Switcher */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div
          className="segmented-track flex items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar scroll-smooth no-tab-swipe"
          data-no-swipe="true"
          style={{ touchAction: 'pan-x' }}
          onWheel={(e) => {
            if (e.deltaY !== 0) e.currentTarget.scrollLeft += e.deltaY;
          }}
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'morning', label: 'Morning' },
              { id: 'afternoon', label: 'Afternoon' },
              { id: 'evening', label: 'Evening' },
              { id: 'anytime', label: 'Anytime' },
            ] as const
          ).map((tab) => {
            const isActive = timeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-no-swipe="true"
                onClick={() => setTimeFilter(tab.id)}
                className={`relative px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-bold rounded-xl pressable whitespace-nowrap shrink-0 transition-colors ${
                  isActive ? '' : 'text-zinc-400 hover:text-zinc-200'
                }`}
                style={{
                  color: isActive ? 'var(--accent-foreground, #ffffff)' : undefined,
                }}
              >
                {isActive && (
                  <motion.div
                    layoutId={isPerfTier ? undefined : 'habitFilterActiveChip'}
                    transition={SPRING_PILL}
                    className="absolute inset-0 rounded-xl"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 self-end sm:self-auto">
          <span className="text-xs text-zinc-400 font-mono hidden sm:inline tabular-nums">
            {filteredHabits.length} active
          </span>

          {/* View Mode Switcher (Cards vs Compact) */}
          <div
            className="h-9 px-1 rounded-xl flex items-center gap-1 shrink-0 border"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`relative w-7 h-7 rounded-lg flex items-center justify-center pressable transition-colors ${
                viewMode === 'cards' ? '' : 'text-zinc-400 hover:text-zinc-200'
              }`}
              style={{ color: viewMode === 'cards' ? 'var(--accent-foreground, #ffffff)' : undefined }}
              title="Card View"
            >
              {viewMode === 'cards' && (
                <motion.div
                  layoutId={isPerfTier ? undefined : 'habitViewModePill'}
                  transition={SPRING_PILL}
                  className="absolute inset-0 rounded-lg"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                />
              )}
              <LayoutGrid className="w-3.5 h-3.5 relative z-10" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('compact')}
              className={`relative w-7 h-7 rounded-lg flex items-center justify-center pressable transition-colors ${
                viewMode === 'compact' ? '' : 'text-zinc-400 hover:text-zinc-200'
              }`}
              style={{ color: viewMode === 'compact' ? 'var(--accent-foreground, #ffffff)' : undefined }}
              title="Compact List View"
            >
              {viewMode === 'compact' && (
                <motion.div
                  layoutId={isPerfTier ? undefined : 'habitViewModePill'}
                  transition={SPRING_PILL}
                  className="absolute inset-0 rounded-lg"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                />
              )}
              <List className="w-3.5 h-3.5 relative z-10" />
            </button>
          </div>
        </div>
      </div>

      <BulkSelectBar
        visible={isSelectMode}
        selectedCount={selectedIds.size}
        totalCount={filteredHabits.length}
        onToggleSelectAll={() => {
          if (selectedIds.size === filteredHabits.length) {
            setSelectedIds(new Set());
          } else {
            setSelectedIds(new Set(filteredHabits.map((h) => h.id)));
          }
        }}
        onDeleteSelected={handleBatchDeleteHabits}
      />

      {/* 4. Habit Items */}
      {filteredHabits.length === 0 ? (
        <div className="solid-card py-16 px-4 text-center flex flex-col items-center justify-center">
          <CheckCircle2 className="w-10 h-10 stroke-[1.5] mb-2" style={{ color: 'var(--accent-primary)' }} />
          <span className="font-display text-sm font-semibold text-zinc-200">
            No habits in this block
          </span>
          <p className="text-xs text-zinc-400 mt-1">Tap "New Habit" to add one.</p>
        </div>
      ) : viewMode === 'cards' ? (
        <motion.div
          key="habits-cards"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.14, ease: 'easeOut' }}
          className="grid grid-cols-1 md:grid-cols-2 gap-3.5"
        >
          {filteredHabits.map((habit) => {
            const todayLog = todayLogByHabitMap.get(habit.id);
            const count = todayLog?.currentCount ?? 0;
            const isCompleted = todayLog?.completed ?? false;
            const isChecked = selectedIds.has(habit.id);
            const streak = getHabitStreak(habit.id);
            const progressPct = Math.min(100, Math.round((count / Math.max(1, habit.targetCount)) * 100));
            const accentColor = habit.color || 'var(--accent-primary)';

            return (
              <div
                key={habit.id}
                onClick={() => {
                  if (isSelectMode) {
                    toggleSelectId(habit.id);
                  } else {
                    feedback.playClick();
                    setInspectedHabitId(habit.id);
                  }
                }}
                className={`solid-card p-4 sm:p-5 flex flex-col justify-between gap-3.5 rounded-2xl sm:rounded-3xl border transition-colors duration-200 relative overflow-hidden cursor-pointer ${
                  isSelectMode && isChecked
                    ? 'border-rose-500/45 ring-1 ring-rose-500/30'
                    : isCompleted
                    ? 'border-emerald-500/35 ring-1 ring-emerald-500/20'
                    : 'hover:border-white/20'
                }`}
                style={{
                  backgroundColor: 'var(--bg-card)',
                }}
              >
                  {/* Top Row: Habit Icon Badge, Title, Badges & Discreet Delete */}
                  <div className="flex items-start justify-between gap-3 min-w-0">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {isSelectMode && (
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            isChecked
                              ? 'bg-rose-500 border-rose-400 text-white'
                              : 'border-white/25 bg-black/30 text-transparent'
                          }`}
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                      {/* Colored Habit Icon Token */}
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 border"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${accentColor} 18%, transparent)`,
                          borderColor: `color-mix(in srgb, ${accentColor} 32%, transparent)`,
                          color: accentColor,
                        }}
                      >
                        <HabitIconRenderer icon={habit.icon} className="w-4 h-4 stroke-[2.2]" />
                      </div>

                      {/* Title & Metadata Badges */}
                      <div className="flex flex-col min-w-0 flex-1">
                        <span
                          className={`text-sm sm:text-base font-bold tracking-tight truncate block ${
                            isCompleted ? 'line-through text-zinc-400' : 'text-white'
                          }`}
                        >
                          {habit.name}
                        </span>
                        <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400 mt-0.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/6 text-zinc-300">
                            {habit.category}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/6 capitalize">
                            {habit.timeOfDay}
                          </span>
                          {habit.reminderEnabled && (
                            <span className="flex items-center gap-0.5 text-amber-400 font-bold px-1.5 py-0.5 rounded-md bg-amber-400/10 border border-amber-400/20">
                              <Bell className="w-2.5 h-2.5" />
                              {habit.reminderMode === 'random'
                                ? 'Random'
                                : habit.reminderMode === 'interval'
                                ? `Every ${habit.reminderIntervalHours || 2}h`
                                : `${habit.reminderTimes?.length || 1}x`}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Live Flame Streak Pill & Delete Button */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div
                        className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold border tabular-nums"
                        style={{
                          backgroundColor: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
                          color: 'var(--accent-primary)',
                          borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
                        }}
                      >
                        <Flame className="w-3 h-3 fill-current text-amber-500" />
                        <span>{streak}d</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteHabit(habit.id, habit.name);
                        }}
                        className="opacity-65 hover:opacity-100 p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 pressable transition-colors cursor-pointer"
                        title="Delete habit"
                        aria-label="Delete habit"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Middle: Counter & Hairline Progress Track */}
                  <div className="flex flex-col gap-2 pt-1">
                    <div className="flex items-baseline justify-between gap-2 font-mono">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white tabular-nums">
                          {String(count).padStart(2, '0')}
                        </span>
                        <span className="text-xs sm:text-sm text-zinc-400 font-medium tracking-tight">
                          / {String(habit.targetCount).padStart(2, '0')} {habit.unit}
                        </span>
                      </div>

                      <span
                        className="text-xs font-bold tabular-nums"
                        style={{ color: isCompleted ? '#10b981' : accentColor }}
                      >
                        {progressPct}%
                      </span>
                    </div>

                    <div className="w-full bg-white/[0.06] rounded-full h-1.5 overflow-hidden">
                      <motion.div
                        initial={false}
                        animate={{ scaleX: progressPct / 100 }}
                        transition={{ type: 'spring', damping: 28, stiffness: 320 }}
                        className="h-full w-full rounded-full origin-left"
                        style={{
                          backgroundColor: isCompleted ? '#10b981' : accentColor,
                        }}
                      />
                    </div>
                  </div>

                  {/* Bottom: Stepper Controls & Quick Done Toggle */}
                  <div className="flex items-center justify-between pt-2.5 hairline-t">
                    <div className="flex items-center gap-1.5">
                      <GlassButton
                        size="icon"
                        variant="subtle"
                        onClick={(e) => {
                          e.stopPropagation();
                          decrementHabit(habit.id);
                        }}
                        disabled={count <= 0}
                        className="w-8 h-8 rounded-xl disabled:opacity-25"
                        title="Decrease count"
                        aria-label="Decrease count"
                      >
                        <Minus className="w-3 h-3 stroke-[2.5]" />
                      </GlassButton>

                      <GlassButton
                        size="icon"
                        variant="subtle"
                        onClick={(e) => {
                          e.stopPropagation();
                          incrementHabit(habit.id, e);
                        }}
                        className="w-8 h-8 rounded-xl"
                        title="Increase count"
                        aria-label="Increase count"
                      >
                        <Plus className="w-3 h-3 stroke-[2.5]" />
                      </GlassButton>
                    </div>

                    <GlassButton
                      size="sm"
                      variant={isCompleted ? 'subtle' : 'prominent'}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleHabit(habit.id, e);
                      }}
                      className={
                        isCompleted
                          ? 'h-8 px-3 rounded-full border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'h-8 px-3.5 rounded-full'
                      }
                      title={isCompleted ? 'Mark incomplete' : 'Mark done'}
                    >
                      <Check className="w-3 h-3 stroke-[3]" />
                      <span>{isCompleted ? 'Done' : 'Complete'}</span>
                    </GlassButton>
                  </div>
                </div>
              );
            })}
        </motion.div>
      ) : (
        <motion.div
          key="habits-compact"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.14, ease: 'easeOut' }}
          className="flex flex-col gap-3"
        >
          {filteredHabits.map((habit) => {
            const todayLog = todayLogByHabitMap.get(habit.id);
            const count = todayLog?.currentCount ?? 0;
            const isCompleted = todayLog?.completed ?? false;
            const isChecked = selectedIds.has(habit.id);
            const streak = getHabitStreak(habit.id);
            const habitPct = Math.min(100, Math.round((count / Math.max(1, habit.targetCount)) * 100));

            return (
              <div
                key={habit.id}
                onClick={() => {
                  if (isSelectMode) {
                    toggleSelectId(habit.id);
                  } else {
                    feedback.playClick();
                    setInspectedHabitId(habit.id);
                  }
                }}
                className={`solid-card p-4 sm:p-4.5 rounded-2xl border transition-colors flex flex-col gap-3 cursor-pointer hover:border-white/20 ${
                  isSelectMode && isChecked
                    ? 'border-rose-500/45 ring-1 ring-rose-500/30'
                    : isCompleted
                    ? 'border-emerald-500/30'
                    : ''
                }`}
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: isSelectMode && isChecked ? undefined : isCompleted ? 'rgba(16, 185, 129, 0.3)' : 'var(--border-card)',
                }}
              >
                {/* Top Row: Circular Progress Ring, Title & Badges, Streak & Delete */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    {isSelectMode && (
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          isChecked
                            ? 'bg-rose-500 border-rose-400 text-white'
                            : 'border-white/25 bg-black/30 text-transparent'
                        }`}
                      >
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleHabit(habit.id, e);
                      }}
                      className="relative w-11 h-11 shrink-0 rounded-full flex items-center justify-center cursor-pointer pressable"
                      title={isCompleted ? 'Mark incomplete' : 'Mark complete'}
                      aria-label={isCompleted ? 'Mark incomplete' : 'Mark complete'}
                    >
                      <svg className="w-11 h-11 -rotate-90" viewBox="0 0 44 44">
                        <circle
                          cx="22"
                          cy="22"
                          r="18"
                          stroke="currentColor"
                          strokeWidth="3.5"
                          fill="transparent"
                          className="text-white/[0.08]"
                        />
                        <circle
                          cx="22"
                          cy="22"
                          r="18"
                          stroke={isCompleted ? '#10b981' : habit.color || 'var(--accent-primary)'}
                          strokeWidth="3.5"
                          strokeDasharray={113.1}
                          strokeDashoffset={113.1 - (113.1 * (isCompleted ? 100 : habitPct)) / 100}
                          strokeLinecap="round"
                          fill="transparent"
                          className="transition-[stroke-dashoffset] duration-300 ease-out"
                        />
                      </svg>

                      <div className="absolute inset-0 flex items-center justify-center">
                        {isCompleted ? (
                          <Check className="w-5 h-5 text-emerald-400 stroke-[3]" />
                        ) : (
                          <span
                            className="font-mono text-[10px] font-bold tabular-nums"
                            style={{ color: habit.color || 'var(--accent-primary)' }}
                          >
                            {habitPct}%
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="flex flex-col min-w-0 flex-1">
                      <span
                        className={`text-sm sm:text-base font-bold tracking-tight truncate ${
                          isCompleted ? 'line-through text-zinc-400' : 'text-white'
                        }`}
                      >
                        {habit.name}
                      </span>

                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-400 mt-1 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/6 text-zinc-300">
                          {habit.category}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/6 capitalize">
                          {habit.timeOfDay}
                        </span>
                        {habit.reminderEnabled && (
                          <span className="flex items-center gap-1 text-amber-400 font-bold bg-amber-400/10 px-2 py-0.5 rounded-md border border-amber-400/20">
                            <Bell className="w-2.5 h-2.5" />
                            {habit.reminderMode === 'random'
                              ? 'Random'
                              : habit.reminderMode === 'interval'
                              ? `Every ${habit.reminderIntervalHours || 2}h`
                              : `${habit.reminderTimes?.length || 1}x/day`}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Streak Flame & Delete Button */}
                  <div className="flex items-center gap-2 shrink-0">
                    <div
                      className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-mono font-bold border tabular-nums"
                      style={{
                        backgroundColor: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
                        color: 'var(--accent-primary)',
                        borderColor: 'color-mix(in srgb, var(--accent-primary) 26%, transparent)',
                      }}
                    >
                      <Flame className="w-3.5 h-3.5 fill-current text-amber-500" />
                      <span>{streak}d</span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteHabit(habit.id, habit.name);
                      }}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 pressable transition-colors cursor-pointer opacity-65 hover:opacity-100"
                      title="Delete habit"
                      aria-label="Delete habit"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full bg-white/[0.06] rounded-full h-1.5 overflow-hidden">
                  <motion.div
                    initial={false}
                    animate={{ scaleX: isCompleted ? 1 : habitPct / 100 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full w-full rounded-full origin-left"
                    style={{
                      backgroundColor: isCompleted ? '#10b981' : habit.color || 'var(--accent-primary)',
                    }}
                  />
                </div>

                {/* Bottom Row: Stepper Controls & Quick Check-in Button */}
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-1.5 bg-black/40 p-1 rounded-2xl border border-white/8">
                    <GlassButton
                      size="icon"
                      variant="subtle"
                      onClick={(e) => {
                        e.stopPropagation();
                        decrementHabit(habit.id);
                      }}
                      disabled={count <= 0}
                      className="w-7.5 h-7.5 rounded-xl disabled:opacity-25"
                      aria-label="Decrease count"
                    >
                      <Minus className="w-3 h-3 stroke-[2.5]" />
                    </GlassButton>

                    <div className="px-2 min-w-16 text-center">
                      <span className="font-mono text-xs font-bold text-white tabular-nums">
                        {count}
                      </span>
                      <span className="font-mono text-[11px] text-zinc-400 mx-1">/</span>
                      <span className="font-mono text-xs text-zinc-400 tabular-nums">
                        {habit.targetCount} {habit.unit}
                      </span>
                    </div>

                    <GlassButton
                      size="icon"
                      variant="subtle"
                      onClick={(e) => {
                        e.stopPropagation();
                        incrementHabit(habit.id, e);
                      }}
                      className="w-7.5 h-7.5 rounded-xl"
                      aria-label="Increase count"
                    >
                      <Plus className="w-3 h-3 stroke-[2.5]" />
                    </GlassButton>
                  </div>

                  <GlassButton
                    size="sm"
                    variant={isCompleted ? 'subtle' : 'prominent'}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleHabit(habit.id, e);
                    }}
                    className={
                      isCompleted
                        ? 'h-8 px-3 rounded-full border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'h-8 px-3.5 rounded-full'
                    }
                  >
                    <Check className="w-3 h-3 stroke-[2.5]" />
                    <span>{isCompleted ? 'Done' : 'Complete'}</span>
                  </GlassButton>
                </div>
              </div>
            );
          })}
        </motion.div>
      )}

      {/* Per-Habit Analytics & History Sheet */}
      <HabitAnalyticsSheet
        habit={inspectedHabit}
        habitLogs={habitLogs}
        onClose={() => setInspectedHabitId(null)}
        onEdit={(h) => openEditHabitModal(h)}
        onDelete={(h) => handleDeleteHabit(h.id, h.name)}
        onIncrement={(id, e) => incrementHabit(id, e)}
        onDecrement={(id) => decrementHabit(id)}
        onToggle={(id, e) => toggleHabit(id, e)}
      />
    </div>
  );
};
