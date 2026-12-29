import { Capacitor } from '@capacitor/core';
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications';
import type { ReminderPreset, Task, Habit, HabitLog } from '../types';
import {
  buildBriefingSchedule,
  generateDaypartGreeting,
  getNextOccurrenceInTimeZone,
  getNowInTimeZone,
  resolveUserTimeZone,
  shouldSendDaypartBriefing,
  zonedWallClockToDate,
} from './daypartGreetings';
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
      vibration: true,
    });
    await LocalNotifications.createChannel({
      id: 'taskify_timer_complete',
      name: 'Timer Completed Alerts',
      description: 'Audible heads-up alert when a Focus or Break session finishes',
      importance: 5,
      visibility: 1,
      vibration: true,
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
  morningBriefingTime?: string;
  eveningBriefingTime?: string;
  userTimeZone?: string;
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

    // 2. Schedule daily habit reminders (gated against habits already completed today)
    habits.forEach((h) => {
      if (!h.reminderEnabled || !h.reminderTimes || !h.reminderTimes.length) return;

      const isCompletedToday = habitLogs.some(
        (l) => l.habitId === h.id && l.date === todayStr && (l.completed || l.currentCount >= h.targetCount)
      );

      h.reminderTimes.forEach((time) => {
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
