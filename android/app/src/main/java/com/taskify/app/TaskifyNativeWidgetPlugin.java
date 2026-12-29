package com.taskify.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.app.StatusBarManager;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.Settings;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Capacitor Plugin: TaskifyNativeWidget
 * Bridges TypeScript/Web state (tasks, habits, metrics, finance) with native Android AppWidgets.
 */
@CapacitorPlugin(name = "TaskifyNativeWidget")
public class TaskifyNativeWidgetPlugin extends Plugin {

    private static final String ACTION_INSTALL_COMMIT = "com.taskify.app.ACTION_INSTALL_COMMIT";
    private File pendingInstallApkFile = null;
    private boolean hasSavedBarColors = false;
    private int savedStatusBarColor = Color.TRANSPARENT;
    private int savedNavigationBarColor = 0xFF09090B;

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (pendingInstallApkFile != null && pendingInstallApkFile.exists()) {
            Context context = getContext();
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.getPackageManager().canRequestPackageInstalls()) {
                File queued = pendingInstallApkFile;
                pendingInstallApkFile = null;
                triggerApkInstall(queued);
            }
        }
    }

    @PluginMethod
    public void syncWidgetState(PluginCall call) {
        try {
            JSObject state = call.getObject("state");
            if (state == null) {
                call.reject("Missing state object");
                return;
            }

            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            SharedPreferences.Editor editor = prefs.edit();

            // 1. Tasks 4x2 Widget Data
            editor.putString("header_title", state.optString("headerTitle", "Today's Tasks"));
            editor.putString("header_subtitle", state.optString("headerSubtitle", "Focus on what matters"));
            editor.putInt("completed_count", state.optInt("completedCount", 0));
            editor.putInt("total_count", state.optInt("totalCount", 0));

            JSONArray taskPills = state.optJSONArray("taskPills");
            if (taskPills != null) {
                for (int i = 0; i < 6; i++) {
                    if (i < taskPills.length()) {
                        JSONObject p = taskPills.getJSONObject(i);
                        editor.putString("task_pill_" + i + "_id", p.optString("id", ""));
                        editor.putString("task_pill_" + i + "_title", p.optString("title", "Objective"));
                        editor.putString("task_pill_" + i + "_type", "task");
                        editor.putBoolean("task_pill_" + i + "_done", p.optBoolean("done", false));
                    } else {
                        editor.putString("task_pill_" + i + "_id", "");
                        editor.putString("task_pill_" + i + "_title", "Plan Ahead");
                        editor.putString("task_pill_" + i + "_type", "task");
                        editor.putBoolean("task_pill_" + i + "_done", false);
                    }
                }
            }

            // 2. Routines 4x2 Widget Data
            editor.putString("habits_title", state.optString("habitsTitle", "Daily Routines"));
            editor.putString("habits_subtitle", state.optString("habitsSubtitle", "Build steady consistency"));
            editor.putInt("habits_completed_count", state.optInt("completedHabitsCount", 0));
            editor.putInt("habits_total_count", state.optInt("totalHabitsCount", 0));

            JSONArray habitPills = state.optJSONArray("habitPills");
            if (habitPills != null) {
                for (int i = 0; i < 6; i++) {
                    if (i < habitPills.length()) {
                        JSONObject p = habitPills.getJSONObject(i);
                        editor.putString("habit_pill_" + i + "_id", p.optString("id", ""));
                        editor.putString("habit_pill_" + i + "_title", p.optString("title", "Daily Routine"));
                        editor.putString("habit_pill_" + i + "_type", "habit");
                        editor.putBoolean("habit_pill_" + i + "_done", p.optBoolean("done", false));
                    } else {
                        editor.putString("habit_pill_" + i + "_id", "");
                        editor.putString("habit_pill_" + i + "_title", "Daily Routine");
                        editor.putString("habit_pill_" + i + "_type", "habit");
                        editor.putBoolean("habit_pill_" + i + "_done", false);
                    }
                }
            }

            // 3. Scrollable List Feeds (Full arrays for ListView)
            JSONArray allTasks = state.optJSONArray("allTasks");
            editor.putString("all_tasks_json", allTasks != null ? allTasks.toString() : "[]");

            JSONArray allHabits = state.optJSONArray("allHabits");
            editor.putString("all_habits_json", allHabits != null ? allHabits.toString() : "[]");

            // 4. Date Header & Live Briefing
            editor.putString("sync_date_iso", state.optString("syncDateIso", ""));
            editor.putString("day_short", state.optString("dayShort", "Today"));
            editor.putString("date_str", state.optString("dateStr", ""));
            editor.putString("user_name", state.optString("userName", "Alex"));
            editor.putString("small_greeting", state.optString("smallGreeting", "Good day, Alex."));
            editor.putString("small_summary", state.optString("smallSummary", "All clear for today."));

            editor.putInt("habit_streak", state.optInt("habitStreak", 1));
            editor.putString("currency", state.optString("currency", "$"));

            // 6. Habit Matrix & Streak Metrics
            JSONArray matrixHabits = state.optJSONArray("matrixHabits");
            if (matrixHabits != null) {
                editor.putString("matrix_habits_json", matrixHabits.toString());
            }
            int streakCount = state.optInt("streakCount", 6);
            editor.putInt("habits_streak_count", streakCount);

            // 7. Focus Timer Sync (skip overwriting native timer if unconsumed Quick Tile/Widget actions exist)
            String pendingActions = prefs.getString("pending_actions", "[]");
            boolean hasPendingNativeActions = pendingActions != null && !"[]".equals(pendingActions.trim());
            if (state.has("timerRunning") && !hasPendingNativeActions) {
                boolean timerRunning = state.optBoolean("timerRunning", false);
                editor.putBoolean("timer_running", timerRunning);
                long durationMs = TaskifyFocusShieldManager.coercePositiveLong(
                        state.opt("timerDurationMs"),
                        25 * 60 * 1000L
                );
                long remainingMs = TaskifyFocusShieldManager.coerceNonNegativeLong(
                        state.opt("timerRemainingMs"),
                        durationMs
                );
                int totalDurationSec = Math.max(1, (int) Math.round(durationMs / 1000.0));
                long storedDurationMs = (!timerRunning && remainingMs > 0L && remainingMs < durationMs)
                        ? remainingMs
                        : durationMs;
                editor.putInt("timer_total_duration_sec", totalDurationSec);
                editor.putLong("timer_duration_ms", storedDurationMs);
                if (timerRunning) {
                    long activeRemaining = remainingMs > 0L ? remainingMs : durationMs;
                    long endTimeElapsed = android.os.SystemClock.elapsedRealtime() + activeRemaining;
                    editor.putLong("timer_end_time", endTimeElapsed);
                    TaskifyFocusShieldManager.scheduleCompletionAlarm(
                            context,
                            endTimeElapsed,
                            prefs.getString(TaskifyFocusShieldManager.KEY_FOCUS_MODE, "focus")
                    );
                    TaskifyTimerWidgetProvider.startLiveProgressTicker(context);
                } else {
                    TaskifyFocusShieldManager.cancelCompletionAlarm(context);
                    TaskifyTimerWidgetProvider.stopLiveProgressTicker();
                }
            }

            editor.apply();

            TaskifyFocusShieldManager.reconcileBlockerService(context);

            // Broadcast immediate widget updates across active minimal glass widgets
            TaskifyWidgetProvider.updateAllWidgets(context);
            TaskifyQuickActionsWidgetProvider.updateAllWidgets(context);
            TaskifyTimerWidgetProvider.updateAllWidgets(context);

            JSObject res = new JSObject();
            res.put("success", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to sync widget state", e);
        }
    }

    @PluginMethod
    public void syncTimerState(PluginCall call) {
        try {
            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            SharedPreferences.Editor editor = prefs.edit();

            JSObject data = call.getData();
            boolean running = call.getBoolean("running", false);
            long durationMs = TaskifyFocusShieldManager.coercePositiveLong(
                    data != null ? data.opt("durationMs") : null,
                    25 * 60 * 1000L
            );
            long remainingMs = TaskifyFocusShieldManager.coerceNonNegativeLong(
                    data != null ? data.opt("remainingMs") : null,
                    durationMs
            );
            int computedPresetMinutes = Math.max(1, (int) Math.round(durationMs / 60000.0));
            int presetMinutes = (int) TaskifyFocusShieldManager.coercePositiveLong(
                    data != null ? data.opt("presetMinutes") : null,
                    computedPresetMinutes
            );
            int totalDurationSec = Math.max(1, (int) Math.round(durationMs / 1000.0));
            long storedDurationMs = (!running && remainingMs > 0L && remainingMs < durationMs)
                    ? remainingMs
                    : durationMs;

            String mode = call.getString("mode", "focus");
            String boundTaskTitle = call.getString("boundTaskTitle", null);

            editor.putBoolean("timer_running", running);
            editor.putInt("timer_total_duration_sec", totalDurationSec);
            editor.putInt("timer_preset_selected", presetMinutes);
            editor.putLong("timer_duration_ms", storedDurationMs);
            editor.putString(TaskifyFocusShieldManager.KEY_FOCUS_MODE, mode != null ? mode : "focus");
            if (boundTaskTitle != null) {
                editor.putString(TaskifyFocusShieldManager.KEY_BOUND_TASK_TITLE, boundTaskTitle);
            }
            if (running) {
                long activeRemaining = remainingMs > 0L ? remainingMs : durationMs;
                long endTimeElapsed = android.os.SystemClock.elapsedRealtime() + activeRemaining;
                editor.putLong("timer_end_time", endTimeElapsed);
                TaskifyLiveTimerNotification.clearTimerCompletedNotification(context);
                TaskifyFocusShieldManager.scheduleCompletionAlarm(context, endTimeElapsed, mode != null ? mode : "focus");
                TaskifyTimerWidgetProvider.startLiveProgressTicker(context);
            } else {
                TaskifyFocusShieldManager.cancelCompletionAlarm(context);
                TaskifyTimerWidgetProvider.stopLiveProgressTicker();
            }
            editor.apply();

            TaskifyFocusShieldManager.reconcileBlockerService(context);
            TaskifyTimerWidgetProvider.updateAllWidgets(context);

            JSObject res = new JSObject();
            res.put("success", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to sync timer state", e);
        }
    }

    @PluginMethod
    public void getNativeTimerState(PluginCall call) {
        try {
            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            long now = android.os.SystemClock.elapsedRealtime();
            boolean running = prefs.getBoolean("timer_running", false);
            long endTime = prefs.getLong("timer_end_time", 0L);
            if (running && endTime > 0L && now >= endTime) {
                running = false;
            }
            int preset = prefs.getInt("timer_preset_selected", 25);
            int totalDurationSec = prefs.getInt("timer_total_duration_sec", Math.max(1, preset * 60));
            long fullDurationMs = Math.max(1000L, (long) totalDurationSec * 1000L);
            long remainingMs = running && endTime > now
                    ? Math.max(0L, endTime - now)
                    : prefs.getLong("timer_duration_ms", fullDurationMs);
            String mode = prefs.getString(TaskifyFocusShieldManager.KEY_FOCUS_MODE, "focus");

            JSObject res = new JSObject();
            res.put("running", running);
            res.put("mode", mode != null ? mode : "focus");
            res.put("durationMs", fullDurationMs);
            res.put("remainingMs", remainingMs);
            res.put("totalDurationSec", totalDurationSec);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to read native timer state", e);
        }
    }

    @PluginMethod
    public synchronized void consumePendingWidgetActions(PluginCall call) {
        try {
            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            String actionsJson = prefs.getString("pending_actions", "[]");
            prefs.edit().putString("pending_actions", "[]").commit();

            JSONArray actions = new JSONArray(actionsJson);
            JSObject res = new JSObject();
            res.put("actions", actions);

            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to consume pending widget actions", e);
        }
    }

    @PluginMethod
    public void getPendingWidgetActions(PluginCall call) {
        try {
            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            String actionsJson = prefs.getString("pending_actions", "[]");
            JSONArray actions = new JSONArray(actionsJson);

            JSObject res = new JSObject();
            res.put("actions", actions);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to get pending widget actions", e);
        }
    }

    @PluginMethod
    public void clearPendingWidgetActions(PluginCall call) {
        try {
            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putString("pending_actions", "[]").apply();

            JSObject res = new JSObject();
            res.put("success", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to clear pending actions", e);
        }
    }

    @PluginMethod
    public void getLaunchQuickAction(PluginCall call) {
        try {
            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            String action = prefs.getString("last_quick_action", null);
            if (action != null) {
                prefs.edit().remove("last_quick_action").apply();
            }

            JSObject res = new JSObject();
            res.put("action", action);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to get launch quick action", e);
        }
    }

    @PluginMethod
    public void getInstalledApps(final PluginCall call) {
        Executors.newSingleThreadExecutor().execute(new Runnable() {
            @Override
            public void run() {
                try {
                    Context context = getContext();
                    PackageManager pm = context.getPackageManager();
                    Intent launcherIntent = new Intent(Intent.ACTION_MAIN, null);
                    launcherIntent.addCategory(Intent.CATEGORY_LAUNCHER);

                    List<ResolveInfo> resolveList = pm.queryIntentActivities(launcherIntent, 0);
                    Set<String> seenPackages = new HashSet<>();
                    List<JSObject> items = new ArrayList<>();

                    for (ResolveInfo ri : resolveList) {
                        if (ri.activityInfo == null || ri.activityInfo.packageName == null) continue;
                        String pkg = ri.activityInfo.packageName;
                        if (seenPackages.contains(pkg) || TaskifyFocusShieldManager.isProtectedPackage(pkg)) {
                            continue;
                        }
                        seenPackages.add(pkg);

                        CharSequence rawLabel = ri.loadLabel(pm);
                        String label = rawLabel != null ? rawLabel.toString().trim() : pkg;
                        String iconBase64 = "";
                        try {
                            Drawable iconDrawable = ri.loadIcon(pm);
                            iconBase64 = encodeDrawableToBase64(iconDrawable, 48);
                        } catch (Throwable ignored) {}

                        JSObject appObj = new JSObject();
                        appObj.put("packageName", pkg);
                        appObj.put("label", label);
                        if (!iconBase64.isEmpty()) {
                            appObj.put("iconBase64", iconBase64);
                        }
                        items.add(appObj);
                    }

                    Collections.sort(items, new Comparator<JSObject>() {
                        @Override
                        public int compare(JSObject a, JSObject b) {
                            return a.optString("label", "").compareToIgnoreCase(b.optString("label", ""));
                        }
                    });

                    JSArray arr = new JSArray();
                    for (JSObject item : items) {
                        arr.put(item);
                    }
                    JSObject res = new JSObject();
                    res.put("apps", arr);
                    call.resolve(res);
                } catch (Exception e) {
                    call.reject("Failed to list installed apps", e);
                }
            }
        });
    }

    private static String encodeDrawableToBase64(Drawable drawable, int sizePx) {
        if (drawable == null) return "";
        Bitmap bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        drawable.setBounds(0, 0, canvas.getWidth(), canvas.getHeight());
        drawable.draw(canvas);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        bitmap.compress(Bitmap.CompressFormat.PNG, 90, out);
        bitmap.recycle();
        return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    @PluginMethod
    public void syncFocusShieldConfig(PluginCall call) {
        try {
            Context context = getContext();
            boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
            boolean strictMode = Boolean.TRUE.equals(call.getBoolean("strictMode", false));
            boolean tileAutoStart = !Boolean.FALSE.equals(call.getBoolean("tileAutoStartTimer", true));
            String boundTaskTitle = call.getString("boundTaskTitle", "");

            JSArray rawApps = call.getArray("blockedApps");
            List<String> incoming = new ArrayList<>();
            if (rawApps != null) {
                for (int i = 0; i < rawApps.length(); i++) {
                    incoming.add(rawApps.optString(i, ""));
                }
            }
            List<String> sanitized = TaskifyFocusShieldManager.sanitizeBlockedPackages(incoming);
            JSONArray jsonArr = new JSONArray(sanitized);

            SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            SharedPreferences.Editor editor = prefs.edit();
            JSObject data = call.getData();
            long shieldDurationMs = TaskifyFocusShieldManager.coercePositiveLong(
                    data != null ? data.opt("durationMs") : null,
                    0L
            );
            long shieldRemainingMs = TaskifyFocusShieldManager.coerceNonNegativeLong(
                    data != null ? data.opt("remainingMs") : null,
                    0L
            );

            editor.putBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_ENABLED, enabled);
            editor.putBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_STRICT, strictMode);
            editor.putBoolean(TaskifyFocusShieldManager.KEY_FOCUS_TILE_AUTO_START, tileAutoStart);
            editor.putString(TaskifyFocusShieldManager.KEY_BLOCKED_PACKAGES_JSON, jsonArr.toString());
            if (boundTaskTitle != null) {
                editor.putString(TaskifyFocusShieldManager.KEY_BOUND_TASK_TITLE, boundTaskTitle);
            }
            if (shieldDurationMs > 0L) {
                int totalDurationSec = Math.max(1, (int) Math.round(shieldDurationMs / 1000.0));
                editor.putInt("timer_total_duration_sec", totalDurationSec);
                editor.putInt("timer_preset_selected", Math.max(1, (int) Math.round(shieldDurationMs / 60000.0)));
            }
            if (data != null && data.has("active") && Boolean.TRUE.equals(call.getBoolean("active", false))) {
                long effectiveRemaining = shieldRemainingMs > 0L ? shieldRemainingMs : shieldDurationMs;
                if (effectiveRemaining > 0L) {
                    editor.putString(TaskifyFocusShieldManager.KEY_FOCUS_MODE, "focus");
                    editor.putBoolean("timer_running", true);
                    editor.putLong("timer_duration_ms", shieldDurationMs > 0L ? shieldDurationMs : effectiveRemaining);
                    editor.putLong("timer_end_time", android.os.SystemClock.elapsedRealtime() + effectiveRemaining);
                }
            } else if (data != null && data.has("active") && Boolean.FALSE.equals(call.getBoolean("active", false))) {
                editor.putBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_ACTIVE, false);
            }
            editor.apply();

            TaskifyFocusShieldManager.reconcileBlockerService(context);

            JSObject res = new JSObject();
            res.put("success", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to sync Focus Shield config", e);
        }
    }

    @PluginMethod
    public void getFocusPermissionStatus(PluginCall call) {
        try {
            Context context = getContext();
            JSObject res = new JSObject();
            res.put("usageAccess", TaskifyFocusShieldManager.hasUsageStatsPermission(context));
            res.put("overlay", TaskifyFocusShieldManager.canDrawOverlays(context));
            res.put("notifications", NotificationManagerCompat.from(context).areNotificationsEnabled());
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to inspect focus permissions", e);
        }
    }

    @PluginMethod
    public void openFocusPermissionSettings(PluginCall call) {
        try {
            Context context = getContext();
            Activity activity = getActivity();
            String permission = call.getString("permission", "usage");

            Intent intent;
            if ("overlay".equalsIgnoreCase(permission)) {
                intent = new Intent(
                        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:" + context.getPackageName())
                );
            } else {
                intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    intent.setData(Uri.parse("package:" + context.getPackageName()));
                }
            }

            try {
                if (activity != null) {
                    activity.startActivity(intent);
                } else {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                }
            } catch (Exception fallbackErr) {
                Intent genericIntent = new Intent(
                        "overlay".equalsIgnoreCase(permission)
                                ? Settings.ACTION_MANAGE_OVERLAY_PERMISSION
                                : Settings.ACTION_USAGE_ACCESS_SETTINGS
                );
                if (activity != null) {
                    activity.startActivity(genericIntent);
                } else {
                    genericIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(genericIntent);
                }
            }

            JSObject res = new JSObject();
            res.put("success", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to open permission screen", e);
        }
    }

    @PluginMethod
    public void getPaymentListenerStatus(PluginCall call) {
        try {
            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            String pkg = context.getPackageName();
            String enabledListeners = Settings.Secure.getString(
                    context.getContentResolver(),
                    "enabled_notification_listeners"
            );
            boolean accessGranted = false;
            if (enabledListeners != null && !enabledListeners.isEmpty()) {
                for (String flat : enabledListeners.split(":")) {
                    ComponentName cn = ComponentName.unflattenFromString(flat);
                    if (cn != null && pkg.equals(cn.getPackageName())) {
                        accessGranted = true;
                        break;
                    }
                }
            }
            boolean enabled = prefs.getBoolean(TaskifyPaymentParser.KEY_ENABLED, false);
            boolean autoLog = prefs.getBoolean(TaskifyPaymentParser.KEY_AUTO_LOG, false);
            boolean notificationsAllowed = NotificationManagerCompat.from(context).areNotificationsEnabled();
            boolean serviceConnected = prefs.getBoolean(TaskifyPaymentParser.KEY_SERVICE_CONNECTED, false);
            if (accessGranted && enabled && !serviceConnected) {
                TaskifyPaymentListenerService.tryRequestRebind(context);
            }
            JSObject res = new JSObject();
            res.put("accessGranted", accessGranted);
            res.put("notificationsAllowed", notificationsAllowed);
            res.put("serviceConnected", serviceConnected);
            res.put("enabled", enabled);
            res.put("autoLog", autoLog);
            res.put("lastEventPkg", prefs.getString(TaskifyPaymentParser.KEY_LAST_EVENT_PKG, ""));
            res.put("lastEventTs", prefs.getLong(TaskifyPaymentParser.KEY_LAST_EVENT_TS, 0L));
            res.put("lastDetectedSummary", prefs.getString(TaskifyPaymentParser.KEY_LAST_DETECTED_SUMMARY, ""));
            res.put("lastDetectedTs", prefs.getLong(TaskifyPaymentParser.KEY_LAST_DETECTED_TS, 0L));
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to inspect notification access", e);
        }
    }

    @PluginMethod
    public void syncPaymentListenerConfig(PluginCall call) {
        try {
            Context context = getContext();
            boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
            boolean autoLog = Boolean.TRUE.equals(call.getBoolean("autoLog", false));
            SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                    .putBoolean(TaskifyPaymentParser.KEY_ENABLED, enabled)
                    .putBoolean(TaskifyPaymentParser.KEY_AUTO_LOG, autoLog)
                    .apply();

            if (enabled) {
                TaskifyPaymentListenerService.tryRequestRebind(context);
            }

            JSObject res = new JSObject();
            res.put("success", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to sync payment listener config", e);
        }
    }

    @PluginMethod
    public void sendTestPaymentNotification(PluginCall call) {
        try {
            Context context = getContext();
            boolean posted = TaskifyPaymentListenerService.postTestNotification(context);
            JSObject res = new JSObject();
            res.put("success", posted);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to post test payment notification", e);
        }
    }

    @PluginMethod
    public void openAppNotificationSettings(PluginCall call) {
        try {
            Context context = getContext();
            Activity activity = getActivity();
            Intent intent = new Intent();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
            } else {
                intent.setAction(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
            }
            if (activity != null) {
                activity.startActivity(intent);
            } else {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
            }
            JSObject res = new JSObject();
            res.put("success", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to open app notification settings", e);
        }
    }

    @PluginMethod
    public void openNotificationAccessSettings(PluginCall call) {
        try {
            Context context = getContext();
            Activity activity = getActivity();
            Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            try {
                if (activity != null) {
                    activity.startActivity(intent);
                } else {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                }
            } catch (Exception fallbackErr) {
                Intent appInfo = new Intent(
                        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + context.getPackageName())
                );
                if (activity != null) {
                    activity.startActivity(appInfo);
                } else {
                    appInfo.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(appInfo);
                }
            }
            JSObject res = new JSObject();
            res.put("success", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to open notification access settings", e);
        }
    }

    @PluginMethod
    public void openAppInfoSettings(PluginCall call) {
        try {
            Context context = getContext();
            Activity activity = getActivity();
            Intent intent = new Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + context.getPackageName())
            );
            if (activity != null) {
                activity.startActivity(intent);
            } else {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
            }
            JSObject res = new JSObject();
            res.put("success", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to open app info settings", e);
        }
    }

    private static final String[] APP_ICON_ALIASES = new String[]{
            "espresso",
            "emerald",
            "lavender",
            "sakura",
            "ocean",
            "cobalt",
            "gold",
            "mono",
            "crimson",
            "sand"
    };

    private static String iconAliasClassName(String pkg, String iconKey) {
        String key = (iconKey == null || iconKey.trim().isEmpty()) ? "espresso" : iconKey.trim().toLowerCase();
        switch (key) {
            case "emerald": return pkg + ".IconEmerald";
            case "lavender": return pkg + ".IconLavender";
            case "sakura": return pkg + ".IconSakura";
            case "ocean": return pkg + ".IconOcean";
            case "cobalt": return pkg + ".IconCobalt";
            case "gold": return pkg + ".IconGold";
            case "mono": return pkg + ".IconMono";
            case "crimson": return pkg + ".IconCrimson";
            case "sand": return pkg + ".IconSand";
            case "espresso":
            default:
                return pkg + ".IconEspresso";
        }
    }

    @PluginMethod
    public void setAppIconTheme(PluginCall call) {
        String requested = call.getString("iconKey", "espresso");
        String targetKey = "espresso";
        if (requested != null) {
            String normalized = requested.trim().toLowerCase();
            for (String candidate : APP_ICON_ALIASES) {
                if (candidate.equals(normalized)) {
                    targetKey = candidate;
                    break;
                }
            }
        }

        try {
            Context context = getContext();
            String pkg = context.getPackageName();
            PackageManager pm = context.getPackageManager();
            String targetClass = iconAliasClassName(pkg, targetKey);
            ComponentName targetComponent = new ComponentName(pkg, targetClass);

            int currentState = pm.getComponentEnabledSetting(targetComponent);
            boolean alreadyTargetEnabled = (currentState == PackageManager.COMPONENT_ENABLED_STATE_ENABLED)
                    || ("espresso".equals(targetKey) && currentState == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT);

            boolean anyOtherEnabled = false;
            for (String key : APP_ICON_ALIASES) {
                if (key.equals(targetKey)) continue;
                int state = pm.getComponentEnabledSetting(new ComponentName(pkg, iconAliasClassName(pkg, key)));
                if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                        || ("espresso".equals(key) && state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT)) {
                    anyOtherEnabled = true;
                    break;
                }
            }

            if (alreadyTargetEnabled && !anyOtherEnabled) {
                JSObject res = new JSObject();
                res.put("success", true);
                res.put("iconKey", targetKey);
                res.put("changed", false);
                call.resolve(res);
                return;
            }

            // Enable target alias FIRST so launcher always has a valid entry point
            pm.setComponentEnabledSetting(
                    targetComponent,
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                    PackageManager.DONT_KILL_APP
            );

            // Disable all other icon aliases safely without killing the running process
            for (String key : APP_ICON_ALIASES) {
                if (key.equals(targetKey)) continue;
                ComponentName other = new ComponentName(pkg, iconAliasClassName(pkg, key));
                int state = pm.getComponentEnabledSetting(other);
                if (state != PackageManager.COMPONENT_ENABLED_STATE_DISABLED) {
                    pm.setComponentEnabledSetting(
                            other,
                            PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                            PackageManager.DONT_KILL_APP
                    );
                }
            }

            SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putString("active_icon_alias", targetKey).apply();

            JSObject res = new JSObject();
            res.put("success", true);
            res.put("iconKey", targetKey);
            res.put("changed", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to switch app icon", e);
        }
    }

    @PluginMethod
    public void requestAddQuickSettingsTile(final PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject res = new JSObject();
            res.put("supported", false);
            res.put("status", "unsupported");
            res.put("reason", "android_below_13");
            call.resolve(res);
            return;
        }

        final Activity activity = getActivity();
        final Context hostContext = (activity != null) ? activity : getContext();
        final Runnable invokePin = new Runnable() {
            @Override
            public void run() {
                try {
                    StatusBarManager statusBarManager = hostContext.getSystemService(StatusBarManager.class);
                    if (statusBarManager == null) {
                        JSObject res = new JSObject();
                        res.put("supported", false);
                        res.put("status", "error_service");
                        call.resolve(res);
                        return;
                    }

                    ComponentName component = new ComponentName(hostContext.getPackageName(), TaskifyFocusTileService.class.getName());
                    Icon icon = Icon.createWithResource(hostContext, R.drawable.ic_qs_focus_shield);
                    CharSequence label = hostContext.getString(R.string.qs_focus_tile_label);

                    statusBarManager.requestAddTileService(
                            component,
                            label,
                            icon,
                            ContextCompat.getMainExecutor(hostContext),
                            new Consumer<Integer>() {
                                @Override
                                public void accept(Integer resultCode) {
                                    int code = resultCode != null ? resultCode : -1;
                                    JSObject res = new JSObject();
                                    res.put("supported", true);
                                    res.put("code", code);
                                    if (code == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ADDED) {
                                        res.put("status", "added");
                                    } else if (code == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED) {
                                        res.put("status", "already_added");
                                    } else if (code == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_NOT_ADDED) {
                                        res.put("status", "declined");
                                    } else if (code == StatusBarManager.TILE_ADD_REQUEST_ERROR_REQUEST_IN_PROGRESS) {
                                        res.put("status", "error_in_progress");
                                    } else if (code == StatusBarManager.TILE_ADD_REQUEST_ERROR_BAD_COMPONENT
                                            || code == StatusBarManager.TILE_ADD_REQUEST_ERROR_MISMATCHED_PACKAGE) {
                                        res.put("status", "error_component");
                                    } else if (code == StatusBarManager.TILE_ADD_REQUEST_ERROR_NO_STATUS_BAR_SERVICE
                                            || code == StatusBarManager.TILE_ADD_REQUEST_ERROR_APP_NOT_IN_FOREGROUND) {
                                        res.put("status", "error_service");
                                    } else if (code == StatusBarManager.TILE_ADD_REQUEST_ERROR_NOT_CURRENT_USER) {
                                        res.put("status", "error_user");
                                    } else {
                                        res.put("status", "error");
                                    }
                                    call.resolve(res);
                                }
                            }
                    );
                } catch (Exception e) {
                    JSObject res = new JSObject();
                    res.put("supported", false);
                    res.put("status", "error");
                    res.put("reason", e.getClass().getSimpleName() + ": " + e.getMessage());
                    call.resolve(res);
                }
            }
        };

        if (activity != null) {
            activity.runOnUiThread(invokePin);
        } else {
            invokePin.run();
        }
    }

    @PluginMethod
    public void setImmersiveMode(final PluginCall call) {
        final boolean enabled = call.getBoolean("enabled", false);
        if (getActivity() == null) {
            call.reject("Activity unavailable");
            return;
        }

        getActivity().runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    Window window = getActivity().getWindow();
                    if (window == null) {
                        call.reject("Window unavailable");
                        return;
                    }

                    // Keep system bar geometry locked so WebView never resizes or shifts safe-area insets.
                    // Blend bars seamlessly into OLED black while Focus Timer is open.
                    @SuppressWarnings("deprecation")
                    int currentStatusColor = window.getStatusBarColor();
                    @SuppressWarnings("deprecation")
                    int currentNavColor = window.getNavigationBarColor();

                    if (enabled) {
                        if (!hasSavedBarColors) {
                            savedStatusBarColor = currentStatusColor;
                            savedNavigationBarColor = currentNavColor;
                            hasSavedBarColors = true;
                        }
                        applySystemBarColor(window, Color.BLACK, Color.BLACK);
                    } else {
                        int restoreStatus = hasSavedBarColors ? savedStatusBarColor : Color.TRANSPARENT;
                        int restoreNav = hasSavedBarColors ? savedNavigationBarColor : 0xFF09090B;
                        hasSavedBarColors = false;
                        applySystemBarColor(window, restoreStatus, restoreNav);
                    }

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        WindowInsetsController controller = window.getInsetsController();
                        if (controller != null) {
                            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                            controller.setSystemBarsAppearance(0, mask);
                        }
                    }

                    JSObject res = new JSObject();
                    res.put("success", true);
                    call.resolve(res);
                } catch (Exception e) {
                    call.reject("Failed to set immersive mode", e);
                }
            }
        });
    }

    @SuppressWarnings("deprecation")
    private static void applySystemBarColor(Window window, int statusColor, int navColor) {
        window.setStatusBarColor(statusColor);
        window.setNavigationBarColor(navColor);
    }

    /**
     * In-App Updater: Downloads latest APK in the background with progress reporting
     * and automatically triggers the Android native Package Installer.
     */
    @PluginMethod
    public void downloadAndInstallUpdate(final PluginCall call) {
        final String url = call.getString("url");
        final String version = call.getString("version", "latest");
        final String rawFileName = call.getString("fileName", "Taskify-v" + version + ".apk");
        final String expectedSha256 = call.getString("expectedSha256", "");
        final Double expectedSizeDouble = call.getDouble("expectedSize", -1.0);
        final long expectedSize = expectedSizeDouble != null ? expectedSizeDouble.longValue() : -1L;

        if (url == null || url.trim().isEmpty()) {
            call.reject("Download URL is required");
            return;
        }

        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                InputStream in = null;
                FileOutputStream out = null;
                File apkFile = null;
                try {
                    URL downloadUrl = new URL(url);
                    int redirectsLeft = 5;
                    while (true) {
                        conn = (HttpURLConnection) downloadUrl.openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setRequestProperty("User-Agent", "Taskify-Android-App");
                        conn.setConnectTimeout(15000);
                        conn.setReadTimeout(30000);
                        conn.connect();

                        int code = conn.getResponseCode();
                        if (code == HttpURLConnection.HTTP_MOVED_PERM
                                || code == HttpURLConnection.HTTP_MOVED_TEMP
                                || code == 303
                                || code == 307
                                || code == 308) {
                            String redirectUrl = conn.getHeaderField("Location");
                            conn.disconnect();
                            if (redirectUrl == null || redirectsLeft <= 0) {
                                throw new Exception("Invalid or excessive redirects during APK download");
                            }
                            downloadUrl = new URL(downloadUrl, redirectUrl);
                            redirectsLeft--;
                            continue;
                        }

                        if (code != HttpURLConnection.HTTP_OK) {
                            throw new Exception("Server returned HTTP " + code);
                        }
                        break;
                    }

                    int totalBytes = conn.getContentLength();
                    in = conn.getInputStream();

                    Context ctx = getContext();
                    File cacheDir = ctx.getExternalCacheDir();
                    if (cacheDir == null) {
                        cacheDir = ctx.getCacheDir();
                    }
                    String safeName = new File(rawFileName).getName();
                    if (safeName == null || safeName.trim().isEmpty()) {
                        safeName = "Taskify-v" + version + ".apk";
                    }
                    apkFile = new File(cacheDir, safeName);
                    if (apkFile.exists()) {
                        apkFile.delete();
                    }

                    out = new FileOutputStream(apkFile);
                    MessageDigest digest = MessageDigest.getInstance("SHA-256");
                    byte[] buffer = new byte[32768];
                    long bytesReadSoFar = 0;
                    int count;
                    long lastEmitTime = 0;

                    while ((count = in.read(buffer)) != -1) {
                        bytesReadSoFar += count;
                        out.write(buffer, 0, count);
                        digest.update(buffer, 0, count);

                        long now = System.currentTimeMillis();
                        if (now - lastEmitTime > 180) {
                            lastEmitTime = now;
                            int progress = totalBytes > 0 ? (int) ((bytesReadSoFar * 100) / totalBytes) : -1;
                            JSObject progressEvt = new JSObject();
                            progressEvt.put("status", "downloading");
                            progressEvt.put("progress", progress);
                            progressEvt.put("bytesDownloaded", bytesReadSoFar);
                            progressEvt.put("totalBytes", totalBytes);
                            notifyListeners("updateProgress", progressEvt);
                        }
                    }
                    out.flush();

                    JSObject verifyEvt = new JSObject();
                    verifyEvt.put("status", "verifying");
                    verifyEvt.put("progress", 100);
                    notifyListeners("updateProgress", verifyEvt);

                    if (bytesReadSoFar <= 0 || (expectedSize > 0 && bytesReadSoFar != expectedSize)) {
                        apkFile.delete();
                        throw new Exception("APK download incomplete (" + bytesReadSoFar + " bytes)");
                    }

                    if (expectedSha256 != null && !expectedSha256.trim().isEmpty()) {
                        byte[] hashBytes = digest.digest();
                        StringBuilder hex = new StringBuilder();
                        for (byte b : hashBytes) {
                            hex.append(String.format("%02x", b));
                        }
                        if (!hex.toString().equalsIgnoreCase(expectedSha256.trim())) {
                            apkFile.delete();
                            throw new Exception("APK checksum verification failed");
                        }
                    }

                    // Notify download completed & verified
                    JSObject compEvt = new JSObject();
                    compEvt.put("status", "completed");
                    compEvt.put("progress", 100);
                    compEvt.put("bytesDownloaded", bytesReadSoFar);
                    compEvt.put("totalBytes", bytesReadSoFar);
                    compEvt.put("filePath", apkFile.getAbsolutePath());
                    notifyListeners("updateProgress", compEvt);

                    // Automatically trigger native package installation
                    boolean triggered = triggerApkInstall(apkFile);

                    JSObject result = new JSObject();
                    result.put("success", true);
                    result.put("filePath", apkFile.getAbsolutePath());
                    result.put("installTriggered", triggered);
                    call.resolve(result);

                } catch (Exception err) {
                    if (apkFile != null && apkFile.exists()) {
                        apkFile.delete();
                    }
                    JSObject errEvt = new JSObject();
                    errEvt.put("status", "error");
                    errEvt.put("error", err.getMessage());
                    notifyListeners("updateProgress", errEvt);
                    call.reject("Failed to download update: " + err.getMessage(), err);
                } finally {
                    try {
                        if (out != null) out.close();
                        if (in != null) in.close();
                        if (conn != null) conn.disconnect();
                    } catch (Exception ignored) {}
                }
            }
        }).start();
    }

    /**
     * Re-triggers installation of a previously downloaded APK.
     */
    @PluginMethod
    public void installDownloadedApk(final PluginCall call) {
        String filePath = call.getString("filePath");
        if (filePath == null || filePath.trim().isEmpty()) {
            call.reject("File path required");
            return;
        }

        File apkFile = new File(filePath);
        boolean ok = triggerApkInstall(apkFile);
        JSObject res = new JSObject();
        res.put("success", ok);
        call.resolve(res);
    }

    public static int clampHapticPulseMs(int rawMs) {
        return Math.max(28, Math.min(140, rawMs));
    }

    public static int computeHapticAmplitude(int intensityPct, boolean hasAmplitudeControl) {
        if (!hasAmplitudeControl) {
            return VibrationEffect.DEFAULT_AMPLITUDE;
        }
        int clamped = Math.max(0, Math.min(100, intensityPct));
        if (clamped == 0) return 0;
        if (clamped >= 65) {
            return VibrationEffect.DEFAULT_AMPLITUDE;
        }
        // Start above 140/255 so budget ERM/linear actuators always spin up cleanly even at lower slider values
        return Math.max(140, Math.min(255, Math.round(140.0f + (clamped / 65.0f) * 115.0f)));
    }

    @PluginMethod
    public void triggerHaptic(PluginCall call) {
        String type = call.getString("type", "click");
        int pulseMs = clampHapticPulseMs(call.getInt("pulseMs", 45));
        int intensity = Math.max(0, Math.min(100, call.getInt("intensity", 70)));

        JSObject res = new JSObject();
        if (intensity <= 0) {
            res.put("success", false);
            res.put("reason", "muted");
            call.resolve(res);
            return;
        }

        try {
            Context context = getContext();
            AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
            if (am != null && am.getMode() == AudioManager.MODE_IN_CALL) {
                res.put("success", false);
                res.put("reason", "in_call");
                call.resolve(res);
                return;
            }

            Vibrator vibrator = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) {
                    vibrator = vm.getDefaultVibrator();
                }
            }
            if (vibrator == null) {
                @SuppressWarnings("deprecation")
                Vibrator deprecatedVibrator = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
                vibrator = deprecatedVibrator;
            }

            boolean vibrated = false;
            if (vibrator != null && vibrator.hasVibrator()) {
                try {
                    boolean isSuccess = "success".equalsIgnoreCase(type);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        boolean supportsAmplitude = false;
                        try {
                            supportsAmplitude = vibrator.hasAmplitudeControl();
                        } catch (Throwable ignored) {}
                        int amp = computeHapticAmplitude(intensity, supportsAmplitude);
                        VibrationEffect effect;
                        if (isSuccess) {
                            int firstPulse = Math.max(28, pulseMs / 2);
                            effect = VibrationEffect.createWaveform(
                                    new long[]{0L, firstPulse, 45L, pulseMs},
                                    -1
                            );
                        } else {
                            effect = VibrationEffect.createOneShot(pulseMs, amp);
                        }

                        // Use USAGE_UNKNOWN on Android 13+ so explicit in-app Haptics toggle works
                        // reliably even on OEM ROMs that silently drop USAGE_TOUCH / ASSISTANCE_SONIFICATION
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            VibrationAttributes attrs = new VibrationAttributes.Builder()
                                    .setUsage(VibrationAttributes.USAGE_UNKNOWN)
                                    .build();
                            vibrator.vibrate(effect, attrs);
                        } else {
                            vibrator.vibrate(effect);
                        }
                    } else {
                        @SuppressWarnings("deprecation")
                        long[] legacyPattern = isSuccess
                                ? new long[]{0L, Math.max(28L, pulseMs / 2L), 45L, pulseMs}
                                : new long[]{0L, pulseMs};
                        @SuppressWarnings("deprecation")
                        int repeatIndex = -1;
                        vibrator.vibrate(legacyPattern, repeatIndex);
                    }
                    vibrated = true;
                } catch (Throwable firstErr) {
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            vibrator.vibrate(VibrationEffect.createOneShot(pulseMs, VibrationEffect.DEFAULT_AMPLITUDE));
                            vibrated = true;
                        }
                    } catch (Throwable ignored) {
                        vibrated = false;
                    }
                }
            }

            if (vibrated) {
                res.put("success", true);
                call.resolve(res);
                return;
            }

            final View webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) {
                webView.post(() -> {
                    @SuppressWarnings("deprecation")
                    int flag = HapticFeedbackConstants.FLAG_IGNORE_VIEW_SETTING
                            | HapticFeedbackConstants.FLAG_IGNORE_GLOBAL_SETTING;
                    int constant = "success".equalsIgnoreCase(type)
                            && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                            ? HapticFeedbackConstants.CONFIRM
                            : HapticFeedbackConstants.KEYBOARD_TAP;
                    webView.performHapticFeedback(constant, flag);
                });
                res.put("success", true);
                call.resolve(res);
                return;
            }
        } catch (Throwable ignored) {}

        res.put("success", false);
        res.put("reason", "unavailable");
        call.resolve(res);
    }

    private boolean triggerApkInstall(File apkFile) {
        try {
            final Context context = getContext();
            if (apkFile == null || !apkFile.exists()) {
                return false;
            }

            final Activity hostActivity = getActivity();

            // On Android 8.0+ (API 26+), request unknown-sources permission FIRST and auto-resume on return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (!context.getPackageManager().canRequestPackageInstalls()) {
                    pendingInstallApkFile = apkFile;
                    JSObject permEvt = new JSObject();
                    permEvt.put("status", "permission_required");
                    permEvt.put("message", "Enable \"Allow from this source\" to install update");
                    notifyListeners("updateProgress", permEvt);

                    Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                    permIntent.setData(Uri.parse("package:" + context.getPackageName()));
                    if (hostActivity != null) {
                        hostActivity.startActivity(permIntent);
                    } else {
                        permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(permIntent);
                    }
                    return false;
                }
            }

            // Primary path: Android PackageInstaller.Session streams APK cleanly into system 1-tap updater sheet
            try {
                PackageInstaller packageInstaller = context.getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                    PackageInstaller.SessionParams.MODE_FULL_INSTALL
                );
                int sessionId = packageInstaller.createSession(params);
                PackageInstaller.Session session = packageInstaller.openSession(sessionId);
                try (InputStream inStream = new FileInputStream(apkFile);
                     OutputStream outStream = session.openWrite("taskify_update", 0, apkFile.length())) {
                    byte[] buffer = new byte[32768];
                    int bytesRead;
                    while ((bytesRead = inStream.read(buffer)) != -1) {
                        outStream.write(buffer, 0, bytesRead);
                    }
                    session.fsync(outStream);
                }

                final String action = ACTION_INSTALL_COMMIT + "." + sessionId;
                final Context appCtx = context.getApplicationContext();
                BroadcastReceiver statusReceiver = new BroadcastReceiver() {
                    @Override
                    public void onReceive(Context c, Intent intent) {
                        try {
                            appCtx.unregisterReceiver(this);
                        } catch (Exception ignored) {}
                        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
                        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                            Intent confirmIntent = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                            if (confirmIntent != null) {
                                Activity act = getActivity();
                                if (act != null) {
                                    act.startActivity(confirmIntent);
                                } else {
                                    confirmIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                    appCtx.startActivity(confirmIntent);
                                }
                            }
                        } else if (status != PackageInstaller.STATUS_SUCCESS) {
                            String msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                            JSObject errEvt = new JSObject();
                            errEvt.put("status", "error");
                            errEvt.put("error", msg != null ? msg : "Package installer failed");
                            notifyListeners("updateProgress", errEvt);
                        }
                    }
                };

                IntentFilter filter = new IntentFilter(action);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    appCtx.registerReceiver(statusReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
                } else {
                    appCtx.registerReceiver(statusReceiver, filter);
                }

                Intent callbackIntent = new Intent(action);
                callbackIntent.setPackage(appCtx.getPackageName());
                int pendingFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                    ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE
                    : PendingIntent.FLAG_UPDATE_CURRENT;
                PendingIntent pendingIntent = PendingIntent.getBroadcast(appCtx, sessionId, callbackIntent, pendingFlags);
                session.commit(pendingIntent.getIntentSender());
                session.close();
                return true;
            } catch (Exception sessionErr) {
                // Fall back cleanly to FileProvider ACTION_VIEW on restricted OEM ROMs
            }

            Uri apkUri = FileProvider.getUriForFile(
                context,
                context.getPackageName() + ".fileprovider",
                apkFile
            );

            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (hostActivity != null) {
                hostActivity.startActivity(installIntent);
            } else {
                installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(installIntent);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
