package com.taskify.app;

import android.app.ActivityOptions;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.ContextThemeWrapper;
import android.view.KeyEvent;
import android.view.LayoutInflater;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Lightweight Foreground Service active ONLY while a Focus session and Focus Shield are running.
 * Tracks foreground package changes with UsageEvents and attaches a native WindowManager
 * SYSTEM_ALERT_WINDOW shield overlay above blocked apps immediately (immune to Android 14-16
 * background activity launch limits and minimize/Recents switching bypasses).
 */
public class TaskifyAppBlockerService extends Service {

    public static final String ACTION_START_FOCUS_LOCK = "com.taskify.app.ACTION_START_FOCUS_LOCK";
    public static final String ACTION_STOP_FOCUS_LOCK = "com.taskify.app.ACTION_STOP_FOCUS_LOCK";

    private static final int NOTIFICATION_ID = TaskifyLiveTimerNotification.NOTIFICATION_ID;
    private static final long POLL_INTERVAL_MS = 250L;
    private static final long RELAUNCH_COOLDOWN_MS = 1800L;
    private static final long NAV_SUPPRESS_GRACE_MS = 1400L;

    private Handler handler;
    private Runnable guardRunnable;
    private WindowManager windowManager;

    private String lastForegroundPkg = "";
    private long lastForegroundEventTs = -1L;
    private long lastScannedWallTs = 0L;
    private long lastShieldLaunchElapsed = 0L;

    // Native WindowManager overlay state (immune to Background Activity Launch / app-switch cooldowns)
    private FrameLayout shieldOverlayRoot = null;
    private TextView overlayCountdownView = null;
    private ProgressBar overlayProgressBar = null;
    private TextView overlayTitleView = null;
    private TextView overlayBoundTaskView = null;
    private View overlayEndFocusBtn = null;
    private View overlayStrictNotice = null;
    private String overlayActivePackage = null;
    private String overlaySuppressedPkg = null;
    private long overlaySuppressUntilElapsed = 0L;

    @Override
    public void onCreate() {
        super.onCreate();
        handler = new Handler(Looper.getMainLooper());
        windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        ensureNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START_FOCUS_LOCK;

        if (ACTION_STOP_FOCUS_LOCK.equals(action)) {
            detachShieldOverlay();
            TaskifyFocusAudioHelper.releaseAll(this);
            TaskifyLockShieldActivity.finishIfActive();
            stopFocusFromNotification();
            stopSelf();
            return START_NOT_STICKY;
        }

        if (!TaskifyFocusShieldManager.isShieldLockCurrentlyActive(this, SystemClock.elapsedRealtime())
                || !TaskifyFocusShieldManager.hasRequiredPermissions(this)) {
            detachShieldOverlay();
            TaskifyFocusAudioHelper.releaseAll(this);
            TaskifyLockShieldActivity.finishIfActive();
            stopSelf();
            return START_NOT_STICKY;
        }

        Notification notification = buildShieldNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }

