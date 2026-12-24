package com.taskify.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.widget.RemoteViews;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.text.DateFormat;
import java.util.Date;
import java.util.Set;

/**
 * Unified, low-overhead Customized Live Timer Notification displayed while any
 * Focus or Break session is actively running. Powered by native Android Chronometer
 * countdown so every second updates crisply on the Notification Shade & Lock Screen
 * without waking Java or JS.
 */
public final class TaskifyLiveTimerNotification {

    public static final String CHANNEL_ID = "taskify_live_timer";
    public static final int NOTIFICATION_ID = 42010;
    public static final String COMPLETION_CHANNEL_ID = "taskify_timer_complete";
    public static final int COMPLETION_NOTIFICATION_ID = 42020;
    private static final String KEY_LAST_COMPLETION_ALERT_TS = "last_completion_alert_wall_ts";
    private static final long COMPLETION_DEDUP_WINDOW_MS = 4000L;

    private TaskifyLiveTimerNotification() {}

    public static boolean shouldShowLiveTimer(boolean running, long remainingMs) {
        return running && remainingMs > 0L;
    }

    public static String formatModeTitle(String mode) {
        if ("shortBreak".equalsIgnoreCase(mode)) return "Short Break";
        if ("longBreak".equalsIgnoreCase(mode)) return "Long Break";
        return "Focus Session";
    }

    public static String formatNotificationSubtitle(
            String boundTask,
            boolean shieldActive,
            int blockedCount,
            String mode
    ) {
        String cleanTask = boundTask != null ? boundTask.trim() : "";
        boolean isFocus = mode == null || "focus".equalsIgnoreCase(mode);
        if (isFocus && shieldActive && blockedCount > 0) {
            String shieldTag = blockedCount == 1 ? "1 app shielded" : blockedCount + " apps shielded";
            return cleanTask.isEmpty() ? shieldTag : cleanTask + " \u2022 " + shieldTag;
        }
        if (!cleanTask.isEmpty() && isFocus) {
            return cleanTask;
        }
        return isFocus ? "Stay in deep flow" : "Recharge before next block";
    }

