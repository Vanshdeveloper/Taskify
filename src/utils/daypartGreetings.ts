/**
 * Timezone-Aware Daily Briefings
 *
 * Delivers at most two calm, professional summaries per day (Morning Briefing and Evening Summary)
 * calibrated to the user's chosen IANA timezone (or device timezone by default).
 */

export type Daypart = 'morning' | 'afternoon' | 'night';

export interface DaypartSlot {
  slotId: Daypart;
  hour: number;
  minute: number;
  timeStr: string;
  label: string;
}

export const DEFAULT_MORNING_BRIEFING_TIME = '09:30';
export const DEFAULT_EVENING_BRIEFING_TIME = '20:00';

export const DAYPART_SCHEDULE: DaypartSlot[] = [
  { slotId: 'morning', hour: 9, minute: 30, timeStr: DEFAULT_MORNING_BRIEFING_TIME, label: 'Morning Briefing' },
  { slotId: 'night', hour: 20, minute: 0, timeStr: DEFAULT_EVENING_BRIEFING_TIME, label: 'Evening Summary' },
];

export interface DaypartNotification {
  daypart: Daypart;
  title: string;
  body: string;
  emoji: string;
  isAllDone: boolean;
}

export interface ZonedNow {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  hhmm: string;
  dateKey: string; // YYYY-MM-DD
  timeZone: string;
}

const COMMON_TIMEZONE_IDS: Array<{ value: string; label: string }> = [
  { value: 'UTC', label: 'UTC' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (Los Angeles)' },
  { value: 'America/Denver', label: 'Mountain Time (Denver)' },
  { value: 'America/Chicago', label: 'Central Time (Chicago)' },
  { value: 'America/New_York', label: 'Eastern Time (New York)' },
  { value: 'America/Sao_Paulo', label: 'Brasilia Time (Sao Paulo)' },
  { value: 'Europe/London', label: 'GMT / BST (London)' },
  { value: 'Europe/Paris', label: 'CET (Paris / Berlin)' },
  { value: 'Europe/Istanbul', label: 'TRT (Istanbul)' },
  { value: 'Asia/Dubai', label: 'GST (Dubai)' },
  { value: 'Asia/Kolkata', label: 'IST (India - Kolkata)' },
  { value: 'Asia/Kathmandu', label: 'NPT (Kathmandu)' },
  { value: 'Asia/Dhaka', label: 'BST (Dhaka)' },
  { value: 'Asia/Bangkok', label: 'ICT (Bangkok)' },
  { value: 'Asia/Singapore', label: 'SGT (Singapore)' },
  { value: 'Asia/Shanghai', label: 'CST (Shanghai)' },
  { value: 'Asia/Tokyo', label: 'JST (Tokyo)' },
  { value: 'Australia/Sydney', label: 'AEST (Sydney)' },
  { value: 'Pacific/Auckland', label: 'NZST (Auckland)' },
];

export function isValidTimeZone(tz?: string): boolean {
  if (!tz || tz === 'auto') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function getDeviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function resolveUserTimeZone(preferredTimeZone?: string): string {
  if (isValidTimeZone(preferredTimeZone)) {
    return preferredTimeZone!;
  }
  return getDeviceTimeZone();
}

export function getCommonTimeZones(): Array<{ value: string; label: string }> {
  const deviceTz = getDeviceTimeZone();
  return [
    { value: 'auto', label: `Device Timezone (${deviceTz})` },
    ...COMMON_TIMEZONE_IDS,
  ];
}

export function parseTimeHHMM(timeStr: string | undefined, fallback: string): { hour: number; minute: number; timeStr: string } {
  const raw = (timeStr || fallback).trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})$/);
  const fbMatch = fallback.match(/^(\d{1,2}):(\d{2})$/)!;
  const hour = match ? Math.max(0, Math.min(23, parseInt(match[1], 10))) : parseInt(fbMatch[1], 10);
  const minute = match ? Math.max(0, Math.min(59, parseInt(match[2], 10))) : parseInt(fbMatch[2], 10);
  return {
    hour,
    minute,
    timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}

export function buildBriefingSchedule(options?: {
  morningBriefingTime?: string;
  eveningBriefingTime?: string;
}): DaypartSlot[] {
  const morning = parseTimeHHMM(options?.morningBriefingTime, DEFAULT_MORNING_BRIEFING_TIME);
  const evening = parseTimeHHMM(options?.eveningBriefingTime, DEFAULT_EVENING_BRIEFING_TIME);
  return [
    { slotId: 'morning', hour: morning.hour, minute: morning.minute, timeStr: morning.timeStr, label: 'Morning Briefing' },
    { slotId: 'night', hour: evening.hour, minute: evening.minute, timeStr: evening.timeStr, label: 'Evening Summary' },
  ];
}

export function getNowInTimeZone(preferredTimeZone?: string, date: Date = new Date()): ZonedNow {
  const timeZone = resolveUserTimeZone(preferredTimeZone);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value || '00';
  const year = parseInt(get('year'), 10);
  const month = parseInt(get('month'), 10);
  const day = parseInt(get('day'), 10);
  const rawHour = parseInt(get('hour'), 10);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = parseInt(get('minute'), 10);
  const hhmm = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const dateKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hour, minute, hhmm, dateKey, timeZone };
}

