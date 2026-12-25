import type { Task, TaskRecurrence, TaskRecurrenceFrequency } from '../types';
import { formatLocalDate } from './date';

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const ICS_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
const ICS_DAY_TO_INDEX: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

function parseLocalDate(dateStr: string): Date {
  const clean = (dateStr || '').slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
}

function daysInMonth(year: number, monthIdx: number): number {
  return new Date(year, monthIdx + 1, 0).getDate();
}

function ordinal(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  const mod10 = day % 10;
  if (mod10 === 1) return `${day}st`;
  if (mod10 === 2) return `${day}nd`;
  if (mod10 === 3) return `${day}rd`;
  return `${day}th`;
}

/**
 * Computes the next YYYY-MM-DD occurrence strictly after currentDueDate.
 * Returns null if recurrence endDate has been exceeded.
 */
export function computeNextDueDate(
  currentDueDate: string,
  recurrence: TaskRecurrence
): string | null {
  const interval = Math.max(1, Math.floor(recurrence.interval || 1));
  const base = parseLocalDate(currentDueDate);
  let next: Date;

  switch (recurrence.frequency) {
    case 'daily': {
      next = new Date(base);
      next.setDate(base.getDate() + interval);
      break;
    }
    case 'weekdays': {
      next = new Date(base);
      do {
        next.setDate(next.getDate() + 1);
      } while (next.getDay() === 0 || next.getDay() === 6);
      break;
    }
    case 'weekly': {
      const days = Array.isArray(recurrence.daysOfWeek) && recurrence.daysOfWeek.length > 0
        ? Array.from(new Set(recurrence.daysOfWeek.filter((d) => d >= 0 && d <= 6))).sort((a, b) => a - b)
        : null;
      if (days && days.length > 0) {
        const curDay = base.getDay();
        const laterThisWeek = days.find((d) => d > curDay);
        if (laterThisWeek !== undefined) {
          next = new Date(base);
          next.setDate(base.getDate() + (laterThisWeek - curDay));
        } else {
          const daysUntilNextWeekStart = (7 - curDay) + days[0] + (interval - 1) * 7;
          next = new Date(base);
          next.setDate(base.getDate() + daysUntilNextWeekStart);
        }
      } else {
        next = new Date(base);
        next.setDate(base.getDate() + 7 * interval);
      }
      break;
    }
    case 'monthly': {
      const targetDay = Math.max(1, Math.min(31, recurrence.dayOfMonth || base.getDate()));
      const totalMonths = base.getFullYear() * 12 + base.getMonth() + interval;
      const targetYear = Math.floor(totalMonths / 12);
      const targetMonth = totalMonths % 12;
      const clampedDay = Math.min(targetDay, daysInMonth(targetYear, targetMonth));
      next = new Date(targetYear, targetMonth, clampedDay, 12, 0, 0, 0);
      break;
    }
    case 'yearly': {
      const targetYear = base.getFullYear() + interval;
      const targetMonth = base.getMonth();
      const clampedDay = Math.min(base.getDate(), daysInMonth(targetYear, targetMonth));
      next = new Date(targetYear, targetMonth, clampedDay, 12, 0, 0, 0);
      break;
    }
    default:
      return null;
  }

  const nextStr = formatLocalDate(next);
  if (recurrence.endDate && nextStr > recurrence.endDate.slice(0, 10)) {
    return null;
  }
  return nextStr;
}

export function formatRecurrenceLabel(recurrence?: TaskRecurrence): string {
  if (!recurrence) return '';
  const interval = Math.max(1, Math.floor(recurrence.interval || 1));

  switch (recurrence.frequency) {
    case 'daily':
      return interval === 1 ? 'Daily' : `Every ${interval} days`;
    case 'weekdays':
      return 'Weekdays';
    case 'weekly': {
      const days = Array.isArray(recurrence.daysOfWeek) && recurrence.daysOfWeek.length > 0
        ? Array.from(new Set(recurrence.daysOfWeek)).sort((a, b) => a - b)
        : [];
      if (days.length > 0 && interval === 1) {
        return days.length === 1
          ? `Every ${SHORT_DAYS[days[0]]}`
          : days.map((d) => SHORT_DAYS[d]).join(', ');
      }
      return interval === 1 ? 'Weekly' : `Every ${interval} weeks`;
    }
    case 'monthly': {
      const day = recurrence.dayOfMonth;
      if (day && interval === 1) return `Monthly (${ordinal(day)})`;
      return interval === 1 ? 'Monthly' : `Every ${interval} months`;
    }
    case 'yearly':
      return interval === 1 ? 'Yearly' : `Every ${interval} years`;
    default:
      return '';
  }
}

