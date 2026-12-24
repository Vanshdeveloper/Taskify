package com.taskify.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.SystemClock;

/**
 * Fires via AlarmManager (allow-while-idle) when a Focus or Break timer expires while
 * Taskify is backgrounded, minimized, killed, or the screen is off.
 * Releases Focus Shield, notifies widgets/Quick Tile, records completion for JS sync,
 * and posts a high-priority audible notification with vibration.
 */
public class TaskifyTimerCompleteReceiver extends BroadcastReceiver {

    public static final String ACTION_TIMER_COMPLETE_ALARM = "com.taskify.app.ACTION_TIMER_COMPLETE_ALARM";
    public static final String EXTRA_MODE = "extra_mode";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null) return;
        try {
            Context appCtx = context.getApplicationContext();
            SharedPreferences prefs = appCtx.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            boolean running = prefs.getBoolean("timer_running", false);
            long endTime = prefs.getLong("timer_end_time", 0L);
            long nowElapsed = SystemClock.elapsedRealtime();

            // Ignore stale alarms if user paused/reset or extended the timer
            if (!running) {
                return;
            }
            if (endTime > 0L && nowElapsed + 1500L < endTime) {
                TaskifyFocusShieldManager.scheduleCompletionAlarm(
                        appCtx,
                        endTime,
                        prefs.getString(TaskifyFocusShieldManager.KEY_FOCUS_MODE, "focus")
                );
                return;
            }

            String mode = intent != null && intent.getStringExtra(EXTRA_MODE) != null
                    ? intent.getStringExtra(EXTRA_MODE)
                    : prefs.getString(TaskifyFocusShieldManager.KEY_FOCUS_MODE, "focus");
            String boundTask = prefs.getString(TaskifyFocusShieldManager.KEY_BOUND_TASK_TITLE, "");

            prefs.edit()
                    .putBoolean("timer_running", false)
                    .putBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_ACTIVE, false)
                    .putLong("timer_duration_ms", 0L)
                    .apply();

            TaskifyTimerWidgetProvider.stopLiveProgressTicker();
            TaskifyFocusShieldManager.recordPendingAction(appCtx, "timer-complete", 0);
            TaskifyFocusShieldManager.reconcileBlockerService(appCtx);
            TaskifyTimerWidgetProvider.updateAllWidgets(appCtx);
            TaskifyLiveTimerNotification.postTimerCompletedNotification(appCtx, mode, boundTask);
        } catch (Throwable ignored) {}
    }
}
