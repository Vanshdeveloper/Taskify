import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CheckCircle2,
  Plus,
  Flame,
  DollarSign,
  Clock,
  ArrowUpRight,
  Trash2,
  Edit3,
  Search,
  Check,
  ListChecks,
  Timer,
} from 'lucide-react';
import { useAppData, useAppNavigation, useAppSettings } from '../../context/AppContext';
import { formatDateRelative } from '../../db';
import { useTodayString } from '../../hooks/useTodayString';
import { useFocusTimer } from '../../hooks/useFocusTimer';
import { calculateSubtaskProgress } from '../../utils/subtaskUtils';
import { CalendarStrip } from '../ui/CalendarStrip';
import { DotProgressMatrix } from '../ui/DotProgressMatrix';
import { SwipeToComplete } from '../ui/SwipeToComplete';
import { getCategoryTheme } from '../../utils/category';
import { getRandomDeletePrompt } from '../../utils/genz';
import { SectionHeader } from '../ui/SectionHeader';
import { SPRING_LIQUID } from '../../utils/motion';
import { NumberTicker } from '../ui/smooth/NumberTicker';
import { ScrollableCardStack } from '../ui/smooth/ScrollableCardStack';
import { GlassButton } from '../glassyui/GlassButton';
import type { Task } from '../../types';

interface TodayViewProps {
  onOpenSearch?: () => void;
}

const FocusTimeBentoTile: React.FC<{ onOpen: () => void }> = React.memo(({ onOpen }) => {
  const { status, formattedTime } = useFocusTimer();
  const isRunning = status === 'running';

  return (
    <button
      type="button"
      onClick={onOpen}
      className="solid-card px-4 py-3 flex items-center justify-between gap-3 w-full text-left pressable cursor-pointer border"
      style={{
        backgroundColor: 'var(--bg-card)',
        borderColor: isRunning ? 'color-mix(in srgb, var(--accent-primary) 45%, transparent)' : 'var(--border-card)',
      }}
      aria-label="Start Focus Time"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--accent-primary) 16%, transparent)',
            borderColor: 'color-mix(in srgb, var(--accent-primary) 32%, transparent)',
            color: 'var(--accent-primary)',
          }}
        >
          <Timer className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <span className="font-display text-xs font-bold text-white block truncate">Focus Time</span>
          <span className="font-mono text-[11px] text-zinc-400 tabular-nums block truncate">
            {isRunning ? `${formattedTime} running` : `${formattedTime} • Tap to start`}
          </span>
        </div>
      </div>

      <span
        className="px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0"
        style={{
          backgroundColor: 'var(--accent-primary)',
          color: 'var(--accent-foreground, #ffffff)',
        }}
      >
        {isRunning ? 'Active' : 'Start'}
      </span>
    </button>
  );
});

