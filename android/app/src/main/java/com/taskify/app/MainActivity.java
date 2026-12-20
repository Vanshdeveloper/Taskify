package com.taskify.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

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
    }
}
