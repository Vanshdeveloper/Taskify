package com.taskify.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import java.lang.ref.WeakReference;
import java.util.Locale;

/**
 * Instant-launch native Focus Lock Shield Activity.
 * Shown directly above distracting apps while a Focus session is active with <50ms native startup.
 */
public class TaskifyLockShieldActivity extends AppCompatActivity {

    public static final String EXTRA_BLOCKED_PACKAGE = "extra_blocked_package";
    private static WeakReference<TaskifyLockShieldActivity> activeInstanceRef = null;

    public static void finishIfActive() {
        WeakReference<TaskifyLockShieldActivity> ref = activeInstanceRef;
        TaskifyLockShieldActivity activity = ref != null ? ref.get() : null;
        if (activity != null && !activity.isFinishing() && !activity.isDestroyed()) {
            activity.runOnUiThread(activity::finish);
        }
    }

    private Handler handler;
    private Runnable tickerRunnable;
    private TextView countdownView;
    private ProgressBar progressView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        activeInstanceRef = new WeakReference<>(this);

        Window window = getWindow();
        if (window != null) {
            WindowCompat.setDecorFitsSystemWindows(window, false);
            window.setBackgroundDrawable(new ColorDrawable(TaskifyFocusShieldManager.SHIELD_OVERLAY_BACKGROUND_COLOR));
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            window.setStatusBarColor(TaskifyFocusShieldManager.SHIELD_OVERLAY_BACKGROUND_COLOR);
            window.setNavigationBarColor(TaskifyFocusShieldManager.SHIELD_OVERLAY_BACKGROUND_COLOR);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                window.getAttributes().layoutInDisplayCutoutMode =
                        WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                window.getAttributes().layoutInDisplayCutoutMode =
                        WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            }
        }

        setContentView(R.layout.activity_focus_lock_shield);

        handler = new Handler(Looper.getMainLooper());
        countdownView = findViewById(R.id.shield_countdown);
        progressView = findViewById(R.id.shield_progress);
        TaskifyFocusShieldManager.applyIosTimerTypography(countdownView);

        applyShieldContent(getIntent());

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                navigateToHomeLauncher();
            }
        });

        View btnOpenTaskify = findViewById(R.id.btn_shield_open_taskify);
        View btnReturnHome = findViewById(R.id.btn_shield_return_home);
        View btnEndFocus = findViewById(R.id.btn_shield_end_focus);

        btnOpenTaskify.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                Intent appIntent = new Intent(TaskifyLockShieldActivity.this, MainActivity.class);
                appIntent.putExtra("quick_action", "focus");
                appIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                startActivity(appIntent);
                finish();
            }
        });

        btnReturnHome.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                navigateToHomeLauncher();
            }
        });

        btnEndFocus.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                SharedPreferences prefs = getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
                boolean strict = prefs.getBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_STRICT, false);
                if (strict) {
                    return;
                }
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
                TaskifyFocusShieldManager.recordPendingAction(TaskifyLockShieldActivity.this, "timer-pause", 0);
                TaskifyFocusShieldManager.reconcileBlockerService(TaskifyLockShieldActivity.this);
                TaskifyTimerWidgetProvider.updateAllWidgets(TaskifyLockShieldActivity.this);
                TaskifyFocusAudioHelper.releaseAll(TaskifyLockShieldActivity.this);
                finish();
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        applyShieldContent(intent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        TaskifyFocusAudioHelper.setActivityShieldVisible(this, true);
        startCountdownTicker();
    }

    @Override
    protected void onPause() {
        stopCountdownTicker();
        TaskifyFocusAudioHelper.setActivityShieldVisible(this, false);
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        TaskifyFocusAudioHelper.setActivityShieldVisible(this, false);
        if (activeInstanceRef != null && activeInstanceRef.get() == this) {
            activeInstanceRef = null;
        }
        super.onDestroy();
    }

    private void applyShieldContent(Intent intent) {
        TextView titleView = findViewById(R.id.shield_blocked_app_title);
        TextView boundTaskView = findViewById(R.id.shield_bound_task);
        View btnEndFocus = findViewById(R.id.btn_shield_end_focus);
        View strictNotice = findViewById(R.id.shield_strict_notice);

        String blockedPkg = intent != null ? intent.getStringExtra(EXTRA_BLOCKED_PACKAGE) : null;
        String appLabel = resolveAppLabel(blockedPkg);
        titleView.setText(appLabel != null && !appLabel.isEmpty()
                ? appLabel + " is paused"
                : "Distraction paused");

        SharedPreferences prefs = getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        String boundTask = prefs.getString(TaskifyFocusShieldManager.KEY_BOUND_TASK_TITLE, "");
        if (boundTask != null && !boundTask.trim().isEmpty()) {
            boundTaskView.setText(boundTask.trim());
            boundTaskView.setVisibility(View.VISIBLE);
        } else {
            boundTaskView.setVisibility(View.GONE);
        }

        boolean strict = prefs.getBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_STRICT, false);
        if (strict) {
            btnEndFocus.setVisibility(View.GONE);
            strictNotice.setVisibility(View.VISIBLE);
        } else {
            btnEndFocus.setVisibility(View.VISIBLE);
            strictNotice.setVisibility(View.GONE);
        }

        updateCountdownDisplay();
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

    private void startCountdownTicker() {
        stopCountdownTicker();
        tickerRunnable = new Runnable() {
            @Override
            public void run() {
                if (!TaskifyFocusShieldManager.isShieldLockCurrentlyActive(
                        TaskifyLockShieldActivity.this,
                        SystemClock.elapsedRealtime())) {
                    finish();
                    return;
                }
                updateCountdownDisplay();
                if (handler != null) {
                    handler.postDelayed(this, 500L);
                }
            }
        };
        handler.post(tickerRunnable);
    }

    private void stopCountdownTicker() {
        if (handler != null && tickerRunnable != null) {
            handler.removeCallbacks(tickerRunnable);
            tickerRunnable = null;
        }
    }

    private void updateCountdownDisplay() {
        long remainingMs = TaskifyFocusShieldManager.getRemainingMillis(this, SystemClock.elapsedRealtime());
        long totalSecs = Math.max(0L, (long) Math.ceil(remainingMs / 1000.0));
        long mins = totalSecs / 60L;
        long secs = totalSecs % 60L;
        countdownView.setText(String.format(Locale.US, "%02d:%02d", mins, secs));
        if (progressView != null) {
            SharedPreferences prefs = getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            int preset = prefs.getInt("timer_preset_selected", 25);
            int totalSec = prefs.getInt("timer_total_duration_sec", Math.max(60, preset * 60));
            progressView.setProgress(TaskifyFocusShieldManager.computeShieldProgressPermille(totalSec, remainingMs));
        }
    }

    private void navigateToHomeLauncher() {
        Intent homeIntent = new Intent(Intent.ACTION_MAIN);
        homeIntent.addCategory(Intent.CATEGORY_HOME);
        homeIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(homeIntent);
        finish();
    }
}