export function buildNextRecurringTask(
  completedTask: Task,
  todayStr?: string
): Omit<Task, 'id' | 'createdAt'> | null {
  if (!completedTask.recurrence) return null;
  const anchor = completedTask.dueDate || todayStr || formatLocalDate(new Date());
  const nextDue = computeNextDueDate(anchor, completedTask.recurrence);
  if (!nextDue) return null;

  return {
    title: completedTask.title,
    description: completedTask.description,
    status: 'todo',
    priority: completedTask.priority,
    dueDate: nextDue,
    dueTime: completedTask.dueTime,
    durationMinutes: completedTask.durationMinutes,
    recurrence: { ...completedTask.recurrence },
    reminderEnabled: completedTask.reminderEnabled,
    reminderPreset: completedTask.reminderPreset,
    reminderTime: completedTask.reminderTime,
    reminderTimes: completedTask.reminderTimes ? [...completedTask.reminderTimes] : undefined,
    category: completedTask.category,
    tags: completedTask.tags ? [...completedTask.tags] : undefined,
    subtasks: completedTask.subtasks?.map((st) => ({
      id: `st-${Math.random().toString(36).slice(2, 8)}`,
      title: st.title,
      completed: false,
    })),
  };
}

function escapeIcsText(val: string): string {
  return (val || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function unescapeIcsText(val: string): string {
  return (val || '')
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function toIcsDate(dateStr: string): string {
  return (dateStr || '').slice(0, 10).replace(/-/g, '');
}

function toIcsDateTime(dateStr: string, timeStr: string): string {
  const [hh = '09', mm = '00'] = timeStr.split(':');
  return `${toIcsDate(dateStr)}T${hh.padStart(2, '0')}${mm.padStart(2, '0')}00`;
}

function toRRule(recurrence: TaskRecurrence): string | null {
  const interval = Math.max(1, Math.floor(recurrence.interval || 1));
  const parts: string[] = [];

  if (recurrence.frequency === 'daily') {
    parts.push('FREQ=DAILY');
  } else if (recurrence.frequency === 'weekdays') {
    parts.push('FREQ=WEEKLY', 'BYDAY=MO,TU,WE,TH,FR');
  } else if (recurrence.frequency === 'weekly') {
    parts.push('FREQ=WEEKLY');
    if (recurrence.daysOfWeek && recurrence.daysOfWeek.length > 0) {
      parts.push(`BYDAY=${recurrence.daysOfWeek.map((d) => ICS_DAYS[d]).filter(Boolean).join(',')}`);
    }
  } else if (recurrence.frequency === 'monthly') {
    parts.push('FREQ=MONTHLY');
    if (recurrence.dayOfMonth) parts.push(`BYMONTHDAY=${recurrence.dayOfMonth}`);
  } else if (recurrence.frequency === 'yearly') {
    parts.push('FREQ=YEARLY');
  } else {
    return null;
  }

  if (interval > 1) parts.push(`INTERVAL=${interval}`);
  if (recurrence.endDate) parts.push(`UNTIL=${toIcsDate(recurrence.endDate)}T235959Z`);
  return parts.join(';');
}

export function generateIcsCalendar(tasks: Task[]): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Taskify//Schedule//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

  for (const task of tasks) {
    if (!task.dueDate || task.deletedAt) continue;
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${task.id}@taskify.local`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`SUMMARY:${escapeIcsText(task.title)}`);
    if (task.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(task.description)}`);
    }
    if (task.category) {
      lines.push(`CATEGORIES:${escapeIcsText(task.category)}`);
    }

    if (task.dueTime && /^\d{2}:\d{2}/.test(task.dueTime)) {
      const startDate = parseLocalDate(task.dueDate);
      const [h, m] = task.dueTime.split(':').map(Number);
      startDate.setHours(h || 0, m || 0, 0, 0);
      const durMins = Math.max(15, task.durationMinutes || 45);
      const endDate = new Date(startDate.getTime() + durMins * 60000);
      const endTimeStr = `${String(endDate.getHours()).padStart(2, '0')}:${String(endDate.getMinutes()).padStart(2, '0')}`;
      lines.push(`DTSTART:${toIcsDateTime(task.dueDate, task.dueTime)}`);
      lines.push(`DTEND:${toIcsDateTime(formatLocalDate(endDate), endTimeStr)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${toIcsDate(task.dueDate)}`);
      const nextDay = parseLocalDate(task.dueDate);
      nextDay.setDate(nextDay.getDate() + 1);
      lines.push(`DTEND;VALUE=DATE:${toIcsDate(formatLocalDate(nextDay))}`);
    }

    if (task.recurrence) {
      const rrule = toRRule(task.recurrence);
      if (rrule) lines.push(`RRULE:${rrule}`);
    }

    lines.push(`STATUS:${task.status === 'completed' ? 'COMPLETED' : 'CONFIRMED'}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

function parseIcsDateTimeToken(raw: string): { date: string; time?: string; ts?: number } | null {
  const clean = (raw || '').trim();
  // All-day YYYYMMDD
  const dateOnly = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly) {
    return { date: `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}` };
  }
  // Date-time YYYYMMDDTHHMMSS(Z)?
  const dtMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i);
  if (!dtMatch) return null;
  const [, y, mo, d, hh, mm, ss = '00', isUtc] = dtMatch;
  if (isUtc) {
    const dt = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), Number(ss)));
    return {
      date: formatLocalDate(dt),
      time: `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`,
      ts: dt.getTime(),
    };
  }
  const dt = new Date(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), Number(ss));
  return {
    date: `${y}-${mo}-${d}`,
    time: `${hh}:${mm}`,
    ts: dt.getTime(),
  };
}

function parseRRule(raw: string): TaskRecurrence | undefined {
  const map: Record<string, string> = {};
  raw.split(';').forEach((pair) => {
    const [k, v] = pair.split('=');
    if (k && v) map[k.trim().toUpperCase()] = v.trim().toUpperCase();
  });

  const freqMap: Record<string, TaskRecurrenceFrequency> = {
    DAILY: 'daily',
    WEEKLY: 'weekly',
    MONTHLY: 'monthly',
    YEARLY: 'yearly',
  };
  const freq = freqMap[map.FREQ];
  if (!freq) return undefined;

  const interval = map.INTERVAL ? Math.max(1, parseInt(map.INTERVAL, 10) || 1) : 1;
  const byDays = map.BYDAY
    ? map.BYDAY.split(',')
        .map((d) => ICS_DAY_TO_INDEX[d.slice(-2)])
        .filter((d): d is number => typeof d === 'number')
    : undefined;

  const isWeekdays =
    freq === 'weekly' &&
    interval === 1 &&
    byDays &&
    byDays.length === 5 &&
    [1, 2, 3, 4, 5].every((d) => byDays.includes(d));

  const recurrence: TaskRecurrence = {
    frequency: isWeekdays ? 'weekdays' : freq,
    interval,
  };
  if (!isWeekdays && byDays && byDays.length > 0) recurrence.daysOfWeek = byDays;
  if (map.BYMONTHDAY) {
    const dom = parseInt(map.BYMONTHDAY, 10);
    if (dom >= 1 && dom <= 31) recurrence.dayOfMonth = dom;
  }
  if (map.UNTIL) {
    const parsedUntil = parseIcsDateTimeToken(map.UNTIL);
    if (parsedUntil) recurrence.endDate = parsedUntil.date;
  }
  return recurrence;
}

/**
 * RFC 5545 .ics parser supporting Google Calendar, Apple Calendar, and Outlook exports.
 */
export function parseIcsCalendar(icsText: string): Array<Omit<Task, 'id' | 'createdAt'>> {
  if (!icsText || typeof icsText !== 'string') return [];
  // Unfold continuation lines per RFC 5545 Section 3.1
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  const imported: Array<Omit<Task, 'id' | 'createdAt'>> = [];
  let current: Record<string, string> | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.toUpperCase() === 'BEGIN:VEVENT') {
      current = {};
      continue;
    }
    if (line.toUpperCase() === 'END:VEVENT' && current) {
      const summary = unescapeIcsText(current.SUMMARY || '').trim();
      const start = parseIcsDateTimeToken(current.DTSTART || '');
      if (summary && start) {
        const end = current.DTEND ? parseIcsDateTimeToken(current.DTEND) : null;
        let durationMinutes: number | undefined;
        if (start.ts && end?.ts && end.ts > start.ts) {
          durationMinutes = Math.max(15, Math.min(720, Math.round((end.ts - start.ts) / 60000)));
        }
        const categoryRaw = unescapeIcsText(current.CATEGORIES || '').split(',')[0]?.trim();
        imported.push({
          title: summary,
          description: current.DESCRIPTION ? unescapeIcsText(current.DESCRIPTION).trim() || undefined : undefined,
          status: current.STATUS?.toUpperCase() === 'COMPLETED' ? 'completed' : 'todo',
          priority: 'medium',
          category: categoryRaw || 'Personal',
          dueDate: start.date,
          dueTime: start.time,
          durationMinutes,
          recurrence: current.RRULE ? parseRRule(current.RRULE) : undefined,
        });
      }
      current = null;
      continue;
    }

    if (current) {
      const colonIdx = rawLine.indexOf(':');
      if (colonIdx <= 0) continue;
      const keyPart = rawLine.slice(0, colonIdx);
      const valuePart = rawLine.slice(colonIdx + 1);
      const propName = keyPart.split(';')[0].trim().toUpperCase();
      if (!(propName in current)) {
        current[propName] = valuePart;
      }
    }
  }

  return imported;
}

export function downloadIcsFile(tasks: Task[], filename = 'taskify-schedule.ics'): void {
  if (typeof document === 'undefined') return;
  const ics = generateIcsCalendar(tasks);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
