import React, { useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { addDaysToLocalDate, formatLocalDate } from '../../db';
import { useTodayString } from '../../hooks/useTodayString';
import { SIGNATURE_TRANSITIONS } from '../../utils/motion';

interface CalendarStripProps {
  selectedDate: string; // YYYY-MM-DD
  onSelectDate: (date: string) => void;
  taskDates?: string[]; // dates that have tasks
}

export const CalendarStrip: React.FC<CalendarStripProps> = ({
  selectedDate,
  onSelectDate,
  taskDates = [],
}) => {
  const todayStr = useTodayString();
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const activeButtonRef = useRef<HTMLButtonElement>(null);

  const taskDatesSet = useMemo(() => new Set(taskDates), [taskDates]);

  // Keep default [today-2 .. today+11] strip when selectedDate is within it; otherwise center around selectedDate
  const days = useMemo(() => {
    const defaultStart = addDaysToLocalDate(todayStr, -2);
    const defaultEnd = addDaysToLocalDate(todayStr, 11);
    const isInsideDefaultWindow = selectedDate >= defaultStart && selectedDate <= defaultEnd;
    const anchorStart = isInsideDefaultWindow
      ? defaultStart
      : addDaysToLocalDate(selectedDate, -5);
    const anchorDate = new Date(anchorStart + 'T00:00:00');

    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date(anchorDate);
      d.setDate(anchorDate.getDate() + i);
      const dateStr = formatLocalDate(d);
      return {
        dateStr,
        dayNum: d.getDate(),
        dayLabel: d.toLocaleDateString(undefined, { weekday: 'short' }),
        isToday: dateStr === todayStr,
        hasTasks: taskDatesSet.has(dateStr),
      };
    });
  }, [todayStr, selectedDate, taskDatesSet]);

  const selectedObj = new Date(selectedDate + 'T00:00:00');
  const monthYearLabel = selectedObj.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  // Center the selected day inside ONLY this strip (never scrollIntoView, which drags parent tabs/page horizontally)
  useEffect(() => {
    const container = scrollContainerRef.current;
    const button = activeButtonRef.current;
    if (!container || !button) return;
    const containerRect = container.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    const deltaToCenter =
      buttonRect.left - containerRect.left - (containerRect.width - buttonRect.width) / 2;
    const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
    const targetLeft = Math.max(0, Math.min(maxScroll, container.scrollLeft + deltaToCenter));
    container.scrollTo({ left: targetLeft, behavior: 'smooth' });
  }, [selectedDate]);

  const handlePrevDay = () => {
    onSelectDate(addDaysToLocalDate(selectedDate, -1));
  };

  const handleNextDay = () => {
    onSelectDate(addDaysToLocalDate(selectedDate, 1));
  };

  return (
    <div className="flex flex-col gap-2.5 w-full select-none">
      {/* Month Header with Navigation and Today reset */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrevDay}
            className="p-1 rounded-lg text-zinc-400 hover:text-white pressable transition-colors cursor-pointer"
            title="Previous Day"
            aria-label="Previous Day"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <span className="text-xs font-bold text-zinc-200 tracking-tight font-display">
            {monthYearLabel}
          </span>

          <button
            type="button"
            onClick={handleNextDay}
            className="p-1 rounded-lg text-zinc-400 hover:text-white pressable transition-colors cursor-pointer"
            title="Next Day"
            aria-label="Next Day"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <AnimatePresence initial={false}>
          {selectedDate !== todayStr && (
            <motion.button
              type="button"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={SIGNATURE_TRANSITIONS.micro}
              onClick={() => onSelectDate(todayStr)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold pressable transition-colors border cursor-pointer"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--accent-primary) 15%, transparent)',
                borderColor: 'color-mix(in srgb, var(--accent-primary) 30%, transparent)',
                color: 'var(--accent-primary)',
              }}
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Today</span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {/* Horizontal Scrollable Day Strip with Auto-centering */}
      <div
        ref={scrollContainerRef}
        data-no-swipe="true"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 px-0.5 scroll-smooth no-tab-swipe"
        style={{ touchAction: 'pan-x' }}
        onWheel={(e) => {
          if (e.deltaY !== 0) e.currentTarget.scrollLeft += e.deltaY;
        }}
      >
        {days.map((item) => {
          const isSelected = item.dateStr === selectedDate;
          return (
            <button
              key={item.dateStr}
              ref={isSelected ? activeButtonRef : undefined}
              type="button"
              data-no-swipe="true"
              onClick={() => onSelectDate(item.dateStr)}
              className={`flex flex-col items-center justify-center min-w-[3.35rem] h-[4.5rem] px-2 rounded-2xl pressable transition-colors relative shrink-0 overflow-hidden calendar-day-card cursor-pointer ${
                isSelected
                  ? 'glass-expo-accent text-white font-bold'
                  : 'bg-white/[0.03] hover:bg-white/[0.07] text-zinc-400 border border-white/6 hover:border-white/12'
              }`}
            >
              <div className="flex flex-col items-center justify-center -translate-y-0.5">
                <span
                  className={`text-[9px] tracking-tight uppercase font-bold leading-none ${
                    item.isToday
                      ? isSelected
                        ? 'text-white'
                        : 'text-amber-400 font-extrabold'
                      : isSelected
                      ? 'text-white/85'
                      : 'text-zinc-400'
                  }`}
                >
                  {item.isToday ? 'Today' : item.dayLabel}
                </span>
                <span className="text-sm font-bold tracking-tight font-mono tabular-nums leading-none mt-1.5">
                  {item.dayNum}
                </span>
              </div>

              {/* Task Indicator Dot positioned at bottom without shifting center */}
              <div className="absolute bottom-2 inset-x-0 flex items-center justify-center h-1 pointer-events-none">
                {item.hasTasks && (
                  <span
                    className={`w-1 h-1 rounded-full ${
                      isSelected ? 'bg-white' : 'bg-emerald-400'
                    }`}
                    title="Pending tasks"
                  />
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
