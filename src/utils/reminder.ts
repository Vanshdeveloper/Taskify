import { Capacitor } from '@capacitor/core';
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications';
import type { ReminderPreset, Task, Habit, HabitLog, HabitTimeOfDay, NotificationStyle } from '../types';
import {
  buildBriefingSchedule,
  generateDaypartGreeting,
  getNextOccurrenceInTimeZone,
  getNowInTimeZone,
  resolveUserTimeZone,
  shouldSendDaypartBriefing,
  zonedWallClockToDate,
} from './daypartGreetings';
import {
  generateSmartNotification,
  getPeakVisitNudgeTimes,
  loadVisitProfile,
} from './smartNotifications';
import { focusTimerStore } from './focusTimer';
import { syncNativeTimer } from './widgetSync';

/**
 * Standard preset reminder time distributions for daily habits based on frequency count (1x - 5x max)
 */
export function generateDefaultReminderTimes(count: number): string[] {
  const c = Math.max(1, Math.min(5, count));
  switch (c) {
    case 1:
      return ['09:00'];
    case 2:
      return ['09:00', '18:00'];
    case 3:
      return ['09:00', '13:00', '18:00'];
    case 4:
      return ['09:00', '12:00', '15:00', '18:00'];
    case 5:
    default:
      return ['08:00', '11:00', '14:00', '17:00', '20:00'];
  }
}

/**
 * Pick a random HH:MM reminder inside the habit's active daytime window.
 * Keeps reminders out of quiet hours (21:30 - 07:00).
 */
export function generateRandomHabitTime(
  timeOfDay: HabitTimeOfDay = 'anytime',
  rng: () => number = Math.random
): string {
  const windows: Record<HabitTimeOfDay, [number, number]> = {
    morning: [7 * 60, 11 * 60 + 45],
    afternoon: [12 * 60, 17 * 60 + 45],
    evening: [18 * 60, 21 * 60 + 15],
    anytime: [8 * 60, 21 * 60],
  };
  const [startMin, endMin] = windows[timeOfDay] || windows.anytime;
  const span = Math.max(1, endMin - startMin);
  const picked = startMin + Math.floor(rng() * span);
  const h = Math.floor(picked / 60) % 24;
  const m = picked % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Generate recurring HH:MM slots every N hours from startTime through 21:15 (respects quiet hours).
 */
export function generateIntervalReminderTimes(
  intervalHours: number,
  startTime: string = '09:00',
  endMinutes: number = 21 * 60 + 15
): string[] {
  const stepHours = Math.max(1, Math.min(6, Math.round(intervalHours || 2)));
  const [hStr, mStr] = (startTime || '09:00').split(':');
  const startH = Math.max(6, Math.min(20, parseInt(hStr, 10) || 9));
  const startM = Math.max(0, Math.min(59, parseInt(mStr, 10) || 0));
  const stepMin = stepHours * 60;
  const slots: string[] = [];

  for (let mins = startH * 60 + startM; mins <= endMinutes; mins += stepMin) {
    const h = Math.floor(mins / 60) % 24;
    const m = mins % 60;
    slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    if (slots.length >= 16) break;
  }
  return slots.length ? slots : [startTime || '09:00'];
}

/**
 * Resolve today's effective reminder times for a habit across fixed, random, and hourly interval modes.
 * In random mode, generates a deterministic new time every day from habit.id + todayStr.
 */
export function resolveHabitReminderTimes(habit: Habit, todayStr: string): string[] {
  if (!habit.reminderEnabled) return [];

  if (habit.reminderMode === 'interval') {
    const interval = habit.reminderIntervalHours && habit.reminderIntervalHours > 0 ? habit.reminderIntervalHours : 2;
    const start = habit.reminderTimes?.[0] || (habit.timeOfDay === 'afternoon' ? '12:00' : habit.timeOfDay === 'evening' ? '18:00' : '09:00');
    return generateIntervalReminderTimes(interval, start);
  }

  if (habit.reminderMode === 'random') {
    let t = (stringToIntegerId(`${habit.id}:${todayStr}`) + 0x6d2b79f5) | 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const unitRand = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    const seededRng = () => unitRand;
    // Generate 1 fresh random time per day, plus 1 follow-up 2h later if still unchecked (capped to 21:15)
    const first = generateRandomHabitTime(habit.timeOfDay, seededRng);
    const [fh, fm] = first.split(':').map((v) => parseInt(v, 10));
    const followUpMins = fh * 60 + fm + 120;
    if (followUpMins <= 21 * 60 + 15) {
      const sh = Math.floor(followUpMins / 60);
      const sm = followUpMins % 60;
      return [first, `${String(sh).padStart(2, '0')}:${String(sm).padStart(2, '0')}`];
    }
    return [first];
  }

  return habit.reminderTimes && habit.reminderTimes.length > 0 ? habit.reminderTimes : ['09:00'];
}

/**
 * Calculate reminder time based on task's dueTime and chosen preset offset
 */
export function calculateTaskReminderTime(
  dueTime: string,
  preset: ReminderPreset,
  customTime?: string
): string {
  if (preset === 'custom') {
    return customTime || dueTime || '09:00';
  }

  if (!dueTime) {
    return '09:00';
  }

  const [hStr, mStr] = dueTime.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);

  if (isNaN(h) || isNaN(m)) {
    return dueTime;
  }

  let totalMinutes = h * 60 + m;

  if (preset === 'at_due') {
    totalMinutes = totalMinutes;
  } else if (preset === '15m_before') {
    totalMinutes = Math.max(0, totalMinutes - 15);
  } else if (preset === '1h_before') {
    totalMinutes = Math.max(0, totalMinutes - 60);
  } else if (preset === '1d_before') {
    // For 1 day before, default to same time of day or morning
    totalMinutes = Math.max(0, totalMinutes);
  }

  const remH = Math.floor(totalMinutes / 60) % 24;
  const remM = totalMinutes % 60;
  return `${String(remH).padStart(2, '0')}:${String(remM).padStart(2, '0')}`;
}

