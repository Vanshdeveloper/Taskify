package com.taskify.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/**
 * Event-driven Android NotificationListenerService for Automatic Payment Logging.
 *
 * Battery safety contract:
 * - Exits immediately on line 1 when payment_listener_enabled == false.
 * - Checks allowlisted payment/SMS package Set before reading extras.
 * - Zero polling loops, zero WakeLocks, zero foreground service.
 */
public class TaskifyPaymentListenerService extends NotificationListenerService {

    static final Object QUEUE_LOCK = new Object();

    public static final String CONFIRM_CHANNEL_ID = "taskify_payment_confirm";
    public static final String AUTO_CHANNEL_ID = "taskify_payment_auto";
    private static final int NOTIF_ID_BASE = 45000;
    private static final int NOTIF_ID_RANGE = 400;

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        try {
            SharedPreferences prefs = getApplicationContext()
                    .getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putBoolean(TaskifyPaymentParser.KEY_SERVICE_CONNECTED, true).apply();
        } catch (Throwable ignored) {}
    }

    @Override
    public void onListenerDisconnected() {
        super.onListenerDisconnected();
        try {
            SharedPreferences prefs = getApplicationContext()
                    .getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putBoolean(TaskifyPaymentParser.KEY_SERVICE_CONNECTED, false).apply();
        } catch (Throwable ignored) {}
    }

    public static void tryRequestRebind(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return;
        try {
            NotificationListenerService.requestRebind(
                    new ComponentName(context.getApplicationContext(), TaskifyPaymentListenerService.class)
            );
        } catch (Throwable ignored) {}
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (sbn == null) return;
            Context appCtx = getApplicationContext();
            SharedPreferences prefs = appCtx.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);

            // Fast zero-battery exit when feature is toggled OFF (default)
            if (!prefs.getBoolean(TaskifyPaymentParser.KEY_ENABLED, false)) {
                return;
            }

            String pkg = sbn.getPackageName();
            if (pkg == null || pkg.equals(appCtx.getPackageName())) return;
            if (!TaskifyPaymentParser.isAllowlistedPackage(pkg)) return;

            Notification notif = sbn.getNotification();
            if (notif == null) return;
            if ((notif.flags & (Notification.FLAG_ONGOING_EVENT | Notification.FLAG_GROUP_SUMMARY)) != 0) {
                return;
            }

            Bundle extras = notif.extras;
            if (extras == null) return;

            long nowWall = System.currentTimeMillis();
            prefs.edit()
                    .putBoolean(TaskifyPaymentParser.KEY_SERVICE_CONNECTED, true)
                    .putString(TaskifyPaymentParser.KEY_LAST_EVENT_PKG, pkg)
                    .putLong(TaskifyPaymentParser.KEY_LAST_EVENT_TS, nowWall)
                    .apply();

            CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
            CharSequence textCs = extras.getCharSequence(Notification.EXTRA_TEXT);
            CharSequence bigTextCs = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
            CharSequence subTextCs = extras.getCharSequence(Notification.EXTRA_SUB_TEXT);
            CharSequence[] textLines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);

            String title = titleCs != null ? titleCs.toString() : "";
            String shortText = textCs != null ? textCs.toString() : "";
            String bigText = bigTextCs != null ? bigTextCs.toString() : "";
            String subText = subTextCs != null ? subTextCs.toString() : "";
            String primaryBody = bigText.length() > shortText.length() ? bigText : shortText;
            if (!subText.isEmpty() && !primaryBody.contains(subText)) {
                primaryBody = primaryBody + " " + subText;
            }

            List<String> candidates = new ArrayList<>();
            candidates.add(primaryBody);
            if (textLines != null) {
                for (int i = textLines.length - 1; i >= 0; i--) {
                    CharSequence line = textLines[i];
                    if (line != null && line.length() > 0) {
                        candidates.add(line.toString());
                    }
                }
            }

            TaskifyPaymentParser.ParsedPayment parsed = null;
            for (String candidate : candidates) {
                parsed = TaskifyPaymentParser.parseTransaction(pkg, title, candidate, nowWall);
                if (parsed != null) break;
            }
            if (parsed == null) return;

            String txId;
            boolean autoLog;
            String currency;
            synchronized (QUEUE_LOCK) {
                String recentJson = prefs.getString(TaskifyPaymentParser.KEY_RECENT_FINGERPRINTS, "[]");
                if (TaskifyPaymentParser.isDuplicateTransaction(recentJson, parsed.amount, parsed.type, nowWall)) {
                    return;
                }
                String updatedRecent = TaskifyPaymentParser.appendRecentFingerprint(
                        recentJson, parsed.amount, parsed.type, nowWall
                );
                autoLog = prefs.getBoolean(TaskifyPaymentParser.KEY_AUTO_LOG, false);
                currency = prefs.getString("currency", "\u20B9");
                txId = "tx-pay-" + nowWall + "-" + Math.abs((pkg + parsed.description + parsed.amount).hashCode() % 10000);
                String summary = TaskifyPaymentParser.formatConfirmTitle(parsed, currency);

                SharedPreferences.Editor editor = prefs.edit()
                        .putString(TaskifyPaymentParser.KEY_RECENT_FINGERPRINTS, updatedRecent)
                        .putString(TaskifyPaymentParser.KEY_LAST_DETECTED_SUMMARY, summary)
                        .putLong(TaskifyPaymentParser.KEY_LAST_DETECTED_TS, nowWall);

                if (autoLog) {
                    String existingActions = prefs.getString(TaskifyPaymentParser.KEY_PENDING_ACTIONS, "[]");
                    JSONObject actionObj = TaskifyPaymentParser.buildAddPaymentAction(
                            txId,
                            parsed.amount,
                            parsed.type,
                            parsed.description,
                            parsed.paymentMethod,
                            nowWall
                    );
                    editor.putString(
                            TaskifyPaymentParser.KEY_PENDING_ACTIONS,
                            TaskifyPaymentParser.appendPendingAction(existingActions, actionObj)
                    );
                }
                editor.apply();
            }

            if (autoLog) {
                postAutoLoggedNotification(appCtx, txId, parsed, currency);
            } else {
                postConfirmNotification(appCtx, txId, parsed, currency);
            }
        } catch (Throwable ignored) {}
    }

    public static boolean postTestNotification(Context context) {
        if (context == null) return false;
        Context appCtx = context.getApplicationContext();
        SharedPreferences prefs = appCtx.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        String currency = prefs.getString("currency", "\u20B9");
        long nowWall = System.currentTimeMillis();
        TaskifyPaymentParser.ParsedPayment sample = TaskifyPaymentParser.parseTransaction(
                "com.google.android.apps.nbu.paisa.user",
                "Test payment",
                "You paid " + currency + "120 to Test Coffee via UPI",
                nowWall
        );
        if (sample == null) return false;
        String txId = "tx-pay-test-" + nowWall;
        return postConfirmNotification(appCtx, txId, sample, currency);
    }

    private static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (nm.getNotificationChannel(CONFIRM_CHANNEL_ID) == null) {
                NotificationChannel confirm = new NotificationChannel(
                        CONFIRM_CHANNEL_ID,
                        "Payment Confirmations",
                        NotificationManager.IMPORTANCE_HIGH
                );
                confirm.setDescription("1-tap confirmation before adding detected payments to Finance.");
                confirm.setShowBadge(false);
                nm.createNotificationChannel(confirm);
            }
            if (nm.getNotificationChannel(AUTO_CHANNEL_ID) == null) {
                NotificationChannel auto = new NotificationChannel(
                        AUTO_CHANNEL_ID,
                        "Auto-Logged Payments",
                        NotificationManager.IMPORTANCE_LOW
                );
                auto.setDescription("Silent receipt with Undo when a payment is logged automatically.");
                auto.setShowBadge(false);
                auto.setSound(null, null);
                auto.enableVibration(false);
                nm.createNotificationChannel(auto);
            }
        } catch (Throwable ignored) {}
    }

    private static boolean postConfirmNotification(
            Context context,
            String txId,
            TaskifyPaymentParser.ParsedPayment parsed,
            String currency
    ) {
        ensureChannels(context);
        int notifId = NOTIF_ID_BASE + Math.abs(txId.hashCode() % NOTIF_ID_RANGE);
        int pFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        Intent addIntent = new Intent(context, TaskifyPaymentActionReceiver.class);
        addIntent.setAction(TaskifyPaymentActionReceiver.ACTION_ADD_PAYMENT);
        addIntent.putExtra(TaskifyPaymentActionReceiver.EXTRA_NOTIF_ID, notifId);
        addIntent.putExtra(TaskifyPaymentActionReceiver.EXTRA_TX_ID, txId);
        addIntent.putExtra(TaskifyPaymentActionReceiver.EXTRA_AMOUNT, parsed.amount);
        addIntent.putExtra(TaskifyPaymentActionReceiver.EXTRA_TYPE, parsed.type);
        addIntent.putExtra(TaskifyPaymentActionReceiver.EXTRA_NOTE, parsed.description);
        addIntent.putExtra(TaskifyPaymentActionReceiver.EXTRA_PAYMENT_METHOD, parsed.paymentMethod);
        addIntent.putExtra(TaskifyPaymentActionReceiver.EXTRA_TIMESTAMP, parsed.timestamp);
        PendingIntent addPending = PendingIntent.getBroadcast(context, notifId * 2, addIntent, pFlags);

        Intent ignoreIntent = new Intent(context, TaskifyPaymentActionReceiver.class);
        ignoreIntent.setAction(TaskifyPaymentActionReceiver.ACTION_IGNORE_PAYMENT);
        ignoreIntent.putExtra(TaskifyPaymentActionReceiver.EXTRA_NOTIF_ID, notifId);
        PendingIntent ignorePending = PendingIntent.getBroadcast(context, notifId * 2 + 1, ignoreIntent, pFlags);

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.putExtra("quick_action", "finance");
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentPending = PendingIntent.getActivity(context, notifId, openIntent, pFlags);

        String title = TaskifyPaymentParser.formatConfirmTitle(parsed, currency);
        String body = "income".equals(parsed.type)
                ? "Add this income to Finance?"
                : "Add this expense to Finance?";

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CONFIRM_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_taskify)
                .setColor(0xFFF26A36)
                .setContentTitle(title)
                .setContentText(body)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setAutoCancel(true)
                .setContentIntent(contentPending)
                .addAction(0, "Add to Finance", addPending)
                .addAction(0, "Ignore", ignorePending);

        return notifySafely(context, notifId, builder.build());
    }

    private static boolean postAutoLoggedNotification(
            Context context,
            String txId,
            TaskifyPaymentParser.ParsedPayment parsed,
            String currency
    ) {
        ensureChannels(context);
        int notifId = NOTIF_ID_BASE + Math.abs(txId.hashCode() % NOTIF_ID_RANGE);
        int pFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        Intent undoIntent = new Intent(context, TaskifyPaymentActionReceiver.class);
        undoIntent.setAction(TaskifyPaymentActionReceiver.ACTION_UNDO_PAYMENT);
        undoIntent.putExtra(TaskifyPaymentActionReceiver.EXTRA_NOTIF_ID, notifId);
        undoIntent.putExtra(TaskifyPaymentActionReceiver.EXTRA_TX_ID, txId);
        PendingIntent undoPending = PendingIntent.getBroadcast(context, notifId * 2, undoIntent, pFlags);

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.putExtra("quick_action", "finance");
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentPending = PendingIntent.getActivity(context, notifId, openIntent, pFlags);

        String title = TaskifyPaymentParser.formatConfirmTitle(parsed, currency);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, AUTO_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_taskify)
                .setColor(0xFFF26A36)
                .setContentTitle(title)
                .setContentText("Added to Finance")
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setSilent(true)
                .setAutoCancel(true)
                .setContentIntent(contentPending)
                .addAction(0, "Undo", undoPending);

        return notifySafely(context, notifId, builder.build());
    }

    private static boolean notifySafely(Context context, int notifId, Notification notification) {
        try {
            NotificationManagerCompat nm = NotificationManagerCompat.from(context);
            if (nm.areNotificationsEnabled()) {
                nm.notify(notifId, notification);
                return true;
            }
        } catch (SecurityException ignored) {
        } catch (Throwable ignored) {}
        return false;
    }
}
