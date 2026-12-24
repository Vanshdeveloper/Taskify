package com.taskify.app;

import android.app.AlarmManager;
import android.app.AppOpsManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Process;
import android.os.SystemClock;
import android.provider.Settings;
import android.service.quicksettings.TileService;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Shared coordinator and pure state/safety engine for Taskify Focus Shield.
 * Bridges TaskifyNativeWidgetPlugin, TaskifyTimerWidgetProvider, TaskifyFocusTileService,
 * TaskifyAppBlockerService, TaskifyLockShieldActivity, and TaskifyBootReceiver.
 */
public final class TaskifyFocusShieldManager {

    public static final String KEY_FOCUS_LOCK_ENABLED = "focus_lock_enabled";
    public static final String KEY_FOCUS_LOCK_STRICT = "focus_lock_strict";
    public static final String KEY_FOCUS_TILE_AUTO_START = "focus_tile_auto_start";
    public static final String KEY_BLOCKED_PACKAGES_JSON = "blocked_packages_json";
    public static final String KEY_FOCUS_MODE = "focus_mode";
    public static final String KEY_BOUND_TASK_TITLE = "focus_bound_task_title";
    public static final String KEY_FOCUS_LOCK_ACTIVE = "focus_lock_active";
    public static final int SHIELD_OVERLAY_BACKGROUND_COLOR = 0xFF09090B;
    private static final int COMPLETION_ALARM_REQUEST_CODE = 42021;
    private static final int MAX_PENDING_ACTIONS = 40;