/**
 * Convert a wall-clock date/time in a specific IANA timezone to the exact UTC Date instant.
 * Two-pass refinement handles DST transitions and fractional-hour offsets (e.g. Asia/Kolkata +05:30).
 */
export function zonedWallClockToDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  preferredTimeZone?: string
): Date {
  const timeZone = resolveUserTimeZone(preferredTimeZone);
  const targetUtcAsIfLocal = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  let guessMs = targetUtcAsIfLocal;
  for (let i = 0; i < 2; i++) {
    const represented = getNowInTimeZone(timeZone, new Date(guessMs));
    const representedAsUtc = Date.UTC(
      represented.year,
      represented.month - 1,
      represented.day,
      represented.hour,
      represented.minute,
      0,
      0
    );
    const diffMs = targetUtcAsIfLocal - representedAsUtc;
    guessMs += diffMs;
    if (diffMs === 0) break;
  }

  return new Date(guessMs);
}

/**
 * Return the next future UTC Date matching HH:MM in the user's chosen timezone.
 */
export function getNextOccurrenceInTimeZone(
  timeStr: string,
  preferredTimeZone?: string,
  referenceDate: Date = new Date()
): Date {
  const timeZone = resolveUserTimeZone(preferredTimeZone);
  const parsed = parseTimeHHMM(timeStr, DEFAULT_MORNING_BRIEFING_TIME);
  const nowParts = getNowInTimeZone(timeZone, referenceDate);

  let candidate = zonedWallClockToDate(
    nowParts.year,
    nowParts.month,
    nowParts.day,
    parsed.hour,
    parsed.minute,
    timeZone
  );

  if (candidate.getTime() <= referenceDate.getTime() + 5000) {
    const nextDay = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day + 1, 12, 0, 0));
    candidate = zonedWallClockToDate(
      nextDay.getUTCFullYear(),
      nextDay.getUTCMonth() + 1,
      nextDay.getUTCDate(),
      parsed.hour,
      parsed.minute,
      timeZone
    );
  }

  return candidate;
}

/**
 * Determine current daypart based on 24-hour hour number.
 */
export function getDaypartForHour(hour: number): Daypart {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  return 'night';
}

/**
 * Generate calm, professional briefing copy (never claims "clean sweep" in the morning when empty).
 */
export function generateDaypartGreeting(
  daypart: Daypart,
  userName: string,
  pendingTasksCount: number,
  pendingHabitsCount: number,
  completedTodayCount: number = 0
): DaypartNotification {
  const name = userName?.trim() || 'Alex';
  const totalPending = pendingTasksCount + pendingHabitsCount;
  const isAllDone = totalPending === 0;

  if (isAllDone) {
    if (daypart === 'morning') {
      return {
        daypart,
        emoji: '',
        title: `Morning briefing, ${name}`,
        body:
          completedTodayCount > 0
            ? 'Your scheduled items for this morning are complete.'
            : 'No tasks or habits are scheduled yet for today.',
        isAllDone: true,
      };
    }
    if (daypart === 'afternoon') {
      return {
        daypart,
        emoji: '',
        title: `Afternoon update, ${name}`,
        body: 'No remaining items scheduled for this afternoon.',
        isAllDone: true,
      };
    }
    return {
      daypart,
      emoji: '',
      title: `Evening summary, ${name}`,
      body:
        completedTodayCount > 0
          ? 'All scheduled items for today are complete.'
          : 'No open items remain on your schedule.',
      isAllDone: true,
    };
  }

  const parts: string[] = [];
  if (pendingTasksCount > 0) {
    parts.push(`${pendingTasksCount} ${pendingTasksCount === 1 ? 'task' : 'tasks'}`);
  }
  if (pendingHabitsCount > 0) {
    parts.push(`${pendingHabitsCount} ${pendingHabitsCount === 1 ? 'habit' : 'habits'}`);
  }
  const pendingSummary = parts.join(' and ');

  switch (daypart) {
    case 'morning':
      return {
        daypart,
        emoji: '',
        title: `Morning briefing, ${name}`,
        body: `${pendingSummary} scheduled today.`,
        isAllDone: false,
      };
    case 'afternoon':
      return {
        daypart,
        emoji: '',
        title: `Afternoon update, ${name}`,
        body: `${pendingSummary} open for today.`,
        isAllDone: false,
      };
    case 'night':
    default:
      return {
        daypart,
        emoji: '',
        title: `Evening summary, ${name}`,
        body: `${pendingSummary} remaining today.`,
        isAllDone: false,
      };
  }
}

/**
 * Decide whether a scheduled daily briefing should actually notify the user.
 * Suppresses empty morning briefings so users never wake up to unnecessary alerts.
 */
export function shouldSendDaypartBriefing(
  daypart: Daypart,
  pendingTasksCount: number,
  pendingHabitsCount: number,
  completedTodayCount: number = 0
): boolean {
  const totalPending = pendingTasksCount + pendingHabitsCount;
  if (daypart === 'morning') {
    return totalPending > 0;
  }
  return totalPending > 0 || completedTodayCount > 0;
}
