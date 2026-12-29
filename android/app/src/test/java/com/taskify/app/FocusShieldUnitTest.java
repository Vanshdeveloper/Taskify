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

    @Test
    public void paymentParserExtractsUpiBankAndCardTransactionsAndRejectsNoise() {
        long t0 = 1_700_000_000_000L;

        // 1. Google Pay debit with rupee symbol
        TaskifyPaymentParser.ParsedPayment gpay = TaskifyPaymentParser.parseTransaction(
                "com.google.android.apps.nbu.paisa.user",
                "Paid Swiggy",
                "You paid \u20B9450.00 to Swiggy via UPI",
                t0
        );
        assertNotNull(gpay);
        assertEquals(450.0d, gpay.amount, 0.001d);
        assertEquals("expense", gpay.type);
        assertEquals("Swiggy", gpay.description);
        assertEquals("transfer", gpay.paymentMethod);
        assertEquals("Spent \u20B9450 \u00B7 Swiggy", TaskifyPaymentParser.formatConfirmTitle(gpay, "\u20B9"));

        // 2. Bank SMS credit alert with commas and decimals
        TaskifyPaymentParser.ParsedPayment smsCredit = TaskifyPaymentParser.parseTransaction(
                "com.google.android.apps.messaging",
                "HDFCBK",
                "Rs. 1,250.50 credited to your A/c XX4321 from Rahul on 25-12-26 Ref 123456",
                t0
        );
        assertNotNull(smsCredit);
        assertEquals(1250.50d, smsCredit.amount, 0.001d);
        assertEquals("income", smsCredit.type);
        assertEquals("Rahul", smsCredit.description);
        assertEquals("transfer", smsCredit.paymentMethod);

        // 3. Credit card spend detection
        TaskifyPaymentParser.ParsedPayment cardDebit = TaskifyPaymentParser.parseTransaction(
                "com.samsung.android.messaging",
                "ICICIB",
                "INR 899 spent on ICICI credit card XX9876 at Amazon on 25-12-26",
                t0
        );
        assertNotNull(cardDebit);
        assertEquals(899.0d, cardDebit.amount, 0.001d);
        assertEquals("expense", cardDebit.type);
        assertEquals("card", cardDebit.paymentMethod);
        assertEquals("Amazon", cardDebit.description);

        // 4. Reject OTPs, failed alerts, payment requests, promos, and non-allowlisted apps
        assertNull(TaskifyPaymentParser.parseTransaction(
                "com.google.android.apps.messaging",
                "HDFCBK",
                "OTP for txn of Rs. 450 is 482910. Do not share.",
                t0
        ));
        assertNull(TaskifyPaymentParser.parseTransaction(
                "com.phonepe.app",
                "Payment request",
                "Rahul requested \u20B9500 via collect request",
                t0
        ));
        assertNull(TaskifyPaymentParser.parseTransaction(
                "net.one97.paytm",
                "Transaction failed",
                "Payment of \u20B9250 to Zomato failed due to insufficient funds",
                t0
        ));
        assertNull(TaskifyPaymentParser.parseTransaction(
                "net.one97.paytm",
                "Cashback offer",
                "Get flat \u20B9100 cashback offer on your next recharge",
                t0
        ));
        assertNull(TaskifyPaymentParser.parseTransaction(
                "com.random.game",
                "You paid",
                "You paid \u20B9500 to Shop",
                t0
        ));

        // 5. Real UPI/bank payments with promo trailers & Vivo/OEM SMS packages MUST still be detected
        TaskifyPaymentParser.ParsedPayment gpayScratch = TaskifyPaymentParser.parseTransaction(
                "com.google.android.apps.nbu.paisa.user",
                "Paid Chai Point",
                "You paid \u20B9120 to Chai Point. You won a scratch card! Earn \u20B910 cashback.",
                t0
        );
        assertNotNull(gpayScratch);
        assertEquals(120.0d, gpayScratch.amount, 0.001d);
        assertEquals("expense", gpayScratch.type);
        assertEquals("Chai Point", gpayScratch.description);

        TaskifyPaymentParser.ParsedPayment vivoSms = TaskifyPaymentParser.parseTransaction(
                "com.vivo.message",
                "AX-HDFCBK",
                "Your A/c XX4321 debited by 750.00 on 27-12-26 at Swiggy. Reward points added.",
                t0
        );
        assertNotNull(vivoSms);
        assertEquals(750.0d, vivoSms.amount, 0.001d);
        assertEquals("expense", vivoSms.type);
        assertEquals("Swiggy", vivoSms.description);
        assertTrue(TaskifyPaymentParser.isAllowlistedPackage("com.vivo.message"));
        assertTrue(TaskifyPaymentParser.isAllowlistedPackage("com.example.hdfcbank.mobile"));
        assertFalse(TaskifyPaymentParser.isAllowlistedPackage("com.taskify.app"));
    }

    @Test
    public void paymentDeduplicationBlocksTwoMinuteDuplicatesAndUndoRemovesUnsyncedAction() throws Exception {
        long t0 = 1_700_000_000_000L;
        String recent = "[]";
        assertFalse(TaskifyPaymentParser.isDuplicateTransaction(recent, 450.0d, "expense", t0));

        recent = TaskifyPaymentParser.appendRecentFingerprint(recent, 450.0d, "expense", t0);
        // Same amount + direction within 2 minutes -> duplicate
        assertTrue(TaskifyPaymentParser.isDuplicateTransaction(recent, 450.0d, "expense", t0 + 90_000L));
        // Different direction or amount -> not duplicate
        assertFalse(TaskifyPaymentParser.isDuplicateTransaction(recent, 450.0d, "income", t0 + 10_000L));
        assertFalse(TaskifyPaymentParser.isDuplicateTransaction(recent, 451.0d, "expense", t0 + 10_000L));
        // Past 2 minutes -> not duplicate
        assertFalse(TaskifyPaymentParser.isDuplicateTransaction(recent, 450.0d, "expense", t0 + 125_000L));

        // Undo before JS drains pending_actions removes add-payment cleanly
        String queue = TaskifyPaymentParser.appendPendingAction(
                "[]",
                TaskifyPaymentParser.buildAddPaymentAction("tx-pay-1", 450.0d, "expense", "Swiggy", "transfer", t0)
        );
        String afterUndo = TaskifyPaymentParser.removePendingOrQueueUndo(queue, "tx-pay-1", t0 + 5000L);
        assertEquals("[]", afterUndo);

        // Undo after JS already drained queues remove-tx
        String drainedUndo = TaskifyPaymentParser.removePendingOrQueueUndo("[]", "tx-pay-2", t0 + 5000L);
        assertTrue(drainedUndo.contains("\"remove-tx\"") && drainedUndo.contains("\"tx-pay-2\""));
    }
}