    private static final Set<String> PROTECTED_PACKAGES = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "com.taskify.app",
            "com.android.settings",
            "com.android.dialer",
            "com.google.android.dialer",
            "com.samsung.android.dialer",
            "com.oneplus.dialer",
            "com.miui.contacts",
            "com.android.contacts",
            "com.android.phone",
            "com.android.server.telecom",
            "com.android.systemui",
            "com.android.emergency",
            "com.android.permissioncontroller",
            "com.google.android.permissioncontroller",
            "com.samsung.android.permissioncontroller",
            "com.android.packageinstaller",
            "com.google.android.packageinstaller"
    )));

    private TaskifyFocusShieldManager() {}

    public static long coercePositiveLong(Object raw, long fallback) {
        if (raw instanceof Number) {
            double d = ((Number) raw).doubleValue();
            if (Double.isFinite(d)) {
                long val = Math.round(d);
                if (val > 0L) return val;
            }
        } else if (raw instanceof String) {
            try {
                double d = Double.parseDouble(((String) raw).trim());
                if (Double.isFinite(d)) {
                    long val = Math.round(d);
                    if (val > 0L) return val;
                }
            } catch (NumberFormatException ignored) {}
        }
        return fallback;
    }

    public static long coerceNonNegativeLong(Object raw, long fallback) {
        if (raw instanceof Number) {
            double d = ((Number) raw).doubleValue();
            if (Double.isFinite(d)) {
                long val = Math.round(d);
                if (val >= 0L) return val;
            }
        } else if (raw instanceof String) {
            try {
                double d = Double.parseDouble(((String) raw).trim());
                if (Double.isFinite(d)) {
                    long val = Math.round(d);
                    if (val >= 0L) return val;
                }
            } catch (NumberFormatException ignored) {}
        }
        return fallback;
    }

    public static boolean isProtectedPackage(String packageName) {
        if (packageName == null) return true;
        String normalized = packageName.trim().toLowerCase(Locale.ROOT);
        if (normalized.isEmpty()) return true;
        if (PROTECTED_PACKAGES.contains(normalized)) return true;
        return normalized.contains("incallui")
                || normalized.contains("emergency")
                || normalized.contains("telecom");
    }

    /**
     * Transient system overlays (notification shade, volume HUD, Recents gesture bar)
     * must not overwrite the underlying active app in UsageEvents tracking so returning
     * from minimization/Recents or closing the shade never bypasses Focus Shield.
     */
    public static boolean isTransientSystemUiPackage(String packageName) {
        if (packageName == null) return true;
        String normalized = packageName.trim().toLowerCase(Locale.ROOT);
        return normalized.isEmpty() || "com.android.systemui".equals(normalized);
    }

    public static boolean isForegroundUsageEvent(int eventType, int sdkInt) {
        return eventType == android.app.usage.UsageEvents.Event.MOVE_TO_FOREGROUND
                || (sdkInt >= Build.VERSION_CODES.Q
                && eventType == android.app.usage.UsageEvents.Event.ACTIVITY_RESUMED);
    }

    public static List<String> sanitizeBlockedPackages(List<String> packages) {
        if (packages == null || packages.isEmpty()) {
            return Collections.emptyList();
        }
        Set<String> seen = new LinkedHashSet<>();
        for (String pkg : packages) {
            if (pkg == null) continue;
            String trimmed = pkg.trim();
            if (!trimmed.isEmpty() && !isProtectedPackage(trimmed)) {
                seen.add(trimmed);
            }
        }
        return new ArrayList<>(seen);
    }

    public static Set<String> parseBlockedPackagesJson(String json) {
        Set<String> result = new LinkedHashSet<>();
        if (json == null) return result;
        String trimmed = json.trim();
        if (trimmed.length() < 2 || trimmed.charAt(0) != '[' || trimmed.charAt(trimmed.length() - 1) != ']') {
            return result;
        }

        boolean inQuotes = false;
        boolean escaped = false;
        StringBuilder current = new StringBuilder();
        for (int i = 1; i < trimmed.length() - 1; i++) {
            char c = trimmed.charAt(i);
            if (!inQuotes) {
                if (c == '"') {
                    inQuotes = true;
                    current.setLength(0);
                }
                continue;
            }
            if (escaped) {
                current.append(c);
                escaped = false;
            } else if (c == '\\') {
                escaped = true;
            } else if (c == '"') {
                inQuotes = false;
                String pkg = current.toString().trim();
                if (!pkg.isEmpty() && !isProtectedPackage(pkg)) {
                    result.add(pkg);
                }
            } else {
                current.append(c);
            }
        }
        return result;
    }

    public static Set<String> getBlockedPackagesSet(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        return parseBlockedPackagesJson(prefs.getString(KEY_BLOCKED_PACKAGES_JSON, "[]"));
    }

    public static boolean shouldLockBeActive(
            boolean enabled,
            boolean timerRunning,
            String focusMode,
            long endTimeElapsed,
            long nowElapsed,
            int blockedCount
    ) {
        if (!enabled || !timerRunning) return false;
        if (focusMode != null && !"focus".equalsIgnoreCase(focusMode)) return false;
        if (blockedCount <= 0) return false;
        return endTimeElapsed > 0 && nowElapsed < endTimeElapsed;
    }

    public static boolean isShieldLockCurrentlyActive(Context context, long nowElapsed) {
        SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        boolean enabled = prefs.getBoolean(KEY_FOCUS_LOCK_ENABLED, false);
        boolean running = prefs.getBoolean("timer_running", false);
        String mode = prefs.getString(KEY_FOCUS_MODE, "focus");
        long endTime = prefs.getLong("timer_end_time", 0L);
        Set<String> blocked = parseBlockedPackagesJson(prefs.getString(KEY_BLOCKED_PACKAGES_JSON, "[]"));
        return shouldLockBeActive(enabled, running, mode, endTime, nowElapsed, blocked.size());
    }

    public static long getRemainingMillis(Context context, long nowElapsed) {
        SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        boolean running = prefs.getBoolean("timer_running", false);
        if (running) {
            long endTime = prefs.getLong("timer_end_time", 0L);
            return Math.max(0L, endTime - nowElapsed);
        }
        int totalSec = prefs.getInt("timer_total_duration_sec", 0);
        long fallbackMs = totalSec > 0 ? (long) totalSec * 1000L : 25 * 60 * 1000L;
        return Math.max(0L, prefs.getLong("timer_duration_ms", fallbackMs));
    }

    public static boolean isTimerFocusingNow(Context context, long nowElapsed) {
        if (context == null) return false;
        SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        boolean running = prefs.getBoolean("timer_running", false);
        String mode = prefs.getString(KEY_FOCUS_MODE, "focus");
        long endTime = prefs.getLong("timer_end_time", 0L);
        return running && (mode == null || "focus".equalsIgnoreCase(mode)) && endTime > 0L && nowElapsed < endTime;
    }

    public static String formatFocusTimerSubtitle(
            boolean timerFocusing,
            boolean shieldLocked,
            long remainingMs,
            int blockedCount,
            int presetMinutes
    ) {
        if (!timerFocusing) {
            int mins = Math.max(1, presetMinutes);
            return mins + "m \u2022 Tap to focus";
        }
        long minsLeft = Math.max(1L, (long) Math.ceil(remainingMs / 60000.0));
        if (shieldLocked && blockedCount > 0) {
            return minsLeft + "m left \u2022 " + blockedCount + " locked";
        }
        return minsLeft + "m left \u2022 Focusing";
    }

    public static String formatTileSubtitle(boolean active, long remainingMs, int blockedCount) {
        if (!active) {
            if (blockedCount > 0) {
                return "Off \u2022 " + blockedCount + (blockedCount == 1 ? " app" : " apps");
            }
            return "Off \u2022 Tap to focus";
        }
        long mins = Math.max(1L, (long) Math.ceil(remainingMs / 60000.0));
        return mins + "m left \u2022 " + blockedCount + (blockedCount == 1 ? " app" : " apps");
    }

    public static boolean hasUsageStatsPermission(Context context) {
        try {
            AppOpsManager appOps = (AppOpsManager) context.getSystemService(Context.APP_OPS_SERVICE);
            if (appOps == null) return false;
            int uid = Process.myUid();
            String pkg = context.getPackageName();
            int mode;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                mode = appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, uid, pkg);
            } else {
                mode = appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, uid, pkg);
            }
            if (mode == AppOpsManager.MODE_DEFAULT) {
                return context.checkCallingOrSelfPermission("android.permission.PACKAGE_USAGE_STATS")
                        == PackageManager.PERMISSION_GRANTED;
            }
            return mode == AppOpsManager.MODE_ALLOWED;
        } catch (Throwable t) {
            return false;
        }
    }

    public static boolean canDrawOverlays(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        try {
            return Settings.canDrawOverlays(context);
        } catch (Throwable t) {
            return false;
        }
    }

    public static boolean hasRequiredPermissions(Context context) {
        return hasUsageStatsPermission(context) && canDrawOverlays(context);
    }

    public static void recordPendingAction(Context context, String actionType, int minutes) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            String actionsJson = prefs.getString("pending_actions", "[]");
            JSONArray arr = new JSONArray(actionsJson);
            JSONObject obj = new JSONObject();
            obj.put("action", actionType);
            if (minutes > 0) obj.put("minutes", minutes);
            obj.put("timestamp", System.currentTimeMillis());
            arr.put(obj);
            while (arr.length() > MAX_PENDING_ACTIONS) {
                arr.remove(0);
            }
            prefs.edit().putString("pending_actions", arr.toString()).apply();
        } catch (Exception ignored) {}
    }

    public static void recordBlockedAppEvent(Context context, String packageName, String appLabel) {
        if (context == null || packageName == null || packageName.trim().isEmpty()) return;
        try {
            SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            String actionsJson = prefs.getString("pending_actions", "[]");
            JSONArray arr = new JSONArray(actionsJson);
            JSONObject obj = new JSONObject();
            obj.put("action", "shield-block");
            obj.put("appId", packageName.trim());
            obj.put("appLabel", (appLabel != null && !appLabel.trim().isEmpty()) ? appLabel.trim() : packageName.trim());
            obj.put("timestamp", System.currentTimeMillis());
            arr.put(obj);
            while (arr.length() > MAX_PENDING_ACTIONS) {
                arr.remove(0);
            }
            prefs.edit().putString("pending_actions", arr.toString()).apply();
        } catch (Exception ignored) {}
    }

    public static void scheduleCompletionAlarm(Context context, long endTimeElapsed, String mode) {
        if (context == null || endTimeElapsed <= 0L) return;
        try {
            Context appCtx = context.getApplicationContext();
            AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;

            TaskifyLiveTimerNotification.ensureCompletionChannel(appCtx);

            Intent intent = new Intent(appCtx, TaskifyTimerCompleteReceiver.class);
            intent.setAction(TaskifyTimerCompleteReceiver.ACTION_TIMER_COMPLETE_ALARM);
            intent.putExtra(TaskifyTimerCompleteReceiver.EXTRA_MODE, mode != null ? mode : "focus");

            int pFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                pFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pi = PendingIntent.getBroadcast(appCtx, COMPLETION_ALARM_REQUEST_CODE, intent, pFlags);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (am.canScheduleExactAlarms()) {
                    am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, endTimeElapsed, pi);
                } else {
                    am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, endTimeElapsed, pi);
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, endTimeElapsed, pi);
            } else {
                am.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, endTimeElapsed, pi);
            }
        } catch (Throwable ignored) {}
    }

    public static void cancelCompletionAlarm(Context context) {
        if (context == null) return;
        try {
            Context appCtx = context.getApplicationContext();
            AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent intent = new Intent(appCtx, TaskifyTimerCompleteReceiver.class);
            intent.setAction(TaskifyTimerCompleteReceiver.ACTION_TIMER_COMPLETE_ALARM);
            int pFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                pFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pi = PendingIntent.getBroadcast(appCtx, COMPLETION_ALARM_REQUEST_CODE, intent, pFlags);
            am.cancel(pi);
        } catch (Throwable ignored) {}
    }

    public static void reconcileBlockerService(Context context) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext();
        long now = SystemClock.elapsedRealtime();
        boolean active = isShieldLockCurrentlyActive(appCtx, now);

        SharedPreferences prefs = appCtx.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putBoolean(KEY_FOCUS_LOCK_ACTIVE, active && hasRequiredPermissions(appCtx)).apply();

        Intent serviceIntent = new Intent(appCtx, TaskifyAppBlockerService.class);
        if (active && hasRequiredPermissions(appCtx)) {
            serviceIntent.setAction(TaskifyAppBlockerService.ACTION_START_FOCUS_LOCK);
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    appCtx.startForegroundService(serviceIntent);
                } else {
                    appCtx.startService(serviceIntent);
                }
            } catch (Throwable ignored) {}
        } else {
            try {
                appCtx.stopService(serviceIntent);
            } catch (Throwable ignored) {}
        }

        TaskifyLiveTimerNotification.sync(appCtx);
        requestTileRefresh(appCtx);
    }

    public static void requestTileRefresh(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return;
        try {
            TileService.requestListeningState(
                    context.getApplicationContext(),
                    new ComponentName(context.getApplicationContext(), TaskifyFocusTileService.class)
            );
        } catch (Throwable ignored) {}
    }

    public static void clearLockOnReboot(Context context) {
        if (context == null) return;
        SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
                .putBoolean("timer_running", false)
                .putBoolean(KEY_FOCUS_LOCK_ACTIVE, false)
                .putLong("timer_end_time", 0L)
                .apply();
        TaskifyLiveTimerNotification.cancel(context);
        cancelCompletionAlarm(context);
        requestTileRefresh(context);
    }

    public static int computeShieldOverlayFlags() {
        return android.view.WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                | android.view.WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                | android.view.WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS;
    }

    public static int computeShieldOverlayFormat() {
        return android.graphics.PixelFormat.OPAQUE;
    }

    public static android.view.WindowManager.LayoutParams createFullscreenShieldOverlayParams(int sdkInt) {
        int windowType = sdkInt >= Build.VERSION_CODES.O
                ? android.view.WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : android.view.WindowManager.LayoutParams.TYPE_PHONE;

        android.view.WindowManager.LayoutParams params = new android.view.WindowManager.LayoutParams(
                android.view.WindowManager.LayoutParams.MATCH_PARENT,
                android.view.WindowManager.LayoutParams.MATCH_PARENT,
                windowType,
                computeShieldOverlayFlags(),
                computeShieldOverlayFormat()
        );
        params.gravity = android.view.Gravity.FILL;
        if (sdkInt >= Build.VERSION_CODES.R) {
            params.layoutInDisplayCutoutMode =
                    android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        } else if (sdkInt >= Build.VERSION_CODES.P) {
            params.layoutInDisplayCutoutMode =
                    android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        return params;
    }

    public static int computeShieldProgressPermille(long totalDurationSec, long remainingMs) {
        if (totalDurationSec <= 0L) return 0;
        long totalMs = totalDurationSec * 1000L;
        long clampedRemaining = Math.max(0L, Math.min(totalMs, remainingMs));
        long elapsed = totalMs - clampedRemaining;
        return (int) Math.max(0L, Math.min(1000L, Math.round((elapsed * 1000.0d) / totalMs)));
    }

    public static void applyIosTimerTypography(android.widget.TextView countdownView) {
        if (countdownView == null) return;
        countdownView.setFontFeatureSettings("tnum");
        countdownView.setLetterSpacing(-0.045f);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            countdownView.setTypeface(android.graphics.Typeface.create(android.graphics.Typeface.SANS_SERIF, 350, false));
        } else {
            countdownView.setTypeface(android.graphics.Typeface.create("sans-serif-light", android.graphics.Typeface.NORMAL));
        }
    }
}
