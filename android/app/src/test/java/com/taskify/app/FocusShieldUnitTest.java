package com.taskify.app;

import static org.junit.Assert.*;

import java.util.Arrays;
import java.util.List;
import java.util.Set;
import org.junit.Test;

/**
 * Pure JUnit4 tests for Focus Shield allowlist, state evaluation, JSON sanitization & tile subtitle formatting.
 */
public class FocusShieldUnitTest {

    @Test
    public void protectedSystemPackagesAreNeverBlocked() {
        assertTrue(TaskifyFocusShieldManager.isProtectedPackage("com.taskify.app"));
        assertTrue(TaskifyFocusShieldManager.isProtectedPackage("com.android.settings"));
        assertTrue(TaskifyFocusShieldManager.isProtectedPackage("com.google.android.dialer"));
        assertTrue(TaskifyFocusShieldManager.isProtectedPackage("com.android.server.telecom"));
        assertTrue(TaskifyFocusShieldManager.isProtectedPackage("com.android.emergency"));
        assertFalse(TaskifyFocusShieldManager.isProtectedPackage("com.instagram.android"));
        assertFalse(TaskifyFocusShieldManager.isProtectedPackage("com.zhiliaoapp.musically"));

        List<String> sanitized = TaskifyFocusShieldManager.sanitizeBlockedPackages(Arrays.asList(
                "com.taskify.app",
                "com.android.settings",
                "com.instagram.android",
                "com.instagram.android",
                "com.google.android.youtube",
                "com.google.android.dialer"
        ));
        assertEquals(2, sanitized.size());
        assertTrue(sanitized.contains("com.instagram.android"));
        assertTrue(sanitized.contains("com.google.android.youtube"));
    }

    @Test
    public void shieldLockStateRespectsFocusModeAndExpiredTimestamps() {
        // Active in focus mode with positive remaining time
        assertTrue(TaskifyFocusShieldManager.shouldLockBeActive(true, true, "focus", 10_000L, 5_000L, 3));

        // Breaks, paused, disabled, empty blocked list, and expired timers unlock immediately
        assertFalse(TaskifyFocusShieldManager.shouldLockBeActive(true, true, "shortBreak", 10_000L, 5_000L, 3));
        assertFalse(TaskifyFocusShieldManager.shouldLockBeActive(true, true, "longBreak", 10_000L, 5_000L, 3));
        assertFalse(TaskifyFocusShieldManager.shouldLockBeActive(true, false, "focus", 10_000L, 5_000L, 3));
        assertFalse(TaskifyFocusShieldManager.shouldLockBeActive(false, true, "focus", 10_000L, 5_000L, 3));
        assertFalse(TaskifyFocusShieldManager.shouldLockBeActive(true, true, "focus", 10_000L, 5_000L, 0));
        assertFalse(TaskifyFocusShieldManager.shouldLockBeActive(true, true, "focus", 10_000L, 10_000L, 3));
        assertFalse(TaskifyFocusShieldManager.shouldLockBeActive(true, true, "focus", 10_000L, 12_000L, 3));
    }

    @Test
    public void parseBlockedPackagesJsonFiltersUnsafeEntries() {
        Set<String> set = TaskifyFocusShieldManager.parseBlockedPackagesJson(
                "[\"com.instagram.android\",\"com.taskify.app\",\"com.android.settings\",\"com.discord\"]"
        );
        assertEquals(2, set.size());
        assertTrue(set.contains("com.instagram.android"));
        assertTrue(set.contains("com.discord"));
        assertFalse(set.contains("com.taskify.app"));
        assertFalse(set.contains("com.android.settings"));
    }

    @Test
    public void tileSubtitleFormattingMatchesActiveAndIdleStates() {
        assertEquals("Off • Tap to focus", TaskifyFocusShieldManager.formatTileSubtitle(false, 0L, 0));
        assertEquals("Off • 4 apps", TaskifyFocusShieldManager.formatTileSubtitle(false, 0L, 4));
        assertEquals("23m left • 4 apps", TaskifyFocusShieldManager.formatTileSubtitle(true, 23 * 60_000L, 4));
        assertEquals("1m left • 1 app", TaskifyFocusShieldManager.formatTileSubtitle(true, 10_000L, 1));
    }

    @Test
    public void focusTimerQuickTileSubtitleSupportsTimerWithoutBlockedApps() {
        assertEquals("25m • Tap to focus", TaskifyFocusShieldManager.formatFocusTimerSubtitle(false, false, 0L, 0, 25));
        assertEquals("24m left • Focusing", TaskifyFocusShieldManager.formatFocusTimerSubtitle(true, false, 24 * 60_000L, 0, 25));
        assertEquals("24m left • 3 locked", TaskifyFocusShieldManager.formatFocusTimerSubtitle(true, true, 24 * 60_000L, 3, 25));
    }

    @Test
    public void durationCoercionHandlesIntegerJsonMillisWithout25mFallback() {
        long fallback = 25 * 60_000L;
        // org.json parses 90m (5,400,000 ms) as Integer rather than Long
        assertEquals(5_400_000L, TaskifyFocusShieldManager.coercePositiveLong(Integer.valueOf(5_400_000), fallback));
        assertEquals(10_000L, TaskifyFocusShieldManager.coercePositiveLong(Integer.valueOf(10_000), fallback));
        assertEquals(5_400_000L, TaskifyFocusShieldManager.coercePositiveLong(5_400_000.0d, fallback));
        assertEquals(fallback, TaskifyFocusShieldManager.coercePositiveLong(null, fallback));
        assertEquals(0L, TaskifyFocusShieldManager.coerceNonNegativeLong(Integer.valueOf(0), fallback));

        // 90-minute lock remains active well past 25 minutes until exact 90m end
        long t0 = 1_000_000L;
        long end90m = t0 + 5_400_000L;
        assertTrue(TaskifyFocusShieldManager.shouldLockBeActive(true, true, "focus", end90m, t0 + 26 * 60_000L, 2));
        assertFalse(TaskifyFocusShieldManager.shouldLockBeActive(true, true, "focus", end90m, end90m, 2));
    }