        startGuardLoop();
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Keep Foreground Service protecting blocked apps if Taskify MainActivity is swiped from Recents
        super.onTaskRemoved(rootIntent);
        if (TaskifyFocusShieldManager.isShieldLockCurrentlyActive(this, SystemClock.elapsedRealtime())
                && TaskifyFocusShieldManager.hasRequiredPermissions(this)) {
            startGuardLoop();
            try {
                AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
                if (am != null) {
                    Intent restartIntent = new Intent(getApplicationContext(), TaskifyAppBlockerService.class);
                    restartIntent.setAction(ACTION_START_FOCUS_LOCK);
                    int pFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
                    PendingIntent pi = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                            ? PendingIntent.getForegroundService(this, 42019, restartIntent, pFlags)
                            : PendingIntent.getService(this, 42019, restartIntent, pFlags);
                    am.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + 350L, pi);
                }
            } catch (Throwable ignored) {}
        }
    }

    @Override
    public void onDestroy() {
        stopGuardLoop();
        detachShieldOverlay();
        TaskifyFocusAudioHelper.releaseAll(this);
        TaskifyLockShieldActivity.finishIfActive();
        TaskifyLiveTimerNotification.sync(this);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void ensureNotificationChannel() {
        TaskifyLiveTimerNotification.ensureChannel(this);
    }

    private Notification buildShieldNotification() {
        return TaskifyLiveTimerNotification.buildNotification(this);
    }

    private void startGuardLoop() {
        if (handler == null) return;
        stopGuardLoop();
        guardRunnable = new Runnable() {
            @Override
            public void run() {
                try {
                    long nowElapsed = SystemClock.elapsedRealtime();
                    SharedPreferences prefs = getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
                    boolean enabled = prefs.getBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_ENABLED, false);
                    boolean running = prefs.getBoolean("timer_running", false);
                    String mode = prefs.getString(TaskifyFocusShieldManager.KEY_FOCUS_MODE, "focus");
                    long endTime = prefs.getLong("timer_end_time", 0L);
                    Set<String> blocked = TaskifyFocusShieldManager.getBlockedPackagesSet(TaskifyAppBlockerService.this);

                    if (running && endTime > 0 && nowElapsed >= endTime) {
                        String boundTask = prefs.getString(TaskifyFocusShieldManager.KEY_BOUND_TASK_TITLE, "");
                        detachShieldOverlay();
                        prefs.edit()
                                .putBoolean("timer_running", false)
                                .putBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_ACTIVE, false)
                                .putLong("timer_duration_ms", 0L)
                                .apply();
                        TaskifyFocusShieldManager.recordPendingAction(TaskifyAppBlockerService.this, "timer-complete", 0);
                        TaskifyTimerWidgetProvider.stopLiveProgressTicker();
                        TaskifyTimerWidgetProvider.updateAllWidgets(TaskifyAppBlockerService.this);
                        TaskifyFocusShieldManager.requestTileRefresh(TaskifyAppBlockerService.this);
                        TaskifyLiveTimerNotification.postTimerCompletedNotification(TaskifyAppBlockerService.this, mode, boundTask);
                        stopSelf();
                        return;
                    }

                    if (!TaskifyFocusShieldManager.shouldLockBeActive(enabled, running, mode, endTime, nowElapsed, blocked.size())) {
                        detachShieldOverlay();
                        prefs.edit().putBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_ACTIVE, false).apply();
                        TaskifyFocusShieldManager.requestTileRefresh(TaskifyAppBlockerService.this);
                        stopSelf();
                        return;
                    }

                    String fgPackage = detectForegroundPackage();
                    boolean isBlockedTarget = fgPackage != null && !fgPackage.isEmpty()
                            && !TaskifyFocusShieldManager.isProtectedPackage(fgPackage)
                            && blocked.contains(fgPackage);

                    if (!isBlockedTarget) {
                        // User switched to Taskify, Launcher, or any non-blocked app: clear suppression & remove overlay immediately
                        overlaySuppressedPkg = null;
                        overlaySuppressUntilElapsed = 0L;
                        detachShieldOverlay();
                    } else {
                        boolean withinNavGrace = fgPackage.equals(overlaySuppressedPkg)
                                && nowElapsed < overlaySuppressUntilElapsed;
                        if (!withinNavGrace) {
                            overlaySuppressedPkg = null;
                            overlaySuppressUntilElapsed = 0L;
                            showOrUpdateShieldOverlay(fgPackage, nowElapsed);
                        }
                    }
                } catch (Throwable ignored) {}

                if (handler != null) {
                    handler.postDelayed(this, POLL_INTERVAL_MS);
                }
            }
        };
        handler.post(guardRunnable);
    }

    private void stopGuardLoop() {
        if (handler != null && guardRunnable != null) {
            handler.removeCallbacks(guardRunnable);
            guardRunnable = null;
        }
    }

    /**
     * Tracks the true non-transient foreground application using incremental UsageEvents windows
     * so pulling Notification Shade / Recents pill (com.android.systemui) or switching back to
     * Taskify and returning to a blocked app never loses foreground tracking.
     */
    private String detectForegroundPackage() {
        try {
            UsageStatsManager usm = (UsageStatsManager) getSystemService(Context.USAGE_STATS_SERVICE);
            if (usm == null) return lastForegroundPkg;

            long nowWall = System.currentTimeMillis();
            if (lastScannedWallTs > nowWall) {
                lastScannedWallTs = nowWall;
                lastForegroundEventTs = -1L;
            }
            long queryStart = lastScannedWallTs > 0L
                    ? Math.max(nowWall - 600_000L, lastScannedWallTs - 1500L)
                    : (nowWall - 120_000L);

            UsageEvents events = usm.queryEvents(queryStart, nowWall);
            if (events != null) {
                UsageEvents.Event event = new UsageEvents.Event();
                long latestProcessedTs = lastScannedWallTs;

                while (events.hasNextEvent()) {
                    events.getNextEvent(event);
                    long ts = event.getTimeStamp();
                    if (ts > latestProcessedTs) {
                        latestProcessedTs = ts;
                    }
                    String pkg = event.getPackageName();
                    if (TaskifyFocusShieldManager.isTransientSystemUiPackage(pkg)) {
                        continue;
                    }
                    if (TaskifyFocusShieldManager.isForegroundUsageEvent(event.getEventType(), Build.VERSION.SDK_INT)) {
                        if (ts >= lastForegroundEventTs) {
                            lastForegroundEventTs = ts;
                            lastForegroundPkg = pkg;
                        }
                    }
                }
                if (latestProcessedTs > lastScannedWallTs) {
                    lastScannedWallTs = latestProcessedTs;
                }
            }

            if (lastForegroundPkg == null || lastForegroundPkg.isEmpty()) {
                List<UsageStats> recentStats = usm.queryUsageStats(
                        UsageStatsManager.INTERVAL_DAILY,
                        nowWall - 300_000L,
                        nowWall
                );
                if (recentStats != null) {
                    long bestUsed = -1L;
                    String bestPkg = "";
                    for (UsageStats stat : recentStats) {
                        if (stat == null) continue;
                        String pkg = stat.getPackageName();
                        if (TaskifyFocusShieldManager.isTransientSystemUiPackage(pkg)) continue;
                        if (stat.getLastTimeUsed() > bestUsed) {
                            bestUsed = stat.getLastTimeUsed();
                            bestPkg = pkg;
                        }
                    }
                    if (!bestPkg.isEmpty()) {
                        lastForegroundPkg = bestPkg;
                    }
                }
            }

            return lastForegroundPkg;
        } catch (Throwable t) {
            return lastForegroundPkg;
        }
    }

    private void showOrUpdateShieldOverlay(final String blockedPackage, long nowElapsed) {
        // Silence distracting app playback immediately (Reels/TikTok/YouTube/Music)
        TaskifyFocusAudioHelper.setOverlayShieldVisible(this, true);

        if (windowManager == null || !Settings.canDrawOverlays(this)) {
            fallbackToActivityShield(blockedPackage, nowElapsed);
            return;
        }

        if (shieldOverlayRoot == null) {
            try {
                Context themed = new ContextThemeWrapper(this, R.style.Theme_Taskify_LockShield);
                FrameLayout root = new FrameLayout(themed) {
                    @Override
                    public boolean dispatchKeyEvent(KeyEvent event) {
                        if (event != null && event.getKeyCode() == KeyEvent.KEYCODE_BACK) {
                            if (event.getAction() == KeyEvent.ACTION_UP) {
                                navigateHomeFromOverlay(blockedPackage);
                            }
                            return true;
                        }
                        return super.dispatchKeyEvent(event);
                    }
                };
                root.setBackgroundColor(TaskifyFocusShieldManager.SHIELD_OVERLAY_BACKGROUND_COLOR);
                root.setFitsSystemWindows(false);
                root.setFocusableInTouchMode(true);
                root.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                );

                View content = LayoutInflater.from(themed).inflate(R.layout.activity_focus_lock_shield, root, false);
                content.setLayoutParams(new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                ));
                root.addView(content);

                overlayTitleView = content.findViewById(R.id.shield_blocked_app_title);
                overlayBoundTaskView = content.findViewById(R.id.shield_bound_task);
                overlayCountdownView = content.findViewById(R.id.shield_countdown);
                overlayProgressBar = content.findViewById(R.id.shield_progress);
                TaskifyFocusShieldManager.applyIosTimerTypography(overlayCountdownView);
                overlayEndFocusBtn = content.findViewById(R.id.btn_shield_end_focus);
                overlayStrictNotice = content.findViewById(R.id.shield_strict_notice);

                View btnOpenTaskify = content.findViewById(R.id.btn_shield_open_taskify);
                View btnReturnHome = content.findViewById(R.id.btn_shield_return_home);

                btnOpenTaskify.setOnClickListener(new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        openTaskifyFromOverlay(blockedPackage);
                    }
                });

                btnReturnHome.setOnClickListener(new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        navigateHomeFromOverlay(blockedPackage);
                    }
                });

                overlayEndFocusBtn.setOnClickListener(new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        SharedPreferences prefs = getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
                        boolean strict = prefs.getBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_STRICT, false);
                        if (strict) return;
                        detachShieldOverlay();
                        TaskifyFocusAudioHelper.releaseAll(TaskifyAppBlockerService.this);
                        TaskifyLockShieldActivity.finishIfActive();
                        stopFocusFromNotification();
                        stopSelf();
                    }
                });

                WindowManager.LayoutParams params =
                        TaskifyFocusShieldManager.createFullscreenShieldOverlayParams(Build.VERSION.SDK_INT);

                windowManager.addView(root, params);
                root.requestFocus();
                shieldOverlayRoot = root;
                overlayActivePackage = null;
            } catch (Throwable overlayErr) {
                shieldOverlayRoot = null;
                fallbackToActivityShield(blockedPackage, nowElapsed);
                return;
            }
        }

        syncOverlayContent(blockedPackage, nowElapsed);

        // Also evict the blocked app into onPause/onStop via LockShieldActivity so video decoders
        // and background media pipelines halt completely in addition to the opaque cover + audio focus.
        fallbackToActivityShield(blockedPackage, nowElapsed);
    }

    private void syncOverlayContent(String blockedPackage, long nowElapsed) {
        if (shieldOverlayRoot == null) return;

        if (!blockedPackage.equals(overlayActivePackage)) {
            overlayActivePackage = blockedPackage;
            String appLabel = resolveAppLabel(blockedPackage);
            TaskifyFocusShieldManager.recordBlockedAppEvent(this, blockedPackage, appLabel);
            if (overlayTitleView != null) {
                overlayTitleView.setText(appLabel != null && !appLabel.isEmpty()
                        ? appLabel + " is paused"
                        : "Distraction paused");
            }
        }

        SharedPreferences prefs = getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        String boundTask = prefs.getString(TaskifyFocusShieldManager.KEY_BOUND_TASK_TITLE, "");
        if (overlayBoundTaskView != null) {
            if (boundTask != null && !boundTask.trim().isEmpty()) {
                overlayBoundTaskView.setText(boundTask.trim());
                overlayBoundTaskView.setVisibility(View.VISIBLE);
            } else {
                overlayBoundTaskView.setVisibility(View.GONE);
            }
        }

        boolean strict = prefs.getBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_STRICT, false);
        if (overlayEndFocusBtn != null && overlayStrictNotice != null) {
            if (strict) {
                overlayEndFocusBtn.setVisibility(View.GONE);
                overlayStrictNotice.setVisibility(View.VISIBLE);
            } else {
                overlayEndFocusBtn.setVisibility(View.VISIBLE);
                overlayStrictNotice.setVisibility(View.GONE);
            }
        }

        long remainingMs = TaskifyFocusShieldManager.getRemainingMillis(this, nowElapsed);
        if (overlayCountdownView != null) {
            long totalSecs = Math.max(0L, (long) Math.ceil(remainingMs / 1000.0));
            long mins = totalSecs / 60L;
            long secs = totalSecs % 60L;
            overlayCountdownView.setText(String.format(Locale.US, "%02d:%02d", mins, secs));
        }
        if (overlayProgressBar != null) {
            int preset = prefs.getInt("timer_preset_selected", 25);
            int totalSec = prefs.getInt("timer_total_duration_sec", Math.max(60, preset * 60));
            overlayProgressBar.setProgress(TaskifyFocusShieldManager.computeShieldProgressPermille(totalSec, remainingMs));
        }
    }

    private void detachShieldOverlay() {
        if (shieldOverlayRoot != null && windowManager != null) {
            try {
                windowManager.removeViewImmediate(shieldOverlayRoot);
            } catch (Throwable ignored) {}
        }
        shieldOverlayRoot = null;
        overlayCountdownView = null;
        overlayProgressBar = null;
        overlayTitleView = null;
        overlayBoundTaskView = null;
        overlayEndFocusBtn = null;
        overlayStrictNotice = null;
        overlayActivePackage = null;
        TaskifyFocusAudioHelper.setOverlayShieldVisible(this, false);
    }

    private void openTaskifyFromOverlay(String blockedPackage) {
        overlaySuppressedPkg = blockedPackage;
        overlaySuppressUntilElapsed = SystemClock.elapsedRealtime() + NAV_SUPPRESS_GRACE_MS;
        detachShieldOverlay();
        TaskifyLockShieldActivity.finishIfActive();
        try {
            Intent appIntent = new Intent(this, MainActivity.class);
            appIntent.putExtra("quick_action", "focus");
            appIntent.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK
                            | Intent.FLAG_ACTIVITY_CLEAR_TOP
                            | Intent.FLAG_ACTIVITY_SINGLE_TOP
            );
            startActivity(appIntent);
        } catch (Throwable ignored) {}
    }

    private void navigateHomeFromOverlay(String blockedPackage) {
        overlaySuppressedPkg = blockedPackage;
        overlaySuppressUntilElapsed = SystemClock.elapsedRealtime() + NAV_SUPPRESS_GRACE_MS;
        detachShieldOverlay();
        TaskifyLockShieldActivity.finishIfActive();
        try {
            Intent homeIntent = new Intent(Intent.ACTION_MAIN);
            homeIntent.addCategory(Intent.CATEGORY_HOME);
            homeIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(homeIntent);
        } catch (Throwable ignored) {}
    }

    private String resolveAppLabel(String packageName) {
        if (packageName == null || packageName.trim().isEmpty()) return null;
        try {
            PackageManager pm = getPackageManager();
            ApplicationInfo info = pm.getApplicationInfo(packageName, 0);
            CharSequence label = pm.getApplicationLabel(info);
            return label != null ? label.toString() : packageName;
        } catch (Exception e) {
            return packageName;
        }
    }

    private void fallbackToActivityShield(String blockedPackage, long nowElapsed) {
        if (nowElapsed - lastShieldLaunchElapsed < RELAUNCH_COOLDOWN_MS) return;
        lastShieldLaunchElapsed = nowElapsed;
        try {
            Intent shieldIntent = new Intent(this, TaskifyLockShieldActivity.class);
            shieldIntent.putExtra(TaskifyLockShieldActivity.EXTRA_BLOCKED_PACKAGE, blockedPackage);
            shieldIntent.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK
                            | Intent.FLAG_ACTIVITY_CLEAR_TOP
                            | Intent.FLAG_ACTIVITY_SINGLE_TOP
                            | Intent.FLAG_ACTIVITY_NO_ANIMATION
            );
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                ActivityOptions options = ActivityOptions.makeBasic();
                options.setPendingIntentBackgroundActivityStartMode(
                        ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
                );
                startActivity(shieldIntent, options.toBundle());
            } else {
                startActivity(shieldIntent);
            }
        } catch (Throwable ignored) {}
    }

    private void stopFocusFromNotification() {
        SharedPreferences prefs = getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        long endTime = prefs.getLong("timer_end_time", 0L);
        long remaining = Math.max(0L, endTime - SystemClock.elapsedRealtime());
        int preset = prefs.getInt("timer_preset_selected", 25);
        int totalSec = prefs.getInt("timer_total_duration_sec", Math.max(10, preset * 60));
        long fallbackMs = totalSec > 0 ? (long) totalSec * 1000L : preset * 60L * 1000L;

        prefs.edit()
                .putBoolean("timer_running", false)
                .putBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_ACTIVE, false)
                .putLong("timer_duration_ms", remaining > 0 ? remaining : fallbackMs)
                .apply();

        TaskifyTimerWidgetProvider.stopLiveProgressTicker();
        TaskifyFocusShieldManager.recordPendingAction(this, "timer-pause", 0);
        TaskifyTimerWidgetProvider.updateAllWidgets(this);
        TaskifyFocusShieldManager.requestTileRefresh(this);
    }
}