export const TodayView: React.FC<TodayViewProps> = ({ onOpenSearch }) => {
  const { tasks, toggleTask, habits, habitLogs, financeStats, deleteTask } = useAppData();
  const { settings } = useAppSettings();
  const {
    openEditTaskModal,
    setActiveTab,
    openStreaks,
    requestDelete,
    setIsQuickCaptureOpen,
    openPomodoro,
  } = useAppNavigation();

  const todayStr = useTodayString();
  const prevTodayRef = useRef(todayStr);
  const [selectedDate, setSelectedDate] = useState(todayStr);

  useEffect(() => {
    if (prevTodayRef.current !== todayStr) {
      if (selectedDate === prevTodayRef.current) {
        setSelectedDate(todayStr);
      }
      prevTodayRef.current = todayStr;
    }
  }, [todayStr, selectedDate]);

  // Filter tasks for selected date with pending items prioritized
  const dateTasks = useMemo(() => {
    const list = tasks.filter(
      (t) => t.dueDate === selectedDate || (t.status !== 'completed' && t.dueDate < selectedDate)
    );
    return list.sort((a, b) => {
      if (a.status === b.status) return 0;
      return a.status === 'completed' ? 1 : -1;
    });
  }, [tasks, selectedDate]);

  const completedDateCount = useMemo(() => {
    return dateTasks.filter((t) => t.status === 'completed').length;
  }, [dateTasks]);

  // Limit to ONLY 3 tasks for Home/Today section as requested
  const displayedTasks = useMemo(() => dateTasks.slice(0, 3), [dateTasks]);

  const habitsDoneToday = useMemo(() => {
    return habitLogs.filter((l) => l.date === selectedDate && l.completed).length;
  }, [habitLogs, selectedDate]);

  const pendingTaskDates = useMemo(() => {
    return tasks.filter((t) => t.status !== 'completed').map((t) => t.dueDate);
  }, [tasks]);

  const handleDeleteTask = (taskId: string, title: string) => {
    const prompt = getRandomDeletePrompt('task', title);
    requestDelete({
      title: prompt.title,
      message: prompt.message,
      confirmText: prompt.confirmText,
      cancelText: prompt.cancelText,
      onConfirm: () => deleteTask(taskId),
    });
  };

  const getTaskCardKey = useCallback((task: Task) => task.id, []);

  const renderTaskStackCard = useCallback(
    (task: Task) => (
      <div
        className="solid-card p-5 sm:p-6 shadow-md relative overflow-hidden flex flex-col justify-between flex-1 h-full border"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-card)',
        }}
      >
        {/* Top Row: User Avatar, Category & Time Pill */}
        <div className="flex items-center justify-between shrink-0 gap-2">
          <div className="flex items-center gap-2">
            <div
              className="w-8 h-8 rounded-full border flex items-center justify-center text-xs font-bold shadow-sm"
              style={{
                backgroundColor: 'var(--accent-primary)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--accent-foreground, #ffffff)',
              }}
            >
              {settings.userName.charAt(0) || 'U'}
            </div>
            <span className="text-xs font-mono font-bold text-zinc-400">
              {task.category}
            </span>
          </div>

          <div
            className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-medium border"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Clock className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
            <span>{task.dueTime ? task.dueTime : '02:00 PM'}</span>
          </div>
        </div>

        {/* Title & Priority Badge */}
        <div className="my-3 flex-1 min-h-0 flex flex-col justify-center">
          <span
            className="inline-block self-start px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider mb-1.5 shadow-sm"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-foreground, #ffffff)',
            }}
          >
            {task.priority}
          </span>
          <h3 className="font-display text-xl sm:text-2xl font-black tracking-tight leading-snug text-white line-clamp-2 break-words">
            {task.title}
          </h3>
          {task.description && (
            <p className="text-xs text-zinc-400 mt-1 line-clamp-1">
              {task.description}
            </p>
          )}
        </div>

        {/* Bottom Row: Interactive Swipe-to-Complete Slider + Edit */}
        <div className="flex items-center gap-2.5 shrink-0 pt-1">
          <div className="flex-1 min-w-0">
            <SwipeToComplete
              key={task.id}
              isCompleted={task.status === 'completed'}
              onComplete={() => toggleTask(task.id)}
            />
          </div>
          <button
            type="button"
            onClick={() => openEditTaskModal(task)}
            className="w-11 h-11 rounded-full flex items-center justify-center pressable shrink-0 border cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-primary)',
              borderColor: 'var(--border-card)',
            }}
            title="Edit Objective"
          >
            <Edit3 className="w-4 h-4" />
          </button>
        </div>
      </div>
    ),
    [settings.userName, toggleTask, openEditTaskModal]
  );

  return (
    <div className="flex flex-col gap-6 max-w-5xl mx-auto w-full pb-28 sm:pb-20 md:pb-12 select-none relative z-10">
      {/* 1. Standardized Section Header */}
      <SectionHeader
        title={settings.userName ? `Welcome, ${settings.userName}` : 'Today'}
        subtitle={new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}
        actions={
          <>
            <GlassButton
              size="icon"
              variant="standard"
              onClick={onOpenSearch || (() => setActiveTab('tasks'))}
              title="Universal Search & Command (Cmd+K)"
              aria-label="Universal Search"
            >
              <Search className="w-3.5 h-3.5" />
            </GlassButton>

            <GlassButton
              size="icon"
              variant="prominent"
              onClick={() => setIsQuickCaptureOpen(true)}
              className="hidden sm:inline-flex rounded-full"
              title="Quick Capture (+)"
              aria-label="Quick Capture"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
            </GlassButton>
          </>
        }
      />

      {/* 2. Interactive Calendar Strip (Autoselected Today, Zero Required Scroll) */}
      <div className="solid-card p-3.5 sm:p-4 shadow-xl" style={{ backgroundColor: 'var(--bg-card)' }}>
        <CalendarStrip
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
          taskDates={pendingTaskDates}
        />
      </div>

      {/* 3. Bento Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
        {/* Top Focus Task Hero Stack (7 cols on desktop & tablet) */}
        <div className="md:col-span-7 flex flex-col">
          {dateTasks.length > 0 ? (
            <ScrollableCardStack
              items={dateTasks}
              getKey={getTaskCardKey}
              resetKey={selectedDate}
              minHeight={dateTasks.length > 1 ? 268 : 276}
              frameOffset={-10}
              scaleFactor={0.04}
              visibleDepth={3}
              renderCard={renderTaskStackCard}
            />
          ) : (
            <div
              className="solid-card p-6 flex flex-col items-center justify-center flex-1 min-h-[270px] text-center"
              style={{ backgroundColor: 'var(--bg-card)' }}
            >
              <CheckCircle2 className="w-10 h-10 stroke-[1.5] mb-2" style={{ color: 'var(--accent-primary)' }} />
              <span className="font-display text-sm font-semibold text-white">All clear for today!</span>
              <p className="text-xs text-zinc-400 mt-1">Enjoy the mental space or plan ahead.</p>
            </div>
          )}
        </div>

        {/* Right Bento Column: 10-Dot Progress Matrix & Safe Spend + Habits (5 cols) */}
        <div className="md:col-span-5 flex flex-col justify-between gap-3.5">
          {/* Dot Progress Matrix */}
          <DotProgressMatrix
            completed={completedDateCount}
            total={dateTasks.length || 1}
            label="today's tasks goal"
            dotColor="var(--accent-primary)"
          />

          {/* Quick Focus Time Start Tile */}
          <FocusTimeBentoTile onOpen={openPomodoro} />

          {/* Safe Spend & Daily Habit Streaks Side-by-Side in 2-column grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-w-0">
            {/* Safe Spend & Daily Cashflow */}
            <div
              onClick={() => setActiveTab('finance')}
              className="solid-card p-4 sm:p-4.5 cursor-pointer flex flex-col justify-between h-full pressable min-w-0 overflow-hidden"
              style={{ backgroundColor: 'var(--bg-card)' }}
            >
              <div className="flex items-center justify-between text-xs text-zinc-400 gap-1 min-w-0">
                <span className="font-display font-medium text-zinc-300 truncate">Safe Spend</span>
                <DollarSign className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
              </div>
              <div className="mt-2 flex flex-col font-mono tabular-nums min-w-0">
                <span
                  className="font-display font-bold truncate block min-w-0 max-w-full text-2xl sm:text-3xl"
                  style={{ color: 'var(--accent-primary)' }}
                >
                  <NumberTicker value={Math.round(financeStats.dailySafeToSpend)} prefix={settings.currency} />
                </span>
                {(() => {
                  const spentStr = `Spent: ${settings.currency}${financeStats.todaySpend.toFixed(2)}`;
                  return (
                    <span
                      className="text-[11px] text-zinc-500 mt-0.5 truncate block max-w-full"
                      title={spentStr}
                    >
                      {spentStr}
                    </span>
                  );
                })()}
              </div>
            </div>

            {/* Daily Habit Streaks Quick Pulse */}
            <div
              onClick={openStreaks}
              className="solid-card p-4 sm:p-4.5 cursor-pointer flex flex-col justify-between h-full pressable min-w-0 overflow-hidden"
              style={{ backgroundColor: 'var(--bg-card)' }}
            >
              <div className="flex items-center justify-between text-xs text-zinc-400 gap-1 min-w-0">
                <span className="font-display font-medium text-zinc-300 truncate">Habit Streaks</span>
                <Flame className="w-3.5 h-3.5 shrink-0 text-amber-500" />
              </div>
              <div className="mt-2 flex flex-col font-mono tabular-nums min-w-0">
                <span className="font-display text-2xl sm:text-3xl font-bold truncate block" style={{ color: 'var(--accent-secondary)' }}>
                  <NumberTicker value={habitsDoneToday} />/{habits.length || 0}
                </span>
                <span className="text-[11px] text-zinc-500 mt-0.5 truncate block">
                  {habits.length > 0 && habitsDoneToday === habits.length
                    ? 'All routines logged'
                    : 'routines checked'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Creative Task Management Block (Capped at 3 tasks, with "View all" redirection) */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <h3 className="font-display text-[15px] sm:text-base font-bold text-white tracking-tight whitespace-nowrap truncate">
              Task Management
            </h3>
            <span className="text-[11px] sm:text-xs px-2 sm:px-2.5 py-0.5 rounded-full bg-white/[0.04] text-zinc-400 font-mono border border-white/6 whitespace-nowrap shrink-0">
              <span className="sm:hidden">
                {displayedTasks.length}/{dateTasks.length}
              </span>
              <span className="hidden sm:inline">
                Showing {displayedTasks.length} of {dateTasks.length}
              </span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('tasks')}
            className="text-xs text-zinc-400 hover:text-white font-medium flex items-center gap-1 pressable whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>View all</span>
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        {/* Creative Bento Milestone Cards for Today's Tasks */}
        {displayedTasks.length === 0 ? (
          <div
            className="solid-card p-8 text-center flex flex-col items-center justify-center border shadow-xl"
            style={{ backgroundColor: 'var(--bg-card)' }}
          >
            <CheckCircle2 className="w-8 h-8 stroke-[1.5] mb-2" style={{ color: 'var(--accent-primary)' }} />
            <span className="font-display text-sm font-semibold text-white">No tasks scheduled for today</span>
            <p className="text-xs text-zinc-400 mt-1">Tap + to add a quick objective or enjoy your day.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <AnimatePresence mode="popLayout">
              {displayedTasks.map((task) => {
                const isDone = task.status === 'completed';
                const catTheme = getCategoryTheme(task.category);

                return (
                  <motion.div
                    layout="position"
                    key={task.id}
                    initial={{ opacity: 0, scale: 0.96, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.18 } }}
                    transition={SPRING_LIQUID}
                    onClick={() => openEditTaskModal(task)}
                    className={`solid-card p-4 rounded-2xl flex flex-col justify-between shadow-xl border relative group hover:border-white/20 cursor-pointer transition-[border-color,background-color,opacity] duration-200 ${
                      isDone ? 'opacity-65' : ''
                    }`}
                    style={{ backgroundColor: 'var(--bg-card)' }}
                  >
                    <div>
                      {/* Top Badges */}
                      <div className="flex items-center justify-between gap-1 mb-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md border"
                            style={{
                              backgroundColor: catTheme.bg,
                              color: catTheme.text,
                              borderColor: catTheme.border,
                            }}
                          >
                            {task.category}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border font-mono priority-badge ${
                              task.priority === 'urgent'
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/30 priority-urgent'
                                : task.priority === 'high'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/30 priority-high'
                                : 'bg-black/30 text-zinc-400 border-white/6 priority-medium'
                            }`}
                          >
                            ^ {task.priority}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteTask(task.id, task.title);
                          }}
                          className="opacity-40 group-hover:opacity-100 p-1 rounded-md text-zinc-500 hover:text-rose-400 pressable transition-opacity cursor-pointer"
                          title="Delete task"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Title & Description */}
                      <h4
                        className={`font-display text-sm font-bold tracking-tight leading-snug line-clamp-2 ${
                          isDone ? 'line-through text-zinc-500' : 'text-white'
                        }`}
                      >
                        {task.title}
                      </h4>
                      {task.description && (
                        <p className="text-[11px] text-zinc-400 mt-1 line-clamp-2 font-body">
                          {task.description}
                        </p>
                      )}

                      {/* Checklist Progress Indicator */}
                      {task.subtasks && task.subtasks.length > 0 && (() => {
                        const metrics = calculateSubtaskProgress(task.subtasks);
                        const isFinished = isDone || metrics.isAllDone;
                        return (
                          <div className="mt-2 pt-1.5 hairline-t flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <ListChecks className={`w-3 h-3 shrink-0 ${isFinished ? 'text-emerald-400' : 'text-zinc-400'}`} />
                              <span className={`text-[10px] font-mono font-medium truncate ${isFinished ? 'text-emerald-400 font-bold' : 'text-zinc-400'}`}>
                                {isFinished ? `✓ All ${metrics.total} steps done` : `${metrics.completed}/${metrics.total} steps`}
                              </span>
                            </div>
                            <div className="w-12 h-1 rounded-full bg-white/10 overflow-hidden shrink-0">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: isFinished ? '100%' : `${metrics.percent}%`,
                                  backgroundColor: isFinished ? '#34d399' : 'var(--accent-primary)',
                                }}
                              />
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Bottom Row */}
                    <div className="pt-3 mt-3 hairline-t flex items-center justify-between">
                      <div className="flex items-center gap-1 text-[10px] font-mono text-zinc-400">
                        <Clock className="w-3 h-3 text-zinc-500" />
                        <span>
                          {formatDateRelative(task.dueDate)}
                          {task.dueTime ? ` • ${task.dueTime}` : ''}
                        </span>
                      </div>

                      <GlassButton
                        size="sm"
                        variant={isDone ? 'subtle' : 'standard'}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTask(task.id, e);
                        }}
                        className={`h-8 px-3 rounded-full text-[11px] font-bold ${
                          isDone ? 'bg-emerald-500/18 text-emerald-300 border-emerald-500/35' : ''
                        }`}
                      >
                        <Check className="w-3 h-3 stroke-[2.5]" />
                        <span>{isDone ? 'Done' : 'Mark Done'}</span>
                      </GlassButton>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </section>
    </div>
  );
};
