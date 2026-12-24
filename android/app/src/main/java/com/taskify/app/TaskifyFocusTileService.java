package com.taskify.app;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.SystemClock;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;
import java.util.Set;

/**
 * Android Quick Settings (Control Center) Tile for Taskify Focus Time.
 * 1-tap starts or pauses a Focus Timer session immediately from anywhere (even with the app closed),
 * and automatically activates Focus Shield app blocking when configured & permitted.
 */
public class TaskifyFocusTileService extends TileService {

    @Override
    public void onStartListening() {
        super.onStartListening();
        updateTileUi();
    }

    @Override
    public void onTileAdded() {
        super.onTileAdded();
        updateTileUi();
    }

    @Override
    public void onClick() {
        super.onClick();
        long now = SystemClock.elapsedRealtime();
        SharedPreferences prefs = getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        boolean isFocusing = TaskifyFocusShieldManager.isTimerFocusingNow(this, now);

        if (isFocusing) {
            boolean shieldLocked = TaskifyFocusShieldManager.isShieldLockCurrentlyActive(this, now);
            boolean strictMode = prefs.getBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_STRICT, false);
            if (shieldLocked && strictMode) {
                Intent lockIntent = new Intent(this, TaskifyLockShieldActivity.class);
                lockIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                openActivityWithCollapse(lockIntent, 4302);
                return;
            }

            long endTime = prefs.getLong("timer_end_time", 0L);
            long remaining = Math.max(0L, endTime - now);
            int preset = prefs.getInt("timer_preset_selected", 25);
            int totalSec = prefs.getInt("timer_total_duration_sec", Math.max(10, preset * 60));
            long fallbackMs = totalSec > 0 ? (long) totalSec * 1000L : preset * 60L * 1000L;

            prefs.edit()
                    .putBoolean("timer_running", false)
                    .putBoolean(TaskifyFocusShieldManager.KEY_FOCUS_LOCK_ACTIVE, false)
                    .putLong("timer_duration_ms", remaining > 0 ? remaining : fallbackMs)
                    .apply();

            TaskifyFocusShieldManager.cancelCompletionAlarm(this);
            TaskifyTimerWidgetProvider.stopLiveProgressTicker();
            TaskifyFocusShieldManager.recordPendingAction(this, "timer-pause", 0);
            TaskifyFocusShieldManager.reconcileBlockerService(this);
            TaskifyTimerWidgetProvider.updateAllWidgets(this);
            updateTileUi();
            return;
        }

        // Immediately start Focus Time session on single tap (no permission wall)
        int preset = prefs.getInt("timer_preset_selected", 25);
        int totalSec = prefs.getInt("timer_total_duration_sec", Math.max(10, preset * 60));
        long storedDurationMs = prefs.getLong("timer_duration_ms", (long) totalSec * 1000L);
        long runDurationMs = storedDurationMs > 1000L ? storedDurationMs : (long) totalSec * 1000L;

        SharedPreferences.Editor editor = prefs.edit();
        editor.putString(TaskifyFocusShieldManager.KEY_FOCUS_MODE, "focus");
        editor.putBoolean("timer_running", true);
        editor.putLong("timer_duration_ms", runDurationMs);
        editor.putLong("timer_end_time", now + runDurationMs);
        editor.apply();

        TaskifyLiveTimerNotification.clearTimerCompletedNotification(this);
        TaskifyFocusShieldManager.scheduleCompletionAlarm(this, now + runDurationMs, "focus");
        TaskifyTimerWidgetProvider.startLiveProgressTicker(this);
        TaskifyFocusShieldManager.recordPendingAction(this, "timer-start", 0);
        TaskifyFocusShieldManager.reconcileBlockerService(this);
        TaskifyTimerWidgetProvider.updateAllWidgets(this);
        updateTileUi();
    }

    private void openActivityWithCollapse(Intent targetIntent, int requestCode) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                PendingIntent pi = PendingIntent.getActivity(
                        this,
                        requestCode,
                        targetIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                startActivityAndCollapse(pi);
            } else {
                startActivityAndCollapse(targetIntent);
            }
        } catch (Throwable t) {
            try {
                targetIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(targetIntent);
            } catch (Throwable ignored) {}
        }
    }

    private void updateTileUi() {
        Tile tile = getQsTile();
        if (tile == null) return;

        long now = SystemClock.elapsedRealtime();
        SharedPreferences prefs = getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        boolean isFocusing = TaskifyFocusShieldManager.isTimerFocusingNow(this, now);
        boolean shieldLocked = TaskifyFocusShieldManager.isShieldLockCurrentlyActive(this, now)
                && TaskifyFocusShieldManager.hasRequiredPermissions(this);
        Set<String> blocked = TaskifyFocusShieldManager.getBlockedPackagesSet(this);
        long remainingMs = TaskifyFocusShieldManager.getRemainingMillis(this, now);
        int presetMinutes = prefs.getInt("timer_preset_selected", 25);

        tile.setLabel(getString(R.string.qs_focus_tile_label));
        tile.setIcon(Icon.createWithResource(this, R.drawable.ic_qs_focus_shield));
        tile.setState(isFocusing ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            tile.setSubtitle(TaskifyFocusShieldManager.formatFocusTimerSubtitle(
                    isFocusing,
                    shieldLocked,
                    remainingMs,
                    blocked.size(),
                    presetMinutes
            ));
        }
        tile.updateTile();
    }
}
