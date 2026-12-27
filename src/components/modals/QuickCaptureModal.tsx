import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CheckCircle2,
  Wallet,
  Repeat,
  X,
  ArrowRight,
  Bell,
  Plus,
  Trash2,
  Sunrise,
  Sun,
  Moon,
  Clock,
} from 'lucide-react';
import { useAppData, useAppNavigation, useAppSettings } from '../../context/AppContext';
import { getTodayString } from '../../db';
import type { Priority, HabitTimeOfDay, ReminderPreset, TransactionType, PaymentMethod, Subtask } from '../../types';
import { parseNaturalTaskInput } from '../../utils/taskParser';
import { formatRecurrenceLabel } from '../../utils/taskRecurrence';
import { consumeQuickCapturePrefill } from '../../utils/quickCaptureBridge';
import { CustomDatePicker } from '../ui/CustomDatePicker';
import { CustomTimePicker } from '../ui/CustomTimePicker';
import { CustomSelect } from '../ui/CustomSelect';
import { SubtaskList } from '../tasks/SubtaskList';
import { feedback } from '../../utils/feedback';
import {
  calculateTaskReminderTime,
  generateDefaultReminderTimes,
  requestNotificationPermission,
} from '../../utils/reminder';
import { HABIT_ICON_OPTIONS } from '../habits/HabitIconRenderer';
import { getEmptyFieldError } from '../../utils/genz';
import { isDesktopPointerEnvironment } from '../../utils/platform';
import { GlassSheet } from '../glassyui/GlassSheet';
import { GlassButton } from '../glassyui/GlassButton';
import { SIGNATURE_TRANSITIONS } from '../../utils/motion';

const dismissActiveKeyboard = () => {
  if (typeof document === 'undefined') return;
  const activeEl = document.activeElement as HTMLElement | null;
  if (activeEl && typeof activeEl.blur === 'function') {
    activeEl.blur();
  }
};

export const QuickCaptureModal: React.FC = () => {
  const { isQuickCaptureOpen, setIsQuickCaptureOpen } = useAppNavigation();

  const handleClose = useCallback(() => {
    dismissActiveKeyboard();
    setIsQuickCaptureOpen(false);
  }, [setIsQuickCaptureOpen]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isQuickCaptureOpen && (
        <GlassSheet onClose={handleClose} maxWidthClass="max-w-lg">
          <QuickCaptureSheetContent onClose={handleClose} />
        </GlassSheet>
      )}
    </AnimatePresence>,
    document.body
  );
};

