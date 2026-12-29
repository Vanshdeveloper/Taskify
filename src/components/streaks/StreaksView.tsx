import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, Shield, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useTodayString } from '../../hooks/useTodayString';
import { formatLocalDate } from '../../utils/date';
import { StreakHeatmap } from '../habits/StreakHeatmap';
import { HabitIconRenderer } from '../habits/HabitIconRenderer';
import { feedback } from '../../utils/feedback';
import { NumberTicker } from '../ui/smooth/NumberTicker';
import { GlassButton } from '../glassyui/GlassButton';
import { SIGNATURE_TRANSITIONS } from '../../utils/motion';

interface StreaksViewProps {
  onClose?: () => void;
}

const NEXT_MILESTONES = [7, 14, 21, 30, 60, 100, 180, 365];

function computeBestStreak(completedDates: Set<string>, frozenSet: Set<string>): number {
  if (completedDates.size === 0) return 0;
  const allDates = Array.from(new Set([...completedDates, ...frozenSet])).sort();
  let best = 0;
  let run = 0;
  let prevMs: number | null = null;
  let runHasCompletion = false;

  for (const dateStr of allDates) {
    const ms = new Date(dateStr + 'T12:00:00').getTime();
    const isCompleted = completedDates.has(dateStr);
    const isConsecutive = prevMs !== null && Math.round((ms - prevMs) / 86_400_000) === 1;

    if (isConsecutive) {
      if (isCompleted) {
        run += 1;
        runHasCompletion = true;
      } else if (runHasCompletion) {
        // Shield bridges the gap without artificially inflating completed streak count
      }
    } else if (isCompleted) {
      run = 1;
      runHasCompletion = true;
    } else {
      run = 0;
      runHasCompletion = false;
    }

    if (run > best) best = run;
    prevMs = ms;
  }

  return best;
}

