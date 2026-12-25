package com.taskify.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TaskifyNativeWidgetPlugin.class);
        super.onCreate(savedInstanceState);
        // Enable Chrome remote inspection and wireless debugging
        WebView.setWebContentsDebuggingEnabled(true);
        // Allow local LAN ws:// connections from https://localhost for Device Sync
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }
        handleIntent(getIntent());
    }

    @Override
    public void onResume() {
        super.onResume();
        TaskifyFocusShieldManager.reconcileBlockerService(this);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    private void handleIntent(Intent intent) {
        if (intent == null) return;
        SharedPreferences prefs = getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);

        if ("android.service.quicksettings.action.QS_TILE_PREFERENCES".equals(intent.getAction())) {
            prefs.edit().putString("last_quick_action", "focus_shield").apply();
            return;
        }

        if (intent.hasExtra("quick_action")) {
            String action = intent.getStringExtra("quick_action");
            if (action != null && !action.isEmpty()) {
                prefs.edit().putString("last_quick_action", action).apply();
            }
        }

        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            handleSharedSendIntent(prefs, intent);
        }
    }

    private void handleSharedSendIntent(SharedPreferences prefs, Intent intent) {
        try {
            String mimeType = intent.getType() != null ? intent.getType() : "text/plain";
            String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            CharSequence rawText = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            String text = rawText != null ? rawText.toString().trim() : "";

            String title = (subject != null && !subject.trim().isEmpty()) ? subject.trim() : "";
            if (mimeType.startsWith("image/") && title.isEmpty()) {
                title = "Shared screenshot";
            }
            if (mimeType.startsWith("image/") && text.isEmpty()) {
                Uri streamUri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (streamUri != null && streamUri.getLastPathSegment() != null) {
                    text = streamUri.getLastPathSegment();
                } else {
                    text = "Image shared to Taskify";
                }
            }
            if (title.isEmpty() && text.isEmpty()) return;

            String actionsJson = prefs.getString("pending_actions", "[]");
            JSONArray arr = new JSONArray(actionsJson);
            JSONObject obj = new JSONObject();
            obj.put("action", "shared-content");
            obj.put("title", title.length() > 140 ? title.substring(0, 140) : title);
            obj.put("text", text.length() > 2000 ? text.substring(0, 2000) : text);
            obj.put("mimeType", mimeType);
            obj.put("timestamp", System.currentTimeMillis());
            arr.put(obj);
            while (arr.length() > 40) {
                arr.remove(0);
            }
            prefs.edit()
                    .putString("pending_actions", arr.toString())
                    .putString("last_quick_action", "share_capture")
                    .apply();
        } catch (Throwable ignored) {}
    }
}
