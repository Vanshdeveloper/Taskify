import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Check,
  Repeat,
  Upload,
  Download,
  Plus,
} from 'lucide-react';
import type { Task } from '../../types';
import { formatLocalDate } from '../../utils/date';
import { formatRecurrenceLabel, downloadIcsFile, parseIcsCalendar } from '../../utils/taskRecurrence';
import { getCategoryTheme } from '../../utils/category';
import { feedback } from '../../utils/feedback';

const SCHEDULE_HOURS = Array.from({ length: 17 }, (_, i) => i + 6); // 06:00 to 22:00
const HOUR_ROW_PX = 52;
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function parseDueMinutes(timeStr?: string): number | null {
  if (!timeStr) return null;
  const match = timeStr.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function getWeekStart(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
  dt.setDate(dt.getDate() - dt.getDay());
  return dt;
}

interface TaskScheduleViewProps {
  tasks: Task[];
  today: string;
  onToggleTask: (id: string, e?: React.MouseEvent) => void;
  onEditTask: (task: Task) => void;
  onImportTasks: (tasks: Array<Omit<Task, 'id' | 'createdAt'>>) => Promise<void>;
  onCreateTask: () => void;
}

export const TaskScheduleView: React.FC<TaskScheduleViewProps> = ({
  tasks,
  today,
  onToggleTask,
  onEditTask,
  onImportTasks,
  onCreateTask,
}) => {
  const [selectedDate, setSelectedDate] = useState(today);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const weekDays = useMemo(() => {
    const start = getWeekStart(selectedDate);
    return Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(start);
      dt.setDate(start.getDate() + i);
      const dateStr = formatLocalDate(dt);
      const count = tasks.filter((t) => t.dueDate === dateStr && t.status !== 'completed').length;
      return {
        dateStr,
        label: DAY_SHORT[dt.getDay()],
        dayNum: dt.getDate(),
        count,
        isToday: dateStr === today,
      };
    });
  }, [selectedDate, tasks, today]);

  const dayTasks = useMemo(
    () => tasks.filter((t) => t.dueDate === selectedDate),
    [tasks, selectedDate]
  );

  const allDayTasks = useMemo(
    () => dayTasks.filter((t) => parseDueMinutes(t.dueTime) === null),
    [dayTasks]
  );

  const timedTasks = useMemo(
    () =>
      dayTasks
        .map((t) => {
          const startMin = parseDueMinutes(t.dueTime);
          if (startMin === null) return null;
          const durMin = Math.max(25, t.durationMinutes || 45);
          return { task: t, startMin, durMin };
        })
        .filter((x): x is { task: Task; startMin: number; durMin: number } => Boolean(x))
        .sort((a, b) => a.startMin - b.startMin),
    [dayTasks]
  );

  const shiftWeek = (deltaDays: number) => {
    feedback.playClick();
    const [y, m, d] = selectedDate.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
    dt.setDate(dt.getDate() + deltaDays);
    setSelectedDate(formatLocalDate(dt));
  };

  const monthHeading = useMemo(() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
    return dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }, [selectedDate]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseIcsCalendar(text);
      if (parsed.length === 0) {
        setImportNotice('No events found in file.');
      } else {
        await onImportTasks(parsed);
        feedback.playSuccessChime();
        setImportNotice(`Imported ${parsed.length} event${parsed.length === 1 ? '' : 's'}.`);
      }
    } catch {
      setImportNotice('Could not read calendar file.');
    }
    setTimeout(() => setImportNotice(null), 3200);
  };

  const startHourMin = SCHEDULE_HOURS[0] * 60;
  const totalHeightPx = SCHEDULE_HOURS.length * HOUR_ROW_PX;

  return (
    <div className="solid-card rounded-2xl sm:rounded-3xl border shadow-xl overflow-hidden flex flex-col" style={{ backgroundColor: 'var(--bg-card)' }}>
      {/* Header: Month + Week Navigation + Calendar File Sync */}
      <div className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2 hairline-b">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftWeek(-7)}
            className="w-8 h-8 rounded-lg solid-input flex items-center justify-center text-zinc-300 hover:text-white pressable cursor-pointer"
            aria-label="Previous week"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-display text-sm sm:text-base font-bold text-white px-1 min-w-[120px] text-center">
            {monthHeading}
          </span>
          <button
            type="button"
            onClick={() => shiftWeek(7)}
            className="w-8 h-8 rounded-lg solid-input flex items-center justify-center text-zinc-300 hover:text-white pressable cursor-pointer"
            aria-label="Next week"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {selectedDate !== today && (
            <button
              type="button"
              onClick={() => {
                feedback.playClick();
                setSelectedDate(today);
              }}
              className="h-8 px-2.5 rounded-lg text-[11px] font-semibold solid-input text-zinc-200 hover:text-white pressable cursor-pointer"
            >
              Today
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".ics,text/calendar"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => {
              feedback.playClick();
              fileInputRef.current?.click();
            }}
            className="h-8 px-2.5 rounded-lg solid-input text-[11px] font-semibold text-zinc-300 hover:text-white flex items-center gap-1.5 pressable cursor-pointer"
            title="Import .ics or Google Calendar file"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import .ics</span>
          </button>
          <button
            type="button"
            onClick={() => {
              feedback.playClick();
              downloadIcsFile(tasks);
            }}
            className="h-8 px-2.5 rounded-lg solid-input text-[11px] font-semibold text-zinc-300 hover:text-white flex items-center gap-1.5 pressable cursor-pointer"
            title="Export schedule as .ics"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {importNotice && (
        <div className="px-4 py-2 text-xs font-medium text-emerald-300 bg-emerald-500/10 hairline-b">
          {importNotice}
        </div>
      )}

      {/* 7-Day Selector Strip */}
      <div className="grid grid-cols-7 gap-1 p-2.5 sm:p-3 hairline-b">
        {weekDays.map((wd) => {
          const isSelected = wd.dateStr === selectedDate;
          return (
            <button
              key={wd.dateStr}
              type="button"
              onClick={() => {
                feedback.playClick();
                setSelectedDate(wd.dateStr);
              }}
              className={`py-2 rounded-xl flex flex-col items-center justify-center gap-1 pressable cursor-pointer transition-colors ${
                isSelected ? '' : 'hover:bg-white/[0.05]'
              }`}
              style={
                isSelected
                  ? {
                      backgroundColor: 'var(--accent-primary)',
                      color: 'var(--accent-foreground, #ffffff)',
                    }
                  : undefined
              }
            >
              <span className={`text-[10px] font-mono uppercase ${isSelected ? 'opacity-90' : wd.isToday ? 'text-[var(--accent-primary)]' : 'text-zinc-500'}`}>
                {wd.label}
              </span>
              <span className={`text-sm font-bold tabular-nums leading-none ${isSelected ? '' : 'text-white'}`}>
                {wd.dayNum}
              </span>
              <span
                className="w-1 h-1 rounded-full"
                style={{
                  backgroundColor:
                    wd.count > 0
                      ? isSelected
                        ? 'currentColor'
                        : 'var(--accent-primary)'
                      : 'transparent',
                }}
              />
            </button>
          );
        })}
      </div>

      {/* All-Day / Untimed Tasks */}
      {allDayTasks.length > 0 && (
        <div className="px-3.5 sm:px-4 py-2.5 hairline-b flex flex-col gap-1.5">
          <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
            Anytime ({allDayTasks.length})
          </span>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {allDayTasks.map((task) => {
              const isDone = task.status === 'completed';
              const cat = getCategoryTheme(task.category);
              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => onEditTask(task)}
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 pressable cursor-pointer max-w-full ${
                    isDone ? 'opacity-60 line-through' : ''
                  }`}
                  style={{
                    backgroundColor: cat.bg,
                    borderColor: cat.border,
                    color: cat.text,
                  }}
                >
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTask(task.id, e);
                    }}
                    className="w-3.5 h-3.5 rounded border border-current flex items-center justify-center shrink-0"
                    role="checkbox"
                    aria-checked={isDone}
                  >
                    {isDone && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </span>
                  <span className="truncate">{task.title}</span>
                  {task.recurrence && <Repeat className="w-2.5 h-2.5 shrink-0 opacity-80" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Hourly Timeline */}
      <div className="relative px-3.5 sm:px-4 py-3 overflow-y-auto max-h-[520px] no-scrollbar">
        <div className="relative" style={{ height: `${totalHeightPx}px` }}>
          {SCHEDULE_HOURS.map((hour, idx) => (
            <div
              key={hour}
              className="absolute inset-x-0 flex items-start border-t border-white/[0.06]"
              style={{ top: `${idx * HOUR_ROW_PX}px`, height: `${HOUR_ROW_PX}px` }}
            >
              <span className="w-11 shrink-0 text-[10px] font-mono text-zinc-500 -translate-y-2 tabular-nums">
                {String(hour).padStart(2, '0')}:00
              </span>
            </div>
          ))}

          {/* Scheduled Task Time-Blocks */}
          <div className="absolute top-0 bottom-0 left-12 right-0">
            {timedTasks.map(({ task, startMin, durMin }) => {
              const clampedStart = Math.max(startHourMin, Math.min(22 * 60 + 30, startMin));
              const topPx = ((clampedStart - startHourMin) / 60) * HOUR_ROW_PX;
              const heightPx = Math.max(34, (durMin / 60) * HOUR_ROW_PX);
              const cat = getCategoryTheme(task.category);
              const isDone = task.status === 'completed';

              return (
                <div
                  key={task.id}
                  onClick={() => onEditTask(task)}
                  className={`absolute inset-x-0 rounded-xl border px-2.5 py-1.5 flex items-start justify-between gap-2 cursor-pointer transition-opacity hover:brightness-110 ${
                    isDone ? 'opacity-55' : ''
                  }`}
                  style={{
                    top: `${topPx}px`,
                    height: `${heightPx}px`,
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: cat.border,
                    borderLeftWidth: '3px',
                    borderLeftColor: cat.text,
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`text-xs font-semibold truncate ${isDone ? 'line-through text-zinc-400' : 'text-white'}`}>
                        {task.title}
                      </span>
                      {task.recurrence && (
                        <Repeat className="w-3 h-3 shrink-0 text-zinc-400" aria-label={formatRecurrenceLabel(task.recurrence)} />
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-[10px] font-mono text-zinc-400 mt-0.5 tabular-nums">
                      <Clock className="w-2.5 h-2.5 shrink-0" />
                      <span>{task.dueTime}</span>
                      <span>· {durMin}m</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTask(task.id, e);
                    }}
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 pressable cursor-pointer ${
                      isDone ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300' : 'border-white/20 text-transparent hover:border-white/40'
                    }`}
                    aria-label={isDone ? 'Mark incomplete' : 'Mark complete'}
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                  </button>
                </div>
              );
            })}
          </div>

          {timedTasks.length === 0 && allDayTasks.length === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 pointer-events-none">
              <span className="text-xs text-zinc-400">Nothing scheduled for this day.</span>
              <button
                type="button"
                onClick={onCreateTask}
                className="pointer-events-auto h-8 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 pressable cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-foreground, #ffffff)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Task</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