export const StreaksView: React.FC<StreaksViewProps> = ({ onClose }) => {
  const {
    habits,
    habitLogs,
    setActiveTab,
    getHabitStreak,
    freezeShields,
    frozenDates,
    activateFreezeShield,
  } = useApp();
  const todayStr = useTodayString();
  const frozenSet = useMemo(() => new Set(frozenDates), [frozenDates]);
  const isTodayProtected = frozenSet.has(todayStr);

  const [shieldNotice, setShieldNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const completedByHabit = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const log of habitLogs) {
      if (!log.completed) continue;
      let set = map.get(log.habitId);
      if (!set) {
        set = new Set<string>();
        map.set(log.habitId, set);
      }
      set.add(log.date);
    }
    return map;
  }, [habitLogs]);

  // Build current Mon-Sun week for both hero rhythm and per-habit mini dots
  const weekDays = useMemo(() => {
    const today = new Date(todayStr + 'T12:00:00');
    const offset = (today.getDay() + 6) % 7; // Mon = 0
    const monday = new Date(today);
    monday.setDate(today.getDate() - offset);
    const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

    return labels.map((label, idx) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + idx);
      const dateStr = formatLocalDate(d);
      return {
        label,
        dateStr,
        isToday: dateStr === todayStr,
        isFuture: dateStr > todayStr,
        isFrozen: frozenSet.has(dateStr),
      };
    });
  }, [todayStr, frozenSet]);

  const habitRows = useMemo(() => {
    return habits
      .map((habit) => {
        const doneDates = completedByHabit.get(habit.id) ?? new Set<string>();
        const current = getHabitStreak(habit.id);
        const best = Math.max(current, computeBestStreak(doneDates, frozenSet));
        const doneToday = doneDates.has(todayStr);
        return {
          habit,
          current,
          best,
          doneToday,
          week: weekDays.map((day) => ({
            ...day,
            done: doneDates.has(day.dateStr),
          })),
        };
      })
      .sort((a, b) => {
        if (b.current !== a.current) return b.current - a.current;
        if (b.best !== a.best) return b.best - a.best;
        return a.habit.name.localeCompare(b.habit.name);
      });
  }, [habits, completedByHabit, getHabitStreak, frozenSet, todayStr, weekDays]);

  const maxStreak = habitRows.reduce((max, r) => Math.max(max, r.current), 0);
  const allTimeBest = habitRows.reduce((max, r) => Math.max(max, r.best), 0);
  const doneTodayCount = habitRows.filter((r) => r.doneToday).length;
  const nextMilestone = NEXT_MILESTONES.find((m) => m > maxStreak) ?? maxStreak;
  const milestonePct = nextMilestone > 0 ? Math.min(100, Math.round((maxStreak / nextMilestone) * 100)) : 0;

  const weekRhythm = useMemo(() => {
    const total = Math.max(1, habits.length);
    return weekDays.map((day) => {
      let doneCount = 0;
      if (!day.isFuture) {
        for (const h of habits) {
          if (completedByHabit.get(h.id)?.has(day.dateStr)) {
            doneCount += 1;
          }
        }
      }
      return {
        ...day,
        doneCount,
        ratio: habits.length > 0 ? doneCount / total : 0,
      };
    });
  }, [weekDays, habits, completedByHabit]);

  const handleUseShield = async () => {
    const result = await activateFreezeShield(todayStr);
    if (!result.ok) {
      setShieldNotice(
        result.reason === 'already-protected'
          ? 'Today is already protected.'
          : 'No Freeze Shields left.'
      );
    } else {
      feedback.playSuccessChime();
      setShieldNotice('Today is protected by a Freeze Shield.');
    }
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setShieldNotice(null), 3000);
  };

  const handleBack = () => {
    onClose?.();
    setActiveTab('today');
  };

  return (
    <div className="flex flex-col gap-4 sm:gap-5 max-w-4xl mx-auto w-full pb-28 sm:pb-20 md:pb-12 select-none relative z-10">
      {/* Header Row: Back + Compact Freeze Shield Action */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <GlassButton
          size="sm"
          variant="standard"
          onClick={handleBack}
          className="h-8 sm:h-9 px-3 sm:px-3.5 rounded-full text-[11px] sm:text-xs whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          <span>Back</span>
        </GlassButton>

        <button
          type="button"
          disabled={freezeShields <= 0 || isTodayProtected}
          onClick={handleUseShield}
          className="h-8 sm:h-9 px-3 sm:px-3.5 rounded-full text-[11px] sm:text-xs font-semibold border inline-flex items-center justify-center gap-1.5 pressable transition-colors cursor-pointer disabled:cursor-default disabled:opacity-75 whitespace-nowrap shrink-0"
          style={{
            backgroundColor: isTodayProtected ? 'rgba(16, 185, 129, 0.12)' : 'var(--bg-card)',
            borderColor: isTodayProtected ? 'rgba(16, 185, 129, 0.32)' : 'var(--border-card)',
            color: isTodayProtected ? '#34d399' : '#e4e4e7',
          }}
        >
          {isTodayProtected ? (
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Shield className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          )}
          <span>
            {isTodayProtected
              ? 'Protected today'
              : freezeShields > 0
              ? `Shield (${freezeShields})`
              : 'No shields'}
          </span>
        </button>
      </div>

      {/* Inline Shield Notice */}
      <AnimatePresence initial={false}>
        {shieldNotice && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={SIGNATURE_TRANSITIONS.micro}
            className="px-3.5 py-2.5 rounded-xl border border-sky-500/25 bg-sky-500/10 text-sky-300 text-xs font-medium flex items-center gap-2"
          >
            <Shield className="w-3.5 h-3.5 shrink-0" />
            <span>{shieldNotice}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Primary Hero: Current Streak + 7-Day Rhythm */}
      <section
        className="solid-card p-5 sm:p-7 border grid grid-cols-1 md:grid-cols-12 gap-6 items-end"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-card)' }}
      >
        <div className="md:col-span-6 flex flex-col gap-3 min-w-0">
          <div className="flex items-baseline gap-2.5">
            <span className="font-display text-6xl sm:text-7xl font-black text-white tracking-tight tabular-nums leading-none">
              <NumberTicker value={maxStreak} />
            </span>
            <span className="text-sm sm:text-base font-medium text-zinc-400">
              {maxStreak === 1 ? 'day' : 'days'}
            </span>
          </div>

          <p className="text-xs text-zinc-400 font-mono tabular-nums">
            {habits.length > 0
              ? `${doneTodayCount}/${habits.length} done today · best ${allTimeBest}d`
              : 'Add a habit to start a streak'}
          </p>

          {habits.length > 0 && (
            <div className="flex items-center gap-2.5 pt-1 max-w-xs">
              <div className="flex-1 h-1 rounded-full bg-white/[0.08] overflow-hidden">
                <motion.div
                  initial={false}
                  animate={{ scaleX: milestonePct / 100 }}
                  transition={SIGNATURE_TRANSITIONS.sheet}
                  className="h-full w-full rounded-full origin-left"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                />
              </div>
              <span className="text-[10px] font-mono text-zinc-500 tabular-nums whitespace-nowrap shrink-0">
                {maxStreak}/{nextMilestone}d
              </span>
            </div>
          )}
        </div>

        {/* This Week Rhythm */}
        <div className="md:col-span-6 flex flex-col gap-2.5 md:pl-4 md:border-l md:border-white/[0.07]">
          <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
            This week
          </span>
          <div className="grid grid-cols-7 gap-2 items-end h-20">
            {weekRhythm.map((day) => {
              const barScale = day.isFuture
                ? 0
                : day.doneCount > 0
                ? Math.max(0.18, day.ratio)
                : day.isFrozen
                ? 0.28
                : 0.06;
              return (
                <div
                  key={day.dateStr}
                  className="flex flex-col items-center justify-end gap-1.5 h-full"
                  title={
                    day.isFrozen
                      ? `${day.dateStr}: Protected`
                      : `${day.dateStr}: ${day.doneCount}/${habits.length}`
                  }
                >
                  <div className="w-full max-w-[26px] flex-1 rounded-lg bg-white/[0.04] overflow-hidden flex items-end">
                    <div
                      className="w-full h-full rounded-lg origin-bottom transition-transform duration-300 ease-out"
                      style={{
                        transform: `scaleY(${barScale})`,
                        backgroundColor: day.isFrozen
                          ? '#38bdf8'
                          : day.doneCount > 0
                          ? 'var(--accent-primary)'
                          : 'rgba(255, 255, 255, 0.14)',
                        opacity: day.doneCount > 0 || day.isFrozen ? (day.isToday ? 1 : 0.78) : 0.5,
                      }}
                    />
                  </div>
                  <span
                    className={`text-[10px] font-mono leading-none ${
                      day.isToday ? 'text-white font-bold' : 'text-zinc-500'
                    }`}
                  >
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Per-Habit Active Streaks */}
      {habitRows.length > 0 && (
        <section
          className="solid-card border overflow-hidden"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-card)' }}
        >
          <div className="px-4 sm:px-5 py-3 hairline-b flex items-center justify-between">
            <h2 className="font-display text-xs font-bold uppercase tracking-wider text-zinc-400">
              Habits
            </h2>
            <span className="text-[10px] font-mono text-zinc-500">M – S</span>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {habitRows.map(({ habit, current, best, week }) => (
              <div
                key={habit.id}
                className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 min-w-0"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div
                    className="w-8 h-8 rounded-xl border border-white/[0.08] bg-white/[0.03] flex items-center justify-center shrink-0"
                    style={{ color: habit.color || 'var(--accent-primary)' }}
                  >
                    <HabitIconRenderer icon={habit.icon} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                    <span className="text-xs sm:text-sm font-semibold text-white truncate">
                      {habit.name}
                    </span>

                    {/* 7-Day Mini Rhythm Dots (under title on phones so names stay readable, inline on sm+) */}
                    <div className="flex items-center gap-1.5 sm:gap-1 shrink-0" aria-hidden="true">
                      {week.map((day) => (
                        <span
                          key={day.dateStr}
                          className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full transition-colors ${
                            day.isToday && !day.done && !day.isFrozen
                              ? 'ring-1 ring-white/35'
                              : ''
                          }`}
                          style={{
                            backgroundColor: day.done
                              ? 'var(--accent-primary)'
                              : day.isFrozen
                              ? '#38bdf8'
                              : day.isFuture
                              ? 'rgba(255,255,255,0.06)'
                              : 'rgba(255,255,255,0.14)',
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="w-11 text-right shrink-0 font-mono tabular-nums leading-tight">
                  <span className="text-xs sm:text-sm font-bold text-white block">
                    {current}d
                  </span>
                  <span className="text-[10px] text-zinc-500 block">
                    {best}d
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 14-Week Consistency Heatmap */}
      <StreakHeatmap
        habitLogs={habitLogs}
        habitTitle="14-Week Consistency"
        accentColor="var(--accent-primary)"
      />
    </div>
  );
};
