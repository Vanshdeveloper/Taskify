package com.taskify.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.core.app.NotificationManagerCompat;
import org.json.JSONObject;

/**
 * Handles 1-Tap Confirm ("Add to Finance" / "Ignore") and "Undo" actions from
 * automatic payment notifications. Queues directly into Taskify's existing
 * SharedPreferences pending_actions queue for offline IndexedDB hydration.
 */
public class TaskifyPaymentActionReceiver extends BroadcastReceiver {

    public static final String ACTION_ADD_PAYMENT = "com.taskify.app.ACTION_ADD_PAYMENT";
    public static final String ACTION_IGNORE_PAYMENT = "com.taskify.app.ACTION_IGNORE_PAYMENT";
    public static final String ACTION_UNDO_PAYMENT = "com.taskify.app.ACTION_UNDO_PAYMENT";

    public static final String EXTRA_NOTIF_ID = "extra_notif_id";
    public static final String EXTRA_TX_ID = "extra_tx_id";
    public static final String EXTRA_AMOUNT = "extra_amount";
    public static final String EXTRA_TYPE = "extra_type";
    public static final String EXTRA_NOTE = "extra_note";
    public static final String EXTRA_PAYMENT_METHOD = "extra_payment_method";
    public static final String EXTRA_TIMESTAMP = "extra_timestamp";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, -1);
        if (notifId != -1) {
            try {
                NotificationManagerCompat.from(context.getApplicationContext()).cancel(notifId);
            } catch (Throwable ignored) {}
        }

        if (ACTION_IGNORE_PAYMENT.equals(action)) {
            return;
        }

        SharedPreferences prefs = context.getApplicationContext()
                .getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        String txId = intent.getStringExtra(EXTRA_TX_ID);
        if (txId == null || txId.trim().isEmpty()) return;

        synchronized (TaskifyPaymentListenerService.QUEUE_LOCK) {
            String existing = prefs.getString(TaskifyPaymentParser.KEY_PENDING_ACTIONS, "[]");
            if (ACTION_ADD_PAYMENT.equals(action)) {
                double amount = intent.getDoubleExtra(EXTRA_AMOUNT, 0d);
                if (amount <= 0d) return;
                String type = intent.getStringExtra(EXTRA_TYPE);
                String note = intent.getStringExtra(EXTRA_NOTE);
                String method = intent.getStringExtra(EXTRA_PAYMENT_METHOD);
                long ts = intent.getLongExtra(EXTRA_TIMESTAMP, System.currentTimeMillis());
                try {
                    JSONObject obj = TaskifyPaymentParser.buildAddPaymentAction(
                            txId, amount, type, note, method, ts
                    );
                    String updated = TaskifyPaymentParser.appendPendingAction(existing, obj);
                    prefs.edit().putString(TaskifyPaymentParser.KEY_PENDING_ACTIONS, updated).apply();
                } catch (Throwable ignored) {}
            } else if (ACTION_UNDO_PAYMENT.equals(action)) {
                String updated = TaskifyPaymentParser.removePendingOrQueueUndo(
                        existing, txId, System.currentTimeMillis()
                );
                prefs.edit().putString(TaskifyPaymentParser.KEY_PENDING_ACTIONS, updated).apply();
            }
        }
    }
}
