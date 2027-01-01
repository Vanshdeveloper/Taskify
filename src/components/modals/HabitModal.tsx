import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Plus, Check, Repeat, Bell, Sunrise, Sun, Moon, Clock, Shuffle } from 'lucide-react';
import { useAppData, useAppNavigation } from '../../context/AppContext';
import type { HabitTimeOfDay } from '../../types';
import { CustomSelect } from '../ui/CustomSelect';
import { CustomTimePicker } from '../ui/CustomTimePicker';
import { feedback } from '../../utils/feedback';
import {
  generateDefaultReminderTimes,
  generateIntervalReminderTimes,
  generateRandomHabitTime,
  requestNotificationPermission,
} from '../../utils/reminder';
import { HABIT_ICON_OPTIONS } from '../habits/HabitIconRenderer';
import { getEmptyFieldError } from '../../utils/genz';
import { isDesktopPointerEnvironment } from '../../utils/platform';
import { GlassSheet } from '../glassyui/GlassSheet';
import { GlassButton } from '../glassyui/GlassButton';
import { SIGNATURE_TRANSITIONS } from '../../utils/motion';

interface HabitModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const dismissActiveKeyboard = () => {
  if (typeof document === 'undefined') return;
  const activeEl = document.activeElement as HTMLElement | null;
  if (activeEl && typeof activeEl.blur === 'function') {
    activeEl.blur();
  }
};

export const HabitModal: React.FC<HabitModalProps> = ({ isOpen, onClose }) => {
  const handleClose = useCallback(() => {
    dismissActiveKeyboard();
    onClose();
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <GlassSheet
          onClose={handleClose}
          maxWidthClass="max-w-lg"
          className="px-5 pt-2 sm:p-6 gap-4"
        >
          <HabitModalContent onClose={handleClose} />
        </GlassSheet>
      )}
    </AnimatePresence>,
    document.body
  );
};