    @Test
    public void transientSystemUiDoesNotClearForegroundTracking() {
        assertTrue(TaskifyFocusShieldManager.isTransientSystemUiPackage("com.android.systemui"));
        assertTrue(TaskifyFocusShieldManager.isTransientSystemUiPackage(null));
        assertTrue(TaskifyFocusShieldManager.isTransientSystemUiPackage(" "));
        assertFalse(TaskifyFocusShieldManager.isTransientSystemUiPackage("com.instagram.android"));
        assertFalse(TaskifyFocusShieldManager.isTransientSystemUiPackage("com.taskify.app"));
        assertFalse(TaskifyFocusShieldManager.isTransientSystemUiPackage("com.google.android.apps.nexuslauncher"));
    }

    @Test
    public void shieldOverlayFlagsUseOpaqueFullBleedConfiguration() {
        int flags = TaskifyFocusShieldManager.computeShieldOverlayFlags();
        assertTrue((flags & android.view.WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN) != 0);
        assertTrue((flags & android.view.WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS) != 0);
        assertEquals(android.graphics.PixelFormat.OPAQUE, TaskifyFocusShieldManager.computeShieldOverlayFormat());
        assertEquals(0xFF09090B, TaskifyFocusShieldManager.SHIELD_OVERLAY_BACKGROUND_COLOR);
    }

    @Test
    public void shieldProgressPermilleTracksElapsedFocusProportion() {
        assertEquals(0, TaskifyFocusShieldManager.computeShieldProgressPermille(1500L, 1_500_000L));
        assertEquals(500, TaskifyFocusShieldManager.computeShieldProgressPermille(1500L, 750_000L));
        assertEquals(1000, TaskifyFocusShieldManager.computeShieldProgressPermille(1500L, 0L));
        assertEquals(0, TaskifyFocusShieldManager.computeShieldProgressPermille(0L, 1000L));
    }

    @Test
    public void nativeHapticScalingClampsPulseAndAmplitudeSafely() {
        assertEquals(28, TaskifyNativeWidgetPlugin.clampHapticPulseMs(4));
        assertEquals(65, TaskifyNativeWidgetPlugin.clampHapticPulseMs(65));
        assertEquals(140, TaskifyNativeWidgetPlugin.clampHapticPulseMs(500));

        assertEquals(android.os.VibrationEffect.DEFAULT_AMPLITUDE,
                TaskifyNativeWidgetPlugin.computeHapticAmplitude(80, false));
        assertEquals(0, TaskifyNativeWidgetPlugin.computeHapticAmplitude(0, true));
        assertEquals(158, TaskifyNativeWidgetPlugin.computeHapticAmplitude(10, true));
        assertTrue(TaskifyNativeWidgetPlugin.computeHapticAmplitude(50, true)
                > TaskifyNativeWidgetPlugin.computeHapticAmplitude(10, true));
        assertEquals(android.os.VibrationEffect.DEFAULT_AMPLITUDE,
                TaskifyNativeWidgetPlugin.computeHapticAmplitude(70, true));
        assertEquals(android.os.VibrationEffect.DEFAULT_AMPLITUDE,
                TaskifyNativeWidgetPlugin.computeHapticAmplitude(100, true));
    }

    @Test
    public void liveTimerNotificationFormatsModeSubtitlesAndVisibility() {
        assertTrue(TaskifyLiveTimerNotification.shouldShowLiveTimer(true, 10_000L));
        assertFalse(TaskifyLiveTimerNotification.shouldShowLiveTimer(false, 10_000L));
        assertFalse(TaskifyLiveTimerNotification.shouldShowLiveTimer(true, 0L));

        assertEquals("Focus Session", TaskifyLiveTimerNotification.formatModeTitle("focus"));
        assertEquals("Short Break", TaskifyLiveTimerNotification.formatModeTitle("shortBreak"));
        assertEquals("Long Break", TaskifyLiveTimerNotification.formatModeTitle("longBreak"));

        assertEquals(
                "Q4 Deck \u2022 2 apps shielded",
                TaskifyLiveTimerNotification.formatNotificationSubtitle("Q4 Deck", true, 2, "focus")
        );
        assertEquals(
                "1 app shielded",
                TaskifyLiveTimerNotification.formatNotificationSubtitle("", true, 1, "focus")
        );
        assertEquals(
                "Recharge before next block",
                TaskifyLiveTimerNotification.formatNotificationSubtitle("Q4 Deck", false, 0, "shortBreak")
        );
    }

    @Test
    public void timerCompletionAlertDeduplicatesRapidTriggers() {
        assertTrue(TaskifyLiveTimerNotification.shouldEmitCompletionAlert(0L, 10_000L));
        assertFalse(TaskifyLiveTimerNotification.shouldEmitCompletionAlert(10_000L, 12_500L));
        assertTrue(TaskifyLiveTimerNotification.shouldEmitCompletionAlert(10_000L, 14_500L));
        assertTrue(TaskifyLiveTimerNotification.shouldEmitCompletionAlert(20_000L, 15_000L));
    }
}