/**
 * Format HH:MM 24-hour time to 12-hour AM/PM string (e.g. "09:00 AM")
 */
export function formatTime12Hour(timeStr?: string): string {
  if (!timeStr) return '';
  const [hStr, mStr] = timeStr.split(':');
  const h = parseInt(hStr, 10);
  const m = mStr || '00';
  if (isNaN(h)) return timeStr;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${m.padStart(2, '0')} ${ampm}`;
}

/**
 * Convert arbitrary string to a deterministic positive 32-bit integer ID for Android AlarmManager
 */
export function stringToIntegerId(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  const id = Math.abs(hash) & 0x7fffffff;
  return id === 0 ? 1 : id;
}

/**
 * Initialize high-priority notification channel for Android 8+
 */
export async function initializeNotificationChannel(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.createChannel({
      id: 'taskify_reminders',
      name: 'Taskify Reminders',
      description: 'System reminders for scheduled tasks and daily habits',
      importance: 5, // High importance for heads-up banners
      visibility: 1, // Public on lockscreen
      vibration: false,
    });
    await LocalNotifications.createChannel({
      id: 'taskify_timer_complete',
      name: 'Timer Completed Alerts',
      description: 'Audible heads-up alert when a Focus or Break session finishes',
      importance: 5,
      visibility: 1,
      vibration: false,
    });
  } catch (err) {
    console.warn('[Notification] Failed to create channel:', err);
  }
}

/**
 * Request system / browser notification permission safely across native and web
 */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (Capacitor.isNativePlatform()) {
    try {
      await initializeNotificationChannel();
      const status = await LocalNotifications.requestPermissions();
      if (status.display === 'granted') {
        return 'granted';
      }
      return status.display === 'denied' ? 'denied' : 'default';
    } catch {
      return 'default';
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }

  if (Notification.permission === 'granted') {
    return 'granted';
  }

  try {
    const permission = await Notification.requestPermission();
    return permission;
  } catch {
    return Notification.permission;
  }
}

export interface NotificationSyncOptions {
  dailyBriefingEnabled?: boolean;
  smartNudgesEnabled?: boolean;
  notificationStyle?: NotificationStyle;
  morningBriefingTime?: string;
  eveningBriefingTime?: string;
  userTimeZone?: string;
  streakCount?: number;
}

/**
 * Synchronize native OS background alarms via @capacitor/local-notifications.
 * Schedules only user-enabled reminders and at most two calm timezone-aware daily briefings.
 */
export async function syncNativeScheduledReminders(
  tasks: Task[],
  habits: Habit[],
  userName: string = 'Alex',
  habitLogs: HabitLog[] = [],
  options?: NotificationSyncOptions
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    const perms = await LocalNotifications.checkPermissions();
    if (perms.display !== 'granted') {
      const requested = await LocalNotifications.requestPermissions();
      if (requested.display !== 'granted') return;
    }

    await initializeNotificationChannel();

    // Cancel previously scheduled alarms before re-registering current state
    await LocalNotifications.cancelAll();

    const notifications: LocalNotificationSchema[] = [];
    const nowMs = Date.now();
    const timeZone = resolveUserTimeZone(options?.userTimeZone);
    const zonedNow = getNowInTimeZone(timeZone, new Date(nowMs));
    const todayStr = zonedNow.dateKey;

    // Preserve active Focus/Pomodoro timer notification if running (allowWhileIdle prevents Doze delay)
    const timerSnap = focusTimerStore.getSnapshot();
    if (timerSnap.status === 'running' && timerSnap.remainingMs > 1000) {
      notifications.push({
        id: 99901,
        title: timerSnap.mode === 'focus' ? 'Focus session complete' : 'Break finished',
        body:
          timerSnap.mode === 'focus'
            ? 'Your focus session has ended.'
            : 'Break time is complete.',
        channelId: 'taskify_timer_complete',
        schedule: { at: new Date(nowMs + timerSnap.remainingMs), allowWhileIdle: true },
        smallIcon: 'ic_stat_taskify',
        iconColor: '#f26a36',
        autoCancel: true,
      });
    }

    // 1. Schedule one-time task reminders in the user's configured timezone
    tasks.forEach((t) => {
      if (t.status === 'completed' || !t.reminderEnabled) return;
      if (!t.dueDate) return;

      const targetTimes =
        t.reminderTimes && t.reminderTimes.length > 0
          ? t.reminderTimes
          : t.reminderTime || t.dueTime
          ? [t.reminderTime || t.dueTime!]
          : [];

      targetTimes.forEach((targetTime) => {
        const [yearStr, monthStr, dayStr] = t.dueDate.split('-');
        const [hStr, mStr] = targetTime.split(':');
        if (yearStr && monthStr && dayStr && hStr && mStr) {
          const scheduledDate = zonedWallClockToDate(
            parseInt(yearStr, 10),
            parseInt(monthStr, 10),
            parseInt(dayStr, 10),
            parseInt(hStr, 10),
            parseInt(mStr, 10),
            timeZone
          );

          if (scheduledDate.getTime() > nowMs + 5000) {
            const bodyText = t.dueTime
              ? `Due at ${formatTime12Hour(t.dueTime)} • ${t.category}`
              : `Scheduled today • ${t.category}`;
            const expandedBody = t.description ? `${bodyText}\n${t.description}` : bodyText;
            notifications.push({
              id: stringToIntegerId(`task-${t.id}-${t.dueDate}-${targetTime}`),
              title: `Task due: ${t.title}`,
              body: bodyText,
              largeBody: expandedBody,
              summaryText: t.category || 'Task Reminder',
              channelId: 'taskify_reminders',
              smallIcon: 'ic_stat_taskify',
              iconColor: '#f26a36',
              schedule: {
                at: scheduledDate,
                allowWhileIdle: true,
              },
              autoCancel: true,
              extra: { type: 'task', id: t.id },
            });
          }
        }
      });
    });

    // 2. Schedule recurring daily/random/interval habit reminders (stopped immediately once checked off today)
    habits.forEach((h) => {
      if (!h.reminderEnabled) return;
      const effectiveTimes = resolveHabitReminderTimes(h, todayStr);
      if (!effectiveTimes.length) return;

      const isCompletedToday = habitLogs.some(
        (l) => l.habitId === h.id && l.date === todayStr && (l.completed || l.currentCount >= h.targetCount)
      );

      effectiveTimes.forEach((time) => {
        const [hStr, mStr] = time.split(':');
        const hour = parseInt(hStr, 10);
        const minute = parseInt(mStr, 10);
        if (!isNaN(hour) && !isNaN(minute)) {
          const bodyText = `Target: ${h.targetCount} ${h.unit} • ${h.timeOfDay}`;
          const expandedBody = h.description ? `${bodyText}\n${h.description}` : bodyText;

          const scheduledToday = zonedWallClockToDate(
            zonedNow.year,
            zonedNow.month,
            zonedNow.day,
            hour,
            minute,
            timeZone
          );

          let scheduledDate: Date;
          if (isCompletedToday || scheduledToday.getTime() <= nowMs + 5000) {
            const nextDay = new Date(Date.UTC(zonedNow.year, zonedNow.month - 1, zonedNow.day + 1, 12, 0, 0));
            scheduledDate = zonedWallClockToDate(
              nextDay.getUTCFullYear(),
              nextDay.getUTCMonth() + 1,
              nextDay.getUTCDate(),
              hour,
              minute,
              timeZone
            );
          } else {
            scheduledDate = scheduledToday;
          }

          notifications.push({
            id: stringToIntegerId(`habit-${h.id}-${time}`),
            title: `Habit: ${h.name}`,
            body: bodyText,
            largeBody: expandedBody,
            summaryText: 'Habit Reminder',
            channelId: 'taskify_reminders',
            smallIcon: 'ic_stat_taskify',
            iconColor: '#f26a36',
            schedule: {
              at: scheduledDate,
              allowWhileIdle: true,
            },
            autoCancel: true,
            extra: { type: 'habit', id: h.id },
          });
        }
      });
    });

    // 3. Schedule at most 2 calm daily briefings in the user's timezone (no 2-hour poke spam)
    const briefingEnabled = options?.dailyBriefingEnabled !== false;
    if (briefingEnabled) {
      const pendingTasksToday = tasks.filter((t) => t.status !== 'completed' && t.dueDate === todayStr).length;
      const completedTasksToday = tasks.filter((t) => t.status === 'completed' && t.dueDate === todayStr).length;
      const pendingHabitsToday = habits.filter((h) => {
        const log = habitLogs.find((l) => l.habitId === h.id && l.date === todayStr);
        return !(log?.completed || (log && log.currentCount >= h.targetCount));
      }).length;
      const completedHabitsToday = Math.max(0, habits.length - pendingHabitsToday);
      const completedTodayCount = completedTasksToday + completedHabitsToday;

      const schedule = buildBriefingSchedule({
        morningBriefingTime: options?.morningBriefingTime,
        eveningBriefingTime: options?.eveningBriefingTime,
      });

      schedule.forEach((slot) => {
        if (!shouldSendDaypartBriefing(slot.slotId, pendingTasksToday, pendingHabitsToday, completedTodayCount)) {
          return;
        }
        const greeting = generateDaypartGreeting(
          slot.slotId,
          userName,
          pendingTasksToday,
          pendingHabitsToday,
          completedTodayCount
        );
        const nextAt = getNextOccurrenceInTimeZone(slot.timeStr, timeZone, new Date(nowMs));
        notifications.push({
          id: stringToIntegerId(`daypart-greeting-${slot.slotId}`),
          title: greeting.title,
          body: greeting.body,
          largeBody: greeting.body,
          summaryText: slot.label,
          channelId: 'taskify_reminders',
          smallIcon: 'ic_stat_taskify',
          iconColor: '#f26a36',
          schedule: {
            at: nextAt,
            allowWhileIdle: true,
          },
          autoCancel: true,
          extra: { type: 'daypart', slot: slot.slotId },
        });
      });
    }

    // 4. Adaptive visit-frequency smart nudges (respects quiet hours & avoids briefing collisions)
    if (options?.smartNudgesEnabled !== false) {
      const profile = loadVisitProfile();
      const avoid = [
        options?.morningBriefingTime || '09:30',
        options?.eveningBriefingTime || '20:00',
      ];
      const peakTimes = getPeakVisitNudgeTimes(profile, avoid);
      peakTimes.forEach((timeStr, idx) => {
        const hour = parseInt(timeStr.split(':')[0], 10);
        const copy = generateSmartNotification({
          userName,
          style: options?.notificationStyle || 'executive',
          tasks,
          habits,
          habitLogs,
          todayStr,
          localHour: hour,
          streakCount: options?.streakCount ?? 0,
          lastVisitAt: profile.lastVisitAt,
          nowMs,
          seed: idx + hour,
        });
        if (!copy) return;
        const nextAt = getNextOccurrenceInTimeZone(timeStr, timeZone, new Date(nowMs));
        notifications.push({
          id: stringToIntegerId(`smart-nudge-${idx}-${timeStr}`),
          title: copy.title,
          body: copy.body,
          largeBody: copy.body,
          summaryText: 'Smart Check-in',
          channelId: 'taskify_reminders',
          smallIcon: 'ic_stat_taskify',
          iconColor: '#f26a36',
          schedule: {
            at: nextAt,
            allowWhileIdle: true,
          },
          autoCancel: true,
          extra: { type: 'poke', kind: copy.kind },
        });
      });
    }

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }

    if (timerSnap.status === 'running' && timerSnap.remainingMs > 1000) {
      void syncNativeTimer(
        true,
        timerSnap.remainingSeconds,
        timerSnap.durationSeconds,
        undefined,
        timerSnap.mode
      );
    }
  } catch (err) {
    console.error('[Notification] Error syncing background reminders:', err);
  }
}

  /**
   * Trigger native OS notification when app is backgrounded / not active
   */
  export function sendNativeNotification(
    title: string,
    options?: { body?: string; icon?: string; tag?: string }
  ): boolean {
    if (Capacitor.isNativePlatform()) {
      try {
        const bodyText = options?.body || 'Taskify Reminder';
        LocalNotifications.schedule({
          notifications: [
            {
              id: (Date.now() & 0x7fffffff) || 1,
              title,
              body: bodyText,
              largeBody: bodyText,
              channelId: 'taskify_reminders',
              smallIcon: 'ic_stat_taskify',
              iconColor: '#f26a36',
              autoCancel: true,
            },
          ],
        });
      return true;
    } catch {
      return false;
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  if (Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body: options?.body || 'Taskify Reminder',
        icon: options?.icon || '/favicon.ico',
        tag: options?.tag,
      });
      return true;
    } catch {
      return false;
    }
  }

  return false;
}