const HabitModalContent: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { addHabit, updateHabit } = useAppData();
  const { editingHabit } = useAppNavigation();
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(() => editingHabit?.name ?? '');
  const [category, setCategory] = useState(() => editingHabit?.category ?? 'Health');
  const [targetCount, setTargetCount] = useState(() => (editingHabit ? String(editingHabit.targetCount) : '1'));
  const [unit, setUnit] = useState(() => editingHabit?.unit ?? 'times');
  const [timeOfDay, setTimeOfDay] = useState<HabitTimeOfDay>(() => editingHabit?.timeOfDay || 'morning');
  const [color, setColor] = useState(() => editingHabit?.color ?? '#f26a36');
  const [selectedIcon, setSelectedIcon] = useState(() => editingHabit?.icon || 'target');

  // Daily Reminder states (Fixed 1x-5x, Random daily, or Every 1h-4h recurring until checked off)
  const [reminderEnabled, setReminderEnabled] = useState(() => !!editingHabit?.reminderEnabled);
  const [reminderMode, setReminderMode] = useState<'fixed' | 'random' | 'interval'>(() => editingHabit?.reminderMode || 'fixed');
  const [reminderIntervalHours, setReminderIntervalHours] = useState<number>(() => editingHabit?.reminderIntervalHours || 2);
  const [reminderFrequency, setReminderFrequency] = useState(() => editingHabit?.reminderTimes?.length || 1);
  const [reminderTimes, setReminderTimes] = useState<string[]>(() => editingHabit?.reminderTimes || ['09:00']);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Sync if editingHabit updates while open (ignore clearing on close to prevent exit flicker)
  useEffect(() => {
    if (!editingHabit) return;
    setName(editingHabit.name);
    setCategory(editingHabit.category);
    setTargetCount(String(editingHabit.targetCount));
    setUnit(editingHabit.unit);
    setTimeOfDay(editingHabit.timeOfDay || 'morning');
    setColor(editingHabit.color);
    setSelectedIcon(editingHabit.icon || 'target');
    setReminderEnabled(!!editingHabit.reminderEnabled);
    setReminderMode(editingHabit.reminderMode || 'fixed');
    setReminderIntervalHours(editingHabit.reminderIntervalHours || 2);
    setReminderTimes(editingHabit.reminderTimes || ['09:00']);
    setReminderFrequency(editingHabit.reminderTimes?.length || 1);
    setValidationError(null);
  }, [editingHabit]);

  useEffect(() => {
    if (!isDesktopPointerEnvironment()) return;
    const timer = setTimeout(() => {
      nameInputRef.current?.focus();
    }, 70);
    return () => clearTimeout(timer);
  }, []);

  const categories = ['Health', 'Intellect', 'Fitness', 'Productivity', 'Mindset', 'Creative'];

  const colors = [
    { name: 'Terracotta', hex: '#f26a36' },
    { name: 'Ochre', hex: '#e5a42f' },
    { name: 'Matcha', hex: '#7da04a' },
    { name: 'Rose', hex: '#d6798c' },
    { name: 'Cobalt', hex: '#3b82f6' },
  ];

  const handleToggleReminder = async () => {
    feedback.playClick();
    const next = !reminderEnabled;
    setReminderEnabled(next);
    if (next) {
      await requestNotificationPermission();
      if (!reminderTimes.length) {
        setReminderTimes(generateDefaultReminderTimes(reminderFrequency));
      }
    }
  };

  const handleSelectFrequency = (count: number) => {
    feedback.playClick();
    setReminderMode('fixed');
    setReminderFrequency(count);
    const defaults = generateDefaultReminderTimes(count);
    setReminderTimes(defaults);
  };

  const handleSelectRandom = () => {
    feedback.playClick();
    const picked = generateRandomHabitTime(timeOfDay);
    setReminderMode('random');
    setReminderTimes([picked]);
    setReminderFrequency(1);
  };

  const handleSelectInterval = (hours: number) => {
    feedback.playClick();
    const start = reminderTimes[0] || (timeOfDay === 'afternoon' ? '12:00' : timeOfDay === 'evening' ? '18:00' : '09:00');
    setReminderMode('interval');
    setReminderIntervalHours(hours);
    setReminderTimes([start]);
  };

  const handleUpdateTimeSlot = (index: number, newTime: string) => {
    const updated = [...reminderTimes];
    updated[index] = newTime || '09:00';
    setReminderTimes(updated);
  };

  const handleRemoveTimeSlot = (index: number) => {
    feedback.playClick();
    const updated = reminderTimes.filter((_, idx) => idx !== index);
    const finalTimes = updated.length ? updated : ['09:00'];
    setReminderTimes(finalTimes);
    setReminderFrequency(Math.max(1, finalTimes.length));
  };

  const handleAddTimeSlot = () => {
    if (reminderTimes.length >= 5) return;
    feedback.playClick();
    const defaults = ['09:00', '12:00', '15:00', '18:00', '21:00'];
    const nextTime = defaults[reminderTimes.length] || '12:00';
    const updated = [...reminderTimes, nextTime];
    setReminderTimes(updated);
    setReminderFrequency(updated.length);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      feedback.playClick();
      setValidationError(getEmptyFieldError('habit_name'));
      return;
    }

    dismissActiveKeyboard();

    const validTimes = reminderTimes.map((t) => t.trim()).filter(Boolean);

    if (editingHabit) {
      await updateHabit(editingHabit.id, {
        name: name.trim(),
        category: category.trim() || 'Health',
        targetCount: Math.max(1, parseInt(targetCount, 10) || 1),
        unit: unit.trim() || 'times',
        timeOfDay,
        color,
        icon: selectedIcon,
        reminderEnabled,
        reminderMode: reminderEnabled ? reminderMode : undefined,
        reminderIntervalHours: reminderEnabled && reminderMode === 'interval' ? reminderIntervalHours : undefined,
        reminderTimes: reminderEnabled
          ? validTimes.length
            ? validTimes
            : ['09:00']
          : undefined,
      });
    } else {
      await addHabit({
        name: name.trim(),
        category: category.trim() || 'Health',
        targetCount: Math.max(1, parseInt(targetCount, 10) || 1),
        unit: unit.trim() || 'times',
        frequency: 'daily',
        timeOfDay,
        color,
        icon: selectedIcon,
        reminderEnabled,
        reminderMode: reminderEnabled ? reminderMode : undefined,
        reminderIntervalHours: reminderEnabled && reminderMode === 'interval' ? reminderIntervalHours : undefined,
        reminderTimes: reminderEnabled
          ? validTimes.length
            ? validTimes
            : ['09:00']
          : undefined,
      });
    }

    feedback.playSuccessChime();
    setName('');
    setReminderEnabled(false);
    setReminderTimes(['09:00']);
    setValidationError(null);
    onClose();
  };

  return (
    <>
            {/* Header */}
            <div className="flex items-center justify-between pb-2.5 hairline-b shrink-0">
              <div className="flex items-center gap-2">
                <Repeat className="w-4 h-4 text-amber-400" />
                <h3 className="font-display text-base font-bold text-white tracking-tight">
                  {editingHabit ? 'Edit Habit' : 'New Habit'}
                </h3>
              </div>
              <GlassButton
                size="icon"
                variant="subtle"
                onClick={onClose}
                className="w-8 h-8"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </GlassButton>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto no-scrollbar flex flex-col gap-3.5 pb-4 sm:pb-0">
              <div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    ref={nameInputRef}
                    type="text"
                    placeholder="Habit name"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    className={`flex-1 px-3.5 py-2.5 rounded-xl solid-input text-sm text-white placeholder-zinc-400 focus:outline-none transition-colors ${
                      validationError ? 'border-rose-500 ring-1 ring-rose-500/50' : ''
                    }`}
                  />
                  <div className="w-full sm:w-44">
                    <CustomSelect
                      options={categories}
                      value={category}
                      onChange={setCategory}
                    />
                  </div>
                </div>
                <AnimatePresence>
                  {validationError && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={SIGNATURE_TRANSITIONS.micro}
                      className="mt-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <span>{validationError}</span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Daily Target */}
              <div>
                <label className="block text-[10px] text-zinc-400 font-mono uppercase tracking-wider mb-1">
                  Daily Target
                </label>
                <div className="h-10 flex items-center gap-2 bg-black/30 px-3.5 rounded-xl border border-white/8 text-xs">
                  <span className="text-zinc-500 font-medium">Goal:</span>
                  <input
                    type="number"
                    min="1"
                    value={targetCount}
                    onChange={(e) => setTargetCount(e.target.value)}
                    className="w-14 bg-transparent text-white font-mono font-bold focus:outline-none text-center"
                  />
                  <span className="text-zinc-600">•</span>
                  <input
                    type="text"
                    placeholder="unit (times, mins, pages, glasses)"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="flex-1 bg-transparent text-white placeholder-zinc-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Time of Day - Segmented Layout with Visual Icons & Time Ranges */}
              <div>
                <label className="block text-[10px] text-zinc-400 font-mono uppercase tracking-wider mb-1.5">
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
                    const isSelected = timeOfDay === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          feedback.playClick();
                          setTimeOfDay(item.id as HabitTimeOfDay);
                        }}
                        className={`relative p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 pressable transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-white/25'
                            : 'border-white/8 hover:border-white/16 bg-white/[0.02] text-zinc-400 hover:text-zinc-200'
                        }`}
                        style={{
                          backgroundColor: isSelected ? 'var(--accent-primary)' : undefined,
                          color: isSelected ? 'var(--accent-foreground, #ffffff)' : undefined,
                        }}
                      >
                        <Icon className={`w-4 h-4 ${isSelected ? '' : 'text-zinc-400'}`} />
                        <span className="text-xs font-bold capitalize">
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

              {/* Daily Multi-Reminder Section (1 to 5 times/day) */}
              <div className="p-3.5 rounded-2xl bg-black/25 border border-white/8 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Bell className={`w-4 h-4 ${reminderEnabled ? 'text-amber-400' : 'text-zinc-400'}`} />
                    <span className="text-xs font-bold text-white tracking-tight">
                      Daily Reminders
                    </span>
                  </div>

                  {/* Toggle Switch */}
                  <button
                    type="button"
                    role="switch"
                    aria-label="Enable daily reminders"
                    aria-checked={reminderEnabled}
                    onClick={handleToggleReminder}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer flex items-center pressable ${
                      reminderEnabled ? 'bg-amber-500' : 'bg-white/14'
                    }`}
                  >
                    <motion.div
                      initial={false}
                      className="w-5 h-5 rounded-full bg-white shadow-sm"
                      animate={{ x: reminderEnabled ? 20 : 0 }}
                      transition={SIGNATURE_TRANSITIONS.micro}
                    />
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {reminderEnabled && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={SIGNATURE_TRANSITIONS.overlay}
                      className="flex flex-col gap-3 pt-2 hairline-t"
                    >
                      {/* Quick Mode Chips: Random + Every 1h/2h/3h/4h (recurring until checked off) */}
                      <div>
                        <span className="text-[10px] font-mono text-zinc-400 block mb-1">
                          Repeat until done (random or every)
                        </span>
                        <div className="grid grid-cols-5 gap-1.5">
                          <button
                            type="button"
                            onClick={handleSelectRandom}
                            className={`py-1.5 px-1 rounded-xl text-[10px] sm:text-[11px] font-semibold flex items-center justify-center gap-0.5 transition-colors border cursor-pointer pressable ${
                              reminderMode === 'random'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                : 'bg-white/[0.03] text-zinc-400 border-white/8 hover:text-white'
                            }`}
                          >
                            <Shuffle className="w-2.5 h-2.5 shrink-0" />
                            <span>Random</span>
                          </button>
                          {[1, 2, 3, 4].map((hrs) => {
                            const isSel = reminderMode === 'interval' && reminderIntervalHours === hrs;
                            return (
                              <button
                                key={hrs}
                                type="button"
                                onClick={() => handleSelectInterval(hrs)}
                                className={`py-1.5 px-1 rounded-xl text-[10px] sm:text-[11px] font-semibold transition-colors border cursor-pointer pressable whitespace-nowrap ${
                                  isSel
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                    : 'bg-white/[0.03] text-zinc-400 border-white/8 hover:text-white'
                                }`}
                              >
                                {hrs} hr
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Fixed frequency selector: 1x to 5x daily chips */}
                      <div>
                        <span className="text-[10px] font-mono text-zinc-400 block mb-1">
                          Times per day
                        </span>
                        <div className="flex items-center gap-1.5">
                          {[1, 2, 3, 4, 5].map((count) => {
                            const isSel = reminderMode === 'fixed' && reminderFrequency === count && reminderTimes.length === count;
                            return (
                              <button
                                key={count}
                                type="button"
                                onClick={() => handleSelectFrequency(count)}
                                className={`flex-1 py-1.5 rounded-xl text-xs font-mono font-bold transition-colors border cursor-pointer pressable ${
                                  isSel
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                    : 'bg-white/[0.03] text-zinc-400 border-white/8 hover:text-white'
                                }`}
                              >
                                {count}x
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {reminderMode === 'random' ? (
                        <p className="text-[11px] text-amber-300/90 font-mono">
                          Random daily time in {timeOfDay} (+2h follow-up until done).
                        </p>
                      ) : reminderMode === 'interval' ? (
                        <div className="flex flex-col gap-1.5">
                          <span className="text-[10px] font-mono text-zinc-400">
                            Start time ({generateIntervalReminderTimes(reminderIntervalHours, reminderTimes[0] || '09:00').length} nudges until done)
                          </span>
                          <CustomTimePicker
                            value={reminderTimes[0] || '09:00'}
                            onChange={(newTime) => handleUpdateTimeSlot(0, newTime)}
                            placeholder="09:00 AM"
                            align="right"
                          />
                        </div>
                      ) : (
                        /* Individual Editable Time Slots */
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[10px] font-mono text-zinc-400">
                              Times ({reminderTimes.length}/5)
                            </span>
                            {reminderTimes.length < 5 && (
                              <button
                                type="button"
                                onClick={handleAddTimeSlot}
                                className="text-[11px] font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer pressable"
                              >
                                <Plus className="w-3 h-3 stroke-[2.5]" />
                                <span>Add</span>
                              </button>
                            )}
                          </div>

                          <div className="flex flex-col gap-2">
                            {reminderTimes.map((time, idx) => (
                              <div key={idx} className="flex items-center gap-2">
                                <span className="w-6 text-[11px] font-mono text-zinc-400 font-bold text-center">
                                  {idx + 1}
                                </span>
                                <div className="flex-1">
                                  <CustomTimePicker
                                    value={time || '09:00'}
                                    onChange={(newTime) => handleUpdateTimeSlot(idx, newTime)}
                                    placeholder="09:00 AM"
                                    align="right"
                                  />
                                </div>
                                {reminderTimes.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveTimeSlot(idx)}
                                    aria-label="Remove reminder time"
                                    className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer pressable"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Icon */}
              <div>
                <label className="block text-[10px] text-zinc-400 font-mono uppercase tracking-wider mb-1.5">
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
                    const isSelected = selectedIcon === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          feedback.playClick();
                          setSelectedIcon(item.id);
                        }}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium shrink-0 transition-colors cursor-pointer pressable ${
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

              {/* Color */}
              <div>
                <label className="block text-[10px] text-zinc-400 font-mono uppercase tracking-wider mb-1.5">
                  Color
                </label>
                <div className="flex items-center gap-3 bg-black/25 p-2.5 rounded-xl border border-white/8">
                  {colors.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => setColor(c.hex)}
                      aria-label={c.name}
                      aria-pressed={color === c.hex}
                      className={`w-7 h-7 rounded-full transition-transform pressable cursor-pointer ${
                        color === c.hex ? 'ring-2 ring-white scale-110' : 'opacity-65 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-2 pt-3 hairline-t mt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-3.5 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white pressable cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="h-9 px-4 rounded-xl font-semibold text-xs pressable flex items-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
                >
                  {editingHabit ? (
                    <>
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>Save Changes</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>Add Habit</span>
                    </>
                  )}
                </button>
              </div>
            </form>
    </>
  );
};