    public static void ensureChannel(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(CHANNEL_ID) == null) {
                NotificationChannel channel = new NotificationChannel(
                        CHANNEL_ID,
                        "Live Focus Timer",
                        NotificationManager.IMPORTANCE_LOW
                );
                channel.setDescription("Live countdown notification while Focus or Break timer is running.");
                channel.setShowBadge(false);
                channel.enableVibration(false);
                channel.setSound(null, null);
                channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                nm.createNotificationChannel(channel);
            }
        } catch (Throwable ignored) {}
    }

    public static void ensureCompletionChannel(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(COMPLETION_CHANNEL_ID) == null) {
                Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                if (soundUri == null) {
                    soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                }
                AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build();
                NotificationChannel channel = new NotificationChannel(
                        COMPLETION_CHANNEL_ID,
                        "Timer Completed Alerts",
                        NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Audible heads-up alert when a Focus or Break session finishes.");
                channel.enableVibration(true);
                channel.setVibrationPattern(new long[]{0L, 220L, 120L, 280L});
                channel.setSound(soundUri, attrs);
                channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                nm.createNotificationChannel(channel);
            }
        } catch (Throwable ignored) {}
    }

    public static boolean shouldEmitCompletionAlert(long lastAlertWallTs, long nowWallTs) {
        return lastAlertWallTs <= 0L || nowWallTs < lastAlertWallTs || (nowWallTs - lastAlertWallTs) >= COMPLETION_DEDUP_WINDOW_MS;
    }

    public static void postTimerCompletedNotification(Context context, String mode, String boundTask) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext();
        SharedPreferences prefs = appCtx.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        long nowWall = System.currentTimeMillis();
        long lastTs = prefs.getLong(KEY_LAST_COMPLETION_ALERT_TS, 0L);
        if (!shouldEmitCompletionAlert(lastTs, nowWall)) {
            return;
        }
        prefs.edit().putLong(KEY_LAST_COMPLETION_ALERT_TS, nowWall).apply();

        cancel(appCtx);
        TaskifyFocusShieldManager.cancelCompletionAlarm(appCtx);
        ensureCompletionChannel(appCtx);

        boolean isFocus = mode == null || "focus".equalsIgnoreCase(mode);
        String title = isFocus ? "Focus session complete" : "Break finished";
        String cleanTask = boundTask != null ? boundTask.trim() : "";
        String body = isFocus
                ? (cleanTask.isEmpty() ? "Time for a well-deserved break." : "Finished: " + cleanTask)
                : "Ready for your next focus session.";

        Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        if (soundUri == null) {
            soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        }

        Intent openIntent = new Intent(appCtx, MainActivity.class);
        openIntent.putExtra("quick_action", "focus");
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        int pFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentPending = PendingIntent.getActivity(appCtx, 42022, openIntent, pFlags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(appCtx, COMPLETION_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_taskify)
                .setColor(0xFFF26A36)
                .setContentTitle(title)
                .setContentText(body)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setSound(soundUri)
                .setVibrate(new long[]{0L, 220L, 120L, 280L})
                .setContentIntent(contentPending);

        try {
            NotificationManagerCompat nm = NotificationManagerCompat.from(appCtx);
            if (nm.areNotificationsEnabled()) {
                nm.notify(COMPLETION_NOTIFICATION_ID, builder.build());
            }
        } catch (SecurityException ignored) {
        } catch (Throwable ignored) {}
    }

    public static void clearTimerCompletedNotification(Context context) {
        if (context == null) return;
        try {
            NotificationManagerCompat.from(context.getApplicationContext()).cancel(COMPLETION_NOTIFICATION_ID);
        } catch (Throwable ignored) {}
    }

    public static Notification buildNotification(Context context) {
        ensureChannel(context);

        SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        long nowElapsed = SystemClock.elapsedRealtime();
        long remainingMs = TaskifyFocusShieldManager.getRemainingMillis(context, nowElapsed);
        long endElapsed = prefs.getBoolean("timer_running", false)
                ? prefs.getLong("timer_end_time", nowElapsed + remainingMs)
                : nowElapsed + remainingMs;
        if (endElapsed <= nowElapsed) {
            endElapsed = nowElapsed + Math.max(1000L, remainingMs);
        }

        int preset = prefs.getInt("timer_preset_selected", 25);
        int totalDurationSec = prefs.getInt("timer_total_duration_sec", Math.max(60, preset * 60));
        int progressPermille = TaskifyFocusShieldManager.computeShieldProgressPermille(totalDurationSec, remainingMs);

        String mode = prefs.getString(TaskifyFocusShieldManager.KEY_FOCUS_MODE, "focus");
        String boundTask = prefs.getString(TaskifyFocusShieldManager.KEY_BOUND_TASK_TITLE, "");
        boolean strictMode = prefs.getBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_STRICT, false);
        Set<String> blocked = TaskifyFocusShieldManager.getBlockedPackagesSet(context);
        boolean shieldActive = TaskifyFocusShieldManager.isShieldLockCurrentlyActive(context, nowElapsed)
                && TaskifyFocusShieldManager.hasRequiredPermissions(context);

        String modeTitle = formatModeTitle(mode);
        String subtitle = formatNotificationSubtitle(boundTask, shieldActive, blocked.size(), mode);
        long endWallTime = System.currentTimeMillis() + Math.max(1000L, remainingMs);
        String endClockStr = "Ends " + DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date(endWallTime));

        RemoteViews compactView = new RemoteViews(context.getPackageName(), R.layout.taskify_notification_live_timer);
        compactView.setTextViewText(R.id.notif_mode_title, modeTitle);
        compactView.setTextViewText(R.id.notif_subtitle, subtitle);
        compactView.setChronometerCountDown(R.id.notif_chronometer, true);
        compactView.setChronometer(R.id.notif_chronometer, endElapsed, "%s", true);

        RemoteViews expandedView = new RemoteViews(context.getPackageName(), R.layout.taskify_notification_live_timer_expanded);
        expandedView.setTextViewText(R.id.notif_mode_title, modeTitle);
        expandedView.setTextViewText(R.id.notif_subtitle, subtitle);
        expandedView.setTextViewText(R.id.notif_end_clock, endClockStr);
        expandedView.setChronometerCountDown(R.id.notif_chronometer, true);
        expandedView.setChronometer(R.id.notif_chronometer, endElapsed, "%s", true);
        expandedView.setProgressBar(R.id.notif_progress, 1000, progressPermille, false);

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.putExtra("quick_action", "focus");
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        int pFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentPending = PendingIntent.getActivity(context, 42011, openIntent, pFlags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_taskify)
                .setColor(0xFFF26A36)
                .setContentTitle(modeTitle)
                .setContentText(subtitle)
                .setUsesChronometer(true)
                .setChronometerCountDown(true)
                .setWhen(endWallTime)
                .setShowWhen(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(NotificationCompat.CATEGORY_PROGRESS)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setContentIntent(contentPending)
                .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
                .setCustomContentView(compactView)
                .setCustomBigContentView(expandedView);

        boolean allowDirectControls = !(shieldActive && strictMode);
        if (allowDirectControls) {
            Intent pauseIntent = new Intent(context, TaskifyTimerWidgetProvider.class);
            pauseIntent.setAction(TaskifyTimerWidgetProvider.ACTION_TIMER_TOGGLE);
            PendingIntent pausePending = PendingIntent.getBroadcast(context, 42013, pauseIntent, pFlags);
            builder.addAction(0, "Pause", pausePending);

            Intent stopIntent = new Intent(context, TaskifyTimerWidgetProvider.class);
            stopIntent.setAction(TaskifyTimerWidgetProvider.ACTION_TIMER_STOP);
            PendingIntent stopPending = PendingIntent.getBroadcast(context, 42014, stopIntent, pFlags);
            builder.addAction(0, "Stop", stopPending);
        }

        return builder.build();
    }

    public static void sync(Context context) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext();
        SharedPreferences prefs = appCtx.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        boolean running = prefs.getBoolean("timer_running", false);
        long nowElapsed = SystemClock.elapsedRealtime();
        long endTime = prefs.getLong("timer_end_time", 0L);
        long remainingMs = running ? Math.max(0L, endTime - nowElapsed) : 0L;

        NotificationManagerCompat nm = NotificationManagerCompat.from(appCtx);
        if (!shouldShowLiveTimer(running, remainingMs)) {
            cancel(appCtx);
            return;
        }

        try {
            if (nm.areNotificationsEnabled()) {
                nm.notify(NOTIFICATION_ID, buildNotification(appCtx));
            }
        } catch (SecurityException ignored) {
        } catch (Throwable ignored) {}
    }

    public static void cancel(Context context) {
        if (context == null) return;
        try {
            NotificationManagerCompat.from(context.getApplicationContext()).cancel(NOTIFICATION_ID);
        } catch (Throwable ignored) {}
    }
}
