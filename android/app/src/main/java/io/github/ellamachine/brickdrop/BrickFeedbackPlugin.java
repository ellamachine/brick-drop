package io.github.ellamachine.brickdrop;

import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import android.view.HapticFeedbackConstants;
import android.view.View;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/** Only fixed, local gameplay phrases; Android's own installed offline English voice.
 * Never sends a phrase to a network-required or not-installed TTS voice. */
@CapacitorPlugin(name = "BrickFeedback")
public final class BrickFeedbackPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private static final Set<String> PHRASES = new HashSet<>(Arrays.asList(
        "Nice", "Good", "Well done", "Sweet", "Great", "Lovely", "Excellent", "Fantastic",
        "Brilliant", "Awesome", "Superb", "Wonderful", "Amazing", "Incredible", "Outstanding",
        "Unstoppable", "Legendary", "Phenomenal", "Level clear", "Next level", "Onwards", "Well played",
        "Game over", "So close", "Try again", "Keep at it", "Extra life", "Back in",
        "One more chance", "Saved", "Time's up", "Time over", "Clock ran out", "Campaign complete",
        "You did it", "All done", "Champion"));
    private TextToSpeech tts;
    private boolean ready, initializing, resumed, destroyed;
    private String voiceState = "not-prepared";
    private PluginCall pending;
    private int generation;

    private void onMain(Runnable r) {
        if (Looper.myLooper() == Looper.getMainLooper()) r.run(); else main.post(r);
    }
    private static JSObject result(String state, boolean ok) {
        JSObject o = new JSObject();
        o.put("state", state); o.put("ok", ok); return o;
    }
    private void finishPending(String state) {
        if (pending != null) { pending.resolve(result(state, false)); pending = null; }
    }
    private void stopVoice() {
        finishPending("cancelled");
        if (tts != null) try { tts.stop(); } catch (RuntimeException ignored) { }
    }
    private void resetVoice(String state) {
        stopVoice(); ++generation; ready = false; initializing = false; voiceState = state;
        if (tts != null) { try { tts.shutdown(); } catch (RuntimeException ignored) { } tts = null; }
    }
    private void prepare() {
        if (!resumed || destroyed || ready || initializing) return;
        initializing = true; voiceState = "preparing";
        final int thisGeneration = ++generation;
        try {
            tts = new TextToSpeech(getActivity().getApplicationContext(), code ->
                main.post(() -> completeInit(thisGeneration, code)));
            main.postDelayed(() -> {
                if (initializing && generation == thisGeneration) resetVoice("offline-voice-unavailable");
            }, 6000);
        } catch (RuntimeException error) { resetVoice("offline-voice-unavailable"); }
    }
    private void completeInit(int token, int code) {
        if (generation != token || !initializing || destroyed) return;
        initializing = false;
        if (code != TextToSpeech.SUCCESS || tts == null) { resetVoice("offline-voice-unavailable"); return; }
        try {
            Voice selected = null;
            Set<Voice> voices = tts.getVoices();
            if (voices != null) for (Voice voice : voices) {
                if (voice == null || voice.getLocale() == null ||
                    !"en".equalsIgnoreCase(voice.getLocale().getLanguage()) ||
                    voice.isNetworkConnectionRequired() ||
                    (voice.getFeatures() != null &&
                     voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))) continue;
                if (selected == null || voice.getQuality() > selected.getQuality()) selected = voice;
            }
            if (selected == null || tts.setVoice(selected) != TextToSpeech.SUCCESS) {
                resetVoice("offline-voice-unavailable"); return;
            }
            tts.setSpeechRate(.94f);
            tts.setPitch(1.0f);
            ready = true; voiceState = "offline-ready";
            PluginCall call = pending; pending = null;
            if (call != null) play(call);
        } catch (RuntimeException error) { resetVoice("offline-voice-unavailable"); }
    }
    private void play(PluginCall call) {
        if (!resumed || destroyed || !ready || tts == null) { call.resolve(result(voiceState, false)); return; }
        String phrase = call.getString("phrase");
        Double volume = call.getDouble("volume");
        if (!PHRASES.contains(phrase) || volume == null || !Double.isFinite(volume) || volume <= 0 || volume > 1) {
            call.resolve(result("invalid-phrase-or-volume", false)); return;
        }
        try {
            Voice current = tts.getVoice();
            if (current == null || current.isNetworkConnectionRequired() ||
                  (current.getFeatures() != null && current.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))) {
                resetVoice("offline-voice-unavailable"); call.resolve(result(voiceState, false)); return;
            }
            Bundle params = new Bundle();
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume.floatValue());
            int spoken = tts.speak(phrase, TextToSpeech.QUEUE_FLUSH, params, "brick-prompt-" + System.nanoTime());
            call.resolve(result(spoken == TextToSpeech.SUCCESS ? "queued-offline-voice" : "offline-voice-error", spoken == TextToSpeech.SUCCESS));
        } catch (RuntimeException error) { call.resolve(result("offline-voice-error", false)); }
    }
    @PluginMethod public void prepareVoice(PluginCall call) {
        onMain(() -> { prepare(); call.resolve(result(voiceState, ready)); });
    }
    @PluginMethod public void speak(PluginCall call) {
        onMain(() -> {
            if (!resumed || destroyed || !PHRASES.contains(call.getString("phrase"))) {
                call.resolve(result("unavailable", false)); return;
            }
            if (ready) { play(call); return; }
            finishPending("superseded"); pending = call;
            prepare();
            if (!initializing && !ready) finishPending(voiceState);
        });
    }
    @PluginMethod public void cancelVoice(PluginCall call) {
        onMain(() -> { stopVoice(); call.resolve(result("cancelled", true)); });
    }
    @PluginMethod public void getStatus(PluginCall call) {
        onMain(() -> call.resolve(result(voiceState, ready)));
    }
    @PluginMethod public void haptic(PluginCall call) {
        onMain(() -> {
            if (!resumed || destroyed || getActivity() == null) { call.resolve(result("unavailable", false)); return; }
            String kind = call.getString("kind");
            int feedback;
            if ("strong".equals(kind)) feedback = Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.LONG_PRESS;
            else if ("reject".equals(kind)) feedback = Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.REJECT : HapticFeedbackConstants.LONG_PRESS;
            else if ("tap".equals(kind)) feedback = HapticFeedbackConstants.KEYBOARD_TAP;
            else { call.resolve(result("invalid-kind", false)); return; }
            View view = getActivity().getWindow().getDecorView();
            // No FLAG_IGNORE_GLOBAL_SETTING, VIBRATE permission or forced vibration.
            boolean delivered = view.performHapticFeedback(feedback);
            call.resolve(result(delivered ? "system-accepted" : "system-disabled-or-unavailable", delivered));
        });
    }
    @Override protected void handleOnResume() { onMain(() -> resumed = true); }
    @Override protected void handleOnPause() { onMain(() -> { resumed = false; stopVoice(); }); }
    @Override protected void handleOnDestroy() { onMain(() -> { destroyed = true; resumed = false; resetVoice("unavailable"); }); }
}