const QuickCaptureSheetContent: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { addTask, addHabit, addTransaction, addScratchCard, tasks } = useAppData();
  const { settings } = useAppSettings();
  const [activeType, setActiveType] = useState<'task' | 'habit' | 'finance'>('task');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [hasSharedPrefill, setHasSharedPrefill] = useState(false);
  const taskTitleInputRef = useRef<HTMLInputElement>(null);
  const habitNameInputRef = useRef<HTMLInputElement>(null);
  const txAmountInputRef = useRef<HTMLInputElement>(null);
  const today = getTodayString();

  // Task form state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskDueDate, setTaskDueDate] = useState(today);
  const [taskDueTime, setTaskDueTime] = useState('');
  const [taskPriority, setTaskPriority] = useState<Priority>('medium');
  const [taskCategory, setTaskCategory] = useState('Work');
  const [taskReminderEnabled, setTaskReminderEnabled] = useState(false);
  const [taskReminderPreset, setTaskReminderPreset] = useState<ReminderPreset>('at_due');
  const [taskReminderTime, setTaskReminderTime] = useState('');
  const [taskSubtasks, setTaskSubtasks] = useState<Subtask[]>([]);

  // Habit form state
  const [habitName, setHabitName] = useState('');
  const [habitCategory, setHabitCategory] = useState('Health');
  const [habitTarget, setHabitTarget] = useState('1');
  const [habitUnit, setHabitUnit] = useState('times');
  const [habitTimeOfDay, setHabitTimeOfDay] = useState<HabitTimeOfDay>('morning');
  const [habitColor, setHabitColor] = useState('#f26a36');
  const [habitIcon, setHabitIcon] = useState('target');
  const [habitReminderEnabled, setHabitReminderEnabled] = useState(false);
  const [habitReminderFreq, setHabitReminderFreq] = useState(1);
  const [habitReminderTimes, setHabitReminderTimes] = useState<string[]>(['09:00']);

  // Finance form state
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txDescription, setTxDescription] = useState('');
  const [txCategory, setTxCategory] = useState('Food & Dining');
  const [txDate, setTxDate] = useState(today);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card');

  // Categories & Options
  const taskCategories = useMemo(
    () =>
      Array.from(
        new Set(['Work', 'Personal', 'Study', 'Fitness', ...tasks.map((t) => t.category)])
      ).filter(Boolean),
    [tasks]
  );

  const habitCategories = ['Health', 'Intellect', 'Fitness', 'Productivity', 'Mindset', 'Creative'];

  const habitColors = [
    { name: 'Terracotta', hex: '#f26a36' },
    { name: 'Ochre', hex: '#e5a42f' },
    { name: 'Matcha', hex: '#7da04a' },
    { name: 'Rose', hex: '#d6798c' },
    { name: 'Cobalt', hex: '#3b82f6' },
  ];

  const expenseCategories = [
    'Food & Dining',
    'Groceries',
    'Transport',
    'Housing',
    'Utilities',
    'Entertainment',
    'Health',
    'Shopping',
    'Other',
  ];

  const incomeCategories = ['Salary', 'Freelance', 'Investment', 'Gift', 'Other'];

  const paymentMethods = [
    { value: 'card', label: 'Credit/Debit Card' },
    { value: 'apple_pay', label: 'Mobile Wallet' },
    { value: 'cash', label: 'Cash' },
    { value: 'transfer', label: 'Bank Transfer' },
    { value: 'other', label: 'Other' },
  ];

  // Consume shared content from Android "Share to Taskify" intent if present
  useEffect(() => {
    const prefill = consumeQuickCapturePrefill();
    if (!prefill) return;
    setActiveType('task');
    if (prefill.title) setTaskTitle(prefill.title);
    if (prefill.description) setTaskDescription(prefill.description);
    setHasSharedPrefill(true);
  }, []);

  const parsedTaskPreview = useMemo(
    () => (activeType === 'task' ? parseNaturalTaskInput(taskTitle) : null),
    [activeType, taskTitle]
  );

  // Desktop-only autofocus when modal mounts or switches entry type (never pop phone keyboard)
  useEffect(() => {
    if (!isDesktopPointerEnvironment()) return;
    const timer = setTimeout(() => {
      if (activeType === 'task') {
        taskTitleInputRef.current?.focus();
      } else if (activeType === 'habit') {
        habitNameInputRef.current?.focus();
      } else {
        txAmountInputRef.current?.focus();
      }
    }, 70);
    return () => clearTimeout(timer);
  }, [activeType]);

  const handleTaskDueTimeChange = (nextTime: string) => {
    setTaskDueTime(nextTime);
    if (taskReminderEnabled && taskReminderPreset !== 'custom') {
      setTaskReminderTime(calculateTaskReminderTime(nextTime, taskReminderPreset, taskReminderTime));
    }
  };

  // Task reminder handlers
  const handleToggleTaskReminder = async () => {
    feedback.playClick();
    const next = !taskReminderEnabled;
    setTaskReminderEnabled(next);
    if (next) {
      await requestNotificationPermission();
      if (!taskReminderTime && taskDueTime) {
        setTaskReminderTime(taskDueTime);
      }
    }
  };

  const handleTaskPresetSelect = (preset: ReminderPreset) => {
    feedback.playClick();
    setTaskReminderPreset(preset);
    const computed = calculateTaskReminderTime(taskDueTime, preset, taskReminderTime);
    setTaskReminderTime(computed);
  };

  // Habit reminder handlers
  const handleToggleHabitReminder = async () => {
    feedback.playClick();
    const next = !habitReminderEnabled;
    setHabitReminderEnabled(next);
    if (next) {
      await requestNotificationPermission();
      if (!habitReminderTimes.length) {
        setHabitReminderTimes(generateDefaultReminderTimes(habitReminderFreq));
      }
    }
  };

  const handleSelectHabitFreq = (count: number) => {
    feedback.playClick();
    setHabitReminderFreq(count);
    setHabitReminderTimes(generateDefaultReminderTimes(count));
  };

  const handleUpdateHabitTimeSlot = (index: number, newTime: string) => {
    const updated = [...habitReminderTimes];
    updated[index] = newTime || '09:00';
    setHabitReminderTimes(updated);
  };

  const handleRemoveHabitTimeSlot = (index: number) => {
    feedback.playClick();
    const updated = habitReminderTimes.filter((_, idx) => idx !== index);
    const finalTimes = updated.length ? updated : ['09:00'];
    setHabitReminderTimes(finalTimes);
    setHabitReminderFreq(Math.max(1, finalTimes.length));
  };

  const handleAddHabitTimeSlot = () => {
    if (habitReminderTimes.length >= 5) return;
    feedback.playClick();
    const defaults = ['09:00', '12:00', '15:00', '18:00', '21:00'];
    const nextTime = defaults[habitReminderTimes.length] || '12:00';
    const updated = [...habitReminderTimes, nextTime];
    setHabitReminderTimes(updated);
    setHabitReminderFreq(updated.length);
  };

  // Submission handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (activeType === 'task') {
      if (!taskTitle.trim()) {
        feedback.playClick();
        setValidationError(getEmptyFieldError('task_title'));
        return;
      }
      dismissActiveKeyboard();
      const parsed = parseNaturalTaskInput(taskTitle);
      const finalTitle = parsed.hasTokens ? parsed.title : taskTitle.trim();
      const finalDueDate = parsed.dueDate || taskDueDate || today;
      const finalDueTime = parsed.dueTime || taskDueTime || undefined;
      const finalCategory = parsed.category || taskCategory.trim() || 'General';
      const finalPriority = parsed.priority || taskPriority;
      const computedReminderTime = taskReminderEnabled
        ? calculateTaskReminderTime(finalDueTime || '', taskReminderPreset, taskReminderTime)
        : undefined;

      await addTask({
        title: finalTitle,
        description: taskDescription.trim() || undefined,
        dueDate: finalDueDate,
        dueTime: finalDueTime,
        recurrence: parsed.recurrence,
        priority: finalPriority,
        category: finalCategory,
        status: 'todo',
        reminderEnabled: taskReminderEnabled,
        reminderPreset: taskReminderEnabled ? taskReminderPreset : undefined,
        reminderTime: computedReminderTime,
        subtasks: taskSubtasks.length > 0 ? taskSubtasks : undefined,
      });
      setTaskSubtasks([]);
      setHasSharedPrefill(false);
      feedback.playSuccessChime();
    } else if (activeType === 'habit') {
      if (!habitName.trim()) {
        feedback.playClick();
        setValidationError(getEmptyFieldError('habit_name'));
        return;
      }
      dismissActiveKeyboard();
      const validTimes = habitReminderTimes
        .map((t) => t.trim())
        .filter(Boolean);
      await addHabit({
        name: habitName.trim(),
        targetCount: parseInt(habitTarget, 10) || 1,
        unit: habitUnit.trim() || 'times',
        frequency: 'daily',
        timeOfDay: habitTimeOfDay,
        category: habitCategory.trim() || 'Health',
        color: habitColor,
        icon: habitIcon,
        reminderEnabled: habitReminderEnabled,
        reminderTimes: habitReminderEnabled
          ? validTimes.length
            ? validTimes
            : ['09:00']
          : undefined,
      });
      feedback.playSuccessChime();
      setHabitName('');
      setHabitReminderEnabled(false);
      setHabitReminderFreq(1);
      setHabitReminderTimes(['09:00']);
    } else if (activeType === 'finance') {
      const numAmount = parseFloat(txAmount);
      if (isNaN(numAmount) || numAmount <= 0) {
        feedback.playClick();
        setValidationError(getEmptyFieldError('finance_amount'));
        return;
      }
      dismissActiveKeyboard();
      await addTransaction({
        type: txType,
        amount: numAmount,
        description: txDescription.trim() || txCategory,
        category: txCategory,
        date: txDate || today,
        paymentMethod,
      });
      feedback.playSuccessChime();
    }

    setValidationError(null);
    onClose();
  };

  return (
    <>
            {/* Header: Segmented Type Switcher & Close */}
            <div className="flex items-center justify-between px-4 sm:px-5 pb-3.5 pt-1 sm:py-3.5 hairline-b bg-white/[0.02] shrink-0">
              <div className="segmented-track flex items-center gap-1 p-1">
                <button
                  type="button"
                  onClick={() => {
                    feedback.playClick();
                    setActiveType('task');
                    setValidationError(null);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold pressable transition-colors cursor-pointer ${
                    activeType === 'task'
                      ? ''
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  style={{
                    backgroundColor: activeType === 'task' ? 'var(--accent-primary)' : 'transparent',
                    color: activeType === 'task' ? 'var(--accent-foreground, #ffffff)' : undefined,
                  }}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Task</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    feedback.playClick();
                    setActiveType('habit');
                    setValidationError(null);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold pressable transition-colors cursor-pointer ${
                    activeType === 'habit'
                      ? ''
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  style={{
                    backgroundColor: activeType === 'habit' ? 'var(--accent-primary)' : 'transparent',
                    color: activeType === 'habit' ? 'var(--accent-foreground, #ffffff)' : undefined,
                  }}
                >
                  <Repeat className="w-3.5 h-3.5" />
                  <span>Habit</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    feedback.playClick();
                    setActiveType('finance');
                    setValidationError(null);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold pressable transition-colors cursor-pointer ${
                    activeType === 'finance'
                      ? ''
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  style={{
                    backgroundColor: activeType === 'finance' ? 'var(--accent-primary)' : 'transparent',
                    color: activeType === 'finance' ? 'var(--accent-foreground, #ffffff)' : undefined,
                  }}
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>Entry</span>
                </button>
              </div>

              <GlassButton
                size="icon"
                variant="subtle"
                onClick={onClose}
                className="w-8 h-8"
                aria-label="Close Quick Capture"
              >
                <X className="w-4 h-4" />
              </GlassButton>
            </div>

            {/* Scrollable Form Body */}
            <form onSubmit={handleSubmit} className="p-4 sm:p-5 flex flex-col gap-4 overflow-y-auto no-scrollbar">
              {/* ============================================================ */}
              {/* 1. OBJECTIVE (TASK) COMPLETE FORM                           */}
              {/* ============================================================ */}
              {activeType === 'task' && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                    Title
                  </label>
                  <input
                    ref={taskTitleInputRef}
                    type="text"
                    placeholder="e.g. Pay rent 1st of every month 9am #finance !high"
                    value={taskTitle}
                    onChange={(e) => {
                      setTaskTitle(e.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    className={`w-full h-10 px-3.5 rounded-xl solid-input text-xs text-white placeholder-zinc-400 focus:outline-none transition-colors ${
                      validationError && activeType === 'task' ? 'border-rose-500 ring-1 ring-rose-500/50' : ''
                    }`}
                  />
                  {parsedTaskPreview?.hasTokens && (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                      {parsedTaskPreview.recurrence && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-white/10 text-zinc-200 border border-white/10">
                          {formatRecurrenceLabel(parsedTaskPreview.recurrence)}
                        </span>
                      )}
                      {parsedTaskPreview.dueDate && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-sky-500/15 text-sky-300 border border-sky-500/25">
                          {parsedTaskPreview.dueDate}
                        </span>
                      )}
                      {parsedTaskPreview.dueTime && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-amber-500/15 text-amber-300 border border-amber-500/25">
                          {parsedTaskPreview.dueTime}
                        </span>
                      )}
                      {parsedTaskPreview.category && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                          #{parsedTaskPreview.category}
                        </span>
                      )}
                      {parsedTaskPreview.priority && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-rose-500/15 text-rose-300 border border-rose-500/25 capitalize">
                          {parsedTaskPreview.priority}
                        </span>
                      )}
                    </div>
                  )}
                  {hasSharedPrefill && (
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[10px] text-zinc-400">Shared to Taskify</span>
                      <button
                        type="button"
                        onClick={async () => {
                          const content = [taskTitle.trim(), taskDescription.trim()].filter(Boolean).join('\n\n');
                          if (!content) return;
                          await addScratchCard({
                            title: taskTitle.trim() || 'Shared Note',
                            content: taskDescription.trim() || taskTitle.trim(),
                            category: 'General',
                          });
                          feedback.playSuccessChime();
                          onClose();
                        }}
                        className="text-[10px] font-semibold text-[var(--accent-primary)] hover:opacity-80 cursor-pointer"
                      >
                        Save as Note instead
                      </button>
                    </div>
                  )}
                  <AnimatePresence>
                    {validationError && activeType === 'task' && (
                      <motion.div
                        initial={{ opacity: 0, y: -4, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.98 }}
                        transition={SIGNATURE_TRANSITIONS.micro}
                        className="mt-1 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold"
                      >
                        <span>{validationError}</span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                    Description / Notes (Optional)
                  </label>
                  <textarea
                    placeholder="Add key deliverables, links, or context..."
                    rows={3}
                    value={taskDescription}
                    onChange={(e) => setTaskDescription(e.target.value)}
                    className="w-full shrink-0 min-h-[76px] p-3 rounded-xl solid-input text-xs leading-relaxed text-white placeholder-zinc-500 focus:outline-none resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                      Target Date
                    </label>
                    <CustomDatePicker value={taskDueDate} onChange={setTaskDueDate} />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                      Deadline Time
                    </label>
                    <CustomTimePicker
                      value={taskDueTime}
                      onChange={handleTaskDueTimeChange}
                      placeholder="Add deadline time"
                      align="right"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                      Priority Level
                    </label>
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-white/[0.02] border border-white/6">
                      {(['low', 'medium', 'high', 'urgent'] as Priority[]).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => {
                            feedback.playClick();
                            setTaskPriority(p);
                          }}
                          className={`py-1.5 rounded-lg capitalize text-[11px] font-bold transition-all ${
                            taskPriority === p
                              ? 'bg-white/10 text-white shadow-sm'
                              : 'text-zinc-500 hover:text-zinc-300'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                      Category
                    </label>
                    <CustomSelect
                      options={taskCategories}
                      value={taskCategory}
                      onChange={setTaskCategory}
                    />
                  </div>
                </div>

                {/* Task Subtasks / Checklist Section */}
                <SubtaskList subtasks={taskSubtasks} onChange={setTaskSubtasks} />

                {/* Task Reminder */}
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/8 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Bell className={`w-4 h-4 ${taskReminderEnabled ? 'text-amber-400' : 'text-zinc-400'}`} />
                      <span className="text-xs font-bold text-zinc-200">Reminder</span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label="Enable task reminder"
                      aria-checked={taskReminderEnabled}
                      onClick={handleToggleTaskReminder}
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer flex items-center pressable ${
                        taskReminderEnabled ? 'bg-amber-500' : 'bg-white/14'
                      }`}
                    >
                      <motion.div
                        initial={false}
                        animate={{ x: taskReminderEnabled ? 20 : 0 }}
                        transition={SIGNATURE_TRANSITIONS.micro}
                        className="w-5 h-5 rounded-full bg-white shadow-sm"
                      />
                    </button>
                  </div>

                  <AnimatePresence initial={false}>
                    {taskReminderEnabled && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={SIGNATURE_TRANSITIONS.overlay}
                        className="pt-2 hairline-t flex flex-col gap-2"
                      >
                        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">
                          {(
                            [
                              { id: 'at_due', label: 'At Due' },
                              { id: '15m_before', label: '15m' },
                              { id: '1h_before', label: '1h' },
                              { id: '1d_before', label: '1d' },
                              { id: 'custom', label: 'Custom' },
                            ] as const
                          ).map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => handleTaskPresetSelect(preset.id)}
                              className={`py-1 rounded-md text-[10px] font-bold transition-colors pressable cursor-pointer ${
                                taskReminderPreset === preset.id
                                  ? 'bg-white/12 text-white border border-white/20'
                                  : 'text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>

                        {taskReminderPreset === 'custom' && (
                          <div className="pt-1">
                            <CustomTimePicker
                              value={taskReminderTime}
                              onChange={setTaskReminderTime}
                              placeholder="Select time"
                              align="right"
                            />
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
              )}

              {/* ============================================================ */}
              {/* 2. ROUTINE (HABIT) COMPLETE FORM                             */}
              {/* ============================================================ */}
              {activeType === 'habit' && (
              <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                      Name
                    </label>
                    <input
                      ref={habitNameInputRef}
                      type="text"
                      placeholder="Habit name"
                      value={habitName}
                      onChange={(e) => {
                        setHabitName(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      className={`w-full h-10 px-3.5 rounded-xl solid-input text-xs text-white placeholder-zinc-400 focus:outline-none transition-colors ${
                        validationError && activeType === 'habit' ? 'border-rose-500 ring-1 ring-rose-500/50' : ''
                      }`}
                    />
                    <AnimatePresence>
                      {validationError && activeType === 'habit' && (
                        <motion.div
                          initial={{ opacity: 0, y: -4, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -4, scale: 0.98 }}
                          transition={SIGNATURE_TRANSITIONS.micro}
                          className="mt-1 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold"
                        >
                          <span>{validationError}</span>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                    <div className="flex flex-col gap-1.5 min-w-0">
                      <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                        Category
                      </label>
                      <CustomSelect
                        options={habitCategories}
                        value={habitCategory}
                        onChange={setHabitCategory}
                      />
                    </div>

                    <div className="flex flex-col gap-1.5 min-w-0">
                      <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                        Daily Target & Unit
                      </label>
                      <div className="h-10 flex items-center gap-2 bg-black/30 px-3 rounded-xl border border-white/8 text-xs min-w-0 overflow-hidden">
                        <span className="text-zinc-500 font-medium shrink-0">Goal:</span>
                        <input
                          type="number"
                          min="1"
                          value={habitTarget}
                          onChange={(e) => setHabitTarget(e.target.value)}
                          className="w-12 bg-transparent text-white font-mono font-bold focus:outline-none text-center shrink-0"
                        />
                        <span className="text-zinc-600 shrink-0">•</span>
                        <input
                          type="text"
                          placeholder="unit (e.g. pages, km)"
                          value={habitUnit}
                          onChange={(e) => setHabitUnit(e.target.value)}
                          className="flex-1 min-w-0 bg-transparent text-white placeholder-zinc-500 focus:outline-none truncate"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                      Time of Day
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { id: 'morning', label: 'Morning', icon: Sunrise, time: '6 AM - 12 PM' },
                        { id: 'afternoon', label: 'Afternoon', icon: Sun, time: '12 PM - 6 PM' },
                        { id: 'evening', label: 'Evening', icon: Moon, time: '6 PM - 11 PM' },
                        { id: 'anytime', label: 'Anytime', icon: Clock, time: 'Flexible' },
                      ].map((item) => {
                        const Icon = item.icon;
                        const isSelected = habitTimeOfDay === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              feedback.playClick();
                              setHabitTimeOfDay(item.id as HabitTimeOfDay);
                            }}
                            className={`p-2 rounded-xl border flex flex-col items-center justify-center gap-1 pressable transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-white/25'
                                : 'border-white/8 hover:border-white/16 bg-white/[0.02] text-zinc-400 hover:text-zinc-200'
                            }`}
                            style={{
                              backgroundColor: isSelected ? 'var(--accent-primary)' : undefined,
                              color: isSelected ? 'var(--accent-foreground, #ffffff)' : undefined,
                            }}
                          >
                            <Icon className={`w-3.5 h-3.5 ${isSelected ? '' : 'text-zinc-400'}`} />
                            <span className="text-[11px] font-bold capitalize">
                              {item.label}
                            </span>
                            <span className={`text-[9px] font-mono ${isSelected ? 'opacity-80' : 'text-zinc-500'}`}>
                              {item.time}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Habit Icon Selection */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                      Icon
                    </label>
                    <div
                      className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 touch-pan-x select-none scroll-edge-x"
                      style={{ touchAction: 'pan-x' }}
                      onWheel={(e) => {
                        if (e.deltaY !== 0) {
                          e.currentTarget.scrollLeft += e.deltaY;
                        }
                      }}
                    >
                      {HABIT_ICON_OPTIONS.map((item) => {
                        const IconC = item.icon;
                        const isSelected = habitIcon === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              feedback.playClick();
                              setHabitIcon(item.id);
                            }}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium shrink-0 transition-colors pressable cursor-pointer ${
                              isSelected
                                ? 'border-white/30'
                                : 'text-zinc-400 hover:text-white border-white/8 hover:border-white/18 bg-white/[0.02]'
                            }`}
                            style={{
                              backgroundColor: isSelected ? 'var(--accent-primary)' : undefined,
                              color: isSelected ? 'var(--accent-foreground, #ffffff)' : undefined,
                            }}
                          >
                            <IconC className="w-3.5 h-3.5" />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Habit Color Picker */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                      Color
                    </label>
                    <div className="flex items-center gap-3 bg-black/25 p-2.5 rounded-xl border border-white/8">
                      {habitColors.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => {
                            feedback.playClick();
                            setHabitColor(c.hex);
                          }}
                          aria-label={c.name}
                          aria-pressed={habitColor === c.hex}
                          className={`w-7 h-7 rounded-full transition-transform pressable cursor-pointer shrink-0 ${
                            habitColor === c.hex ? 'ring-2 ring-white scale-110' : 'opacity-65 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: c.hex }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Habit Daily Reminders */}
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/8 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Bell className={`w-4 h-4 ${habitReminderEnabled ? 'text-amber-400' : 'text-zinc-400'}`} />
                        <span className="text-xs font-bold text-zinc-200">Daily Reminders</span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-label="Enable daily reminders"
                        aria-checked={habitReminderEnabled}
                        onClick={handleToggleHabitReminder}
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer flex items-center pressable ${
                          habitReminderEnabled ? 'bg-amber-500' : 'bg-white/14'
                        }`}
                      >
                        <motion.div
                          initial={false}
                          animate={{ x: habitReminderEnabled ? 20 : 0 }}
                          transition={SIGNATURE_TRANSITIONS.micro}
                          className="w-5 h-5 rounded-full bg-white shadow-sm"
                        />
                      </button>
                    </div>

                    <AnimatePresence initial={false}>
                      {habitReminderEnabled && (
                        <motion.div
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={SIGNATURE_TRANSITIONS.overlay}
                          className="pt-2 hairline-t flex flex-col gap-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] text-zinc-400 font-mono">Times/day:</span>
                            <div className="flex items-center gap-1">
                              {[1, 2, 3, 4, 5].map((freq) => (
                                <button
                                  key={freq}
                                  type="button"
                                  onClick={() => handleSelectHabitFreq(freq)}
                                  className={`w-7 h-7 rounded-lg text-xs font-mono font-bold transition-colors pressable cursor-pointer ${
                                    habitReminderFreq === freq
                                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                      : 'bg-white/[0.04] text-zinc-400 hover:text-white border border-white/8'
                                  }`}
                                >
                                  {freq}x
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex flex-col gap-2">
                            {habitReminderTimes.map((timeStr, idx) => (
                              <div key={idx} className="flex items-center gap-2">
                                <span className="w-6 text-[11px] font-mono text-zinc-400 font-bold text-center shrink-0">
                                  {idx + 1}
                                </span>
                                <div className="flex-1">
                                  <CustomTimePicker
                                    value={timeStr || '09:00'}
                                    onChange={(newTime) => handleUpdateHabitTimeSlot(idx, newTime)}
                                    placeholder="09:00 AM"
                                    align="right"
                                  />
                                </div>
                                {habitReminderTimes.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveHabitTimeSlot(idx)}
                                    aria-label="Remove reminder time"
                                    className="p-2 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors pressable cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>

                          {habitReminderTimes.length < 5 && (
                            <button
                              type="button"
                              onClick={handleAddHabitTimeSlot}
                              className="self-start flex items-center gap-1.5 text-[11px] font-bold text-amber-400 hover:text-amber-300 transition-colors pressable cursor-pointer py-1"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add time ({habitReminderTimes.length}/5)</span>
                            </button>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
              </div>
              )}

              {/* ============================================================ */}
              {/* 3. CASHFLOW (FINANCE) COMPLETE FORM                          */}
              {/* ============================================================ */}
              {activeType === 'finance' && (
              <div className="flex flex-col gap-4">
                  {/* Expense vs Income Switch */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                      Transaction Type
                    </label>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.02] border border-white/6">
                      <button
                        type="button"
                        onClick={() => {
                          feedback.playClick();
                          setTxType('expense');
                          setTxCategory('Food & Dining');
                        }}
                        className={`py-2 rounded-lg text-xs font-bold transition-colors pressable cursor-pointer ${
                          txType === 'expense'
                            ? 'bg-rose-500 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Expense
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          feedback.playClick();
                          setTxType('income');
                          setTxCategory('Salary');
                        }}
                        className={`py-2 rounded-lg text-xs font-bold transition-colors pressable cursor-pointer ${
                          txType === 'income'
                            ? 'bg-emerald-500 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Income
                      </button>
                    </div>
                  </div>

                  {/* Amount Input */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                      Amount
                    </label>
                    <div
                      className={`flex items-center h-11 px-3.5 rounded-xl solid-input gap-2 ${
                        validationError && activeType === 'finance' ? 'border-rose-500 ring-1 ring-rose-500/50' : ''
                      }`}
                    >
                      <span className="text-zinc-400 font-mono text-base font-bold shrink-0">
                        {settings.currency}
                      </span>
                      <input
                        ref={txAmountInputRef}
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={txAmount}
                        onChange={(e) => {
                          setTxAmount(e.target.value);
                          if (validationError) setValidationError(null);
                        }}
                        className="flex-1 min-w-0 bg-transparent text-base font-mono font-bold tabular-nums text-white placeholder-zinc-400 focus:outline-none"
                      />
                    </div>
                    <AnimatePresence>
                      {validationError && activeType === 'finance' && (
                        <motion.div
                          initial={{ opacity: 0, y: -4, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -4, scale: 0.98 }}
                          transition={SIGNATURE_TRANSITIONS.micro}
                          className="mt-1 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold"
                        >
                          <span>{validationError}</span>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Description / Memo */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                      Description / Merchant
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., Grocery run at Whole Foods"
                      value={txDescription}
                      onChange={(e) => setTxDescription(e.target.value)}
                      className="w-full h-10 px-3.5 rounded-xl solid-input text-xs text-white placeholder-zinc-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                        Category
                      </label>
                      <CustomSelect
                        options={txType === 'expense' ? expenseCategories : incomeCategories}
                        value={txCategory}
                        onChange={setTxCategory}
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                        Payment Method
                      </label>
                      <CustomSelect
                        options={paymentMethods.map((m) => m.label)}
                        value={paymentMethods.find((m) => m.value === paymentMethod)?.label || 'Credit/Debit Card'}
                        onChange={(lbl) => {
                          const found = paymentMethods.find((m) => m.label === lbl);
                          if (found) setPaymentMethod(found.value as PaymentMethod);
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider font-mono">
                      Transaction Date
                    </label>
                    <CustomDatePicker value={txDate} onChange={setTxDate} />
                  </div>
              </div>
              )}

              {/* Bottom Footer Actions */}
              <div className="flex items-center justify-end pt-3 hairline-t shrink-0">
                <button
                  type="submit"
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-xs pressable cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
                >
                  <span>
                    {activeType === 'task'
                      ? 'Add Task'
                      : activeType === 'habit'
                      ? 'Add Habit'
                      : 'Save Entry'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
    </>
  );
};
