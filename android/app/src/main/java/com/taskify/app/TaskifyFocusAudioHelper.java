package com.taskify.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;

/**
 * Coordinates exclusive AUDIOFOCUS_GAIN while any Focus Shield surface
 * (WindowManager overlay or TaskifyLockShieldActivity) is actively covering
 * a blocked app, pausing background Reels/video/music audio immediately and
 * abandoning audio focus as soon as the shield dismisses.
 */
public final class TaskifyFocusAudioHelper {

    private static boolean overlayShieldVisible = false;
    private static boolean activityShieldVisible = false;
    private static boolean audioFocusHeld = false;
    private static AudioFocusRequest activeFocusRequest = null;

    private static final AudioManager.OnAudioFocusChangeListener FOCUS_CHANGE_LISTENER =
            new AudioManager.OnAudioFocusChangeListener() {
                @Override
                public void onAudioFocusChange(int focusChange) {
                    if (focusChange == AudioManager.AUDIOFOCUS_LOSS
                            || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
                        audioFocusHeld = false;
                    }
                }
            };

    private TaskifyFocusAudioHelper() {}

    public static synchronized void setOverlayShieldVisible(Context context, boolean visible) {
        overlayShieldVisible = visible;
        reconcileAudioFocus(context);
    }

    public static synchronized void setActivityShieldVisible(Context context, boolean visible) {
        activityShieldVisible = visible;
        reconcileAudioFocus(context);
    }

    public static synchronized void releaseAll(Context context) {
        overlayShieldVisible = false;
        activityShieldVisible = false;
        abandonFocus(context);
    }

    public static synchronized boolean isAnyShieldVisible() {
        return overlayShieldVisible || activityShieldVisible;
    }

    private static void reconcileAudioFocus(Context context) {
        if (context == null) return;
        if (overlayShieldVisible || activityShieldVisible) {
            if (!audioFocusHeld) {
                acquireFocus(context.getApplicationContext());
            }
        } else {
            abandonFocus(context.getApplicationContext());
        }
    }

    @SuppressWarnings("deprecation")
    private static void acquireFocus(Context appContext) {
        try {
            AudioManager am = (AudioManager) appContext.getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;

            int result;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build();
                AudioFocusRequest request = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                        .setAudioAttributes(attrs)
                        .setAcceptsDelayedFocusGain(false)
                        .setWillPauseWhenDucked(true)
                        .setOnAudioFocusChangeListener(FOCUS_CHANGE_LISTENER)
                        .build();
                activeFocusRequest = request;
                result = am.requestAudioFocus(request);
            } else {
                result = am.requestAudioFocus(
                        FOCUS_CHANGE_LISTENER,
                        AudioManager.STREAM_MUSIC,
                        AudioManager.AUDIOFOCUS_GAIN
                );
            }
            audioFocusHeld = (result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
        } catch (Throwable ignored) {
            audioFocusHeld = false;
        }
    }

    @SuppressWarnings("deprecation")
    private static void abandonFocus(Context appContext) {
        try {
            if (appContext != null) {
                AudioManager am = (AudioManager) appContext.getSystemService(Context.AUDIO_SERVICE);
                if (am != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && activeFocusRequest != null) {
                        am.abandonAudioFocusRequest(activeFocusRequest);
                    } else if (audioFocusHeld) {
                        am.abandonAudioFocus(FOCUS_CHANGE_LISTENER);
                    }
                }
            }
        } catch (Throwable ignored) {
        } finally {
            activeFocusRequest = null;
            audioFocusHeld = false;
        }
    }
}
