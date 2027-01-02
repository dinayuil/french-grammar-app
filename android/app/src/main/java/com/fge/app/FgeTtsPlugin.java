package com.fge.app;

import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

@CapacitorPlugin(name = "FgeTts")
public class FgeTtsPlugin extends Plugin {

    private final Object lock = new Object();
    private final AtomicInteger utteranceCounter = new AtomicInteger(0);
    private final ConcurrentHashMap<String, PluginCall> pendingCalls = new ConcurrentHashMap<>();

    private TextToSpeech tts;
    private boolean initializing = false;
    private boolean ready = false;
    private boolean frAvailable = false;

    private interface ReadyCallback {
        void onReady(boolean available);
    }

    private final java.util.ArrayList<ReadyCallback> readyWaiters = new java.util.ArrayList<>();

    private void ensureInitialized(ReadyCallback callback) {
        synchronized (lock) {
            if (ready) {
                callback.onReady(frAvailable);
                return;
            }
            readyWaiters.add(callback);
            if (initializing) {
                return;
            }
            initializing = true;
        }

        if (getContext() == null) {
            finishInit(false);
            return;
        }

        try {
            tts = new TextToSpeech(getContext().getApplicationContext(), status -> {
                if (status != TextToSpeech.SUCCESS) {
                    finishInit(false);
                    return;
                }
                boolean available = configureFrenchVoice();
                attachProgressListener();
                finishInit(available);
            });
        } catch (RuntimeException error) {
            finishInit(false);
        }
    }

    private boolean configureFrenchVoice() {
        TextToSpeech engine = tts;
        if (engine == null) return false;
        int res = engine.isLanguageAvailable(Locale.FRANCE);
        if (res >= TextToSpeech.LANG_AVAILABLE) {
            engine.setLanguage(Locale.FRANCE);
            return true;
        }
        int frRes = engine.isLanguageAvailable(Locale.FRENCH);
        if (frRes >= TextToSpeech.LANG_AVAILABLE) {
            engine.setLanguage(Locale.FRENCH);
            return true;
        }
        return false;
    }

    private void attachProgressListener() {
        TextToSpeech engine = tts;
        if (engine == null) return;
        engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override
            public void onStart(String utteranceId) {
                // No-op.
            }

            @Override
            public void onDone(String utteranceId) {
                resolveUtterance(utteranceId, "ok");
            }

            @Override
            @Deprecated
            public void onError(String utteranceId) {
                resolveUtterance(utteranceId, "error");
            }

            @Override
            public void onError(String utteranceId, int errorCode) {
                resolveUtterance(utteranceId, "error");
            }

            @Override
            public void onStop(String utteranceId, boolean interrupted) {
                resolveUtterance(utteranceId, "cancelled");
            }
        });
    }

    private void resolveUtterance(String utteranceId, String status) {
        if (utteranceId == null) return;
        PluginCall call = pendingCalls.remove(utteranceId);
        if (call == null) return;
        JSObject result = new JSObject();
        result.put("status", status);
        call.resolve(result);
    }

    private void cancelPendingCalls() {
        for (String key : pendingCalls.keySet()) {
            resolveUtterance(key, "cancelled");
        }
    }

    private void finishInit(boolean available) {
        java.util.ArrayList<ReadyCallback> waiters;
        synchronized (lock) {
            ready = true;
            initializing = false;
            frAvailable = available;
            waiters = new java.util.ArrayList<>(readyWaiters);
            readyWaiters.clear();
        }
        for (ReadyCallback waiter : waiters) {
            waiter.onReady(available);
        }
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        ensureInitialized(available -> {
            JSObject result = new JSObject();
            result.put("available", available);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void speak(PluginCall call) {
        final String text = call.getString("text", "").trim();
        final float rate = call.getFloat("rate", 1.0f);
        if (text.isEmpty()) {
            JSObject result = new JSObject();
            result.put("status", "error");
            call.resolve(result);
            return;
        }

        ensureInitialized(available -> {
            TextToSpeech engine = tts;
            if (!available || engine == null) {
                JSObject result = new JSObject();
                result.put("status", "unavailable");
                call.resolve(result);
                return;
            }
            cancelPendingCalls();
            float clampedRate = Math.max(0.5f, Math.min(2.0f, rate));
            engine.setSpeechRate(clampedRate);

            String utteranceId = "fge-tts-" + utteranceCounter.incrementAndGet();
            pendingCalls.put(utteranceId, call);
            Bundle params = new Bundle();
            int rc = engine.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
            if (rc != TextToSpeech.SUCCESS) {
                resolveUtterance(utteranceId, "error");
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        TextToSpeech engine = tts;
        if (engine != null) {
            try {
                engine.stop();
            } catch (RuntimeException ignored) {
                // Best effort stop.
            }
        }
        cancelPendingCalls();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        cancelPendingCalls();
        synchronized (lock) {
            if (tts != null) {
                try {
                    tts.stop();
                    tts.shutdown();
                } catch (RuntimeException ignored) {
                    // Ignore teardown exceptions.
                }
                tts = null;
            }
            ready = false;
            initializing = false;
            frAvailable = false;
        }
        super.handleOnDestroy();
    }
}
