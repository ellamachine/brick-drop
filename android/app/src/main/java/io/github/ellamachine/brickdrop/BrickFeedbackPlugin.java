package io.github.ellamachine.brickdrop;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.MediaDataSource;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.View;
import androidx.lifecycle.Lifecycle;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/** Fixed, bundled original English game prompts. No installed TTS, remote service, or file/URL input. */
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
    private JSONObject clips;
    private MediaPlayer player;
    private PluginCall pending;
    private boolean resumed, destroyed;

    @Override public void load() {
        super.load();
        // The bridge can load after the Activity's resume callback.
        resumed = getActivity() != null &&
            getActivity().getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED);
    }
    private void onMain(Runnable r) {
        if (Looper.myLooper() == Looper.getMainLooper()) r.run(); else main.post(r);
    }
    private boolean active() {
        return resumed && !destroyed && getActivity() != null && !getActivity().isFinishing() && !getActivity().isDestroyed();
    }
    private static JSObject result(String state, boolean ok) {
        JSObject o = new JSObject();
        o.put("state", state); o.put("ok", ok); return o;
    }
    private void resolvePending(String state, boolean ok) {
        PluginCall call = pending; pending = null;
        if (call != null) call.resolve(result(state, ok));
    }
    private void stopVoice(String state) {
        MediaPlayer old = player; player = null;
        if (old != null) { try { old.release(); } catch (RuntimeException ignored) { } }
        resolvePending(state, false);
    }
    private boolean prepareBank() {
        if (clips != null) return true;
        if (!active()) return false;
        try (InputStream input = getContext().getAssets().open("public/assets/voice-bank.json");
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] chunk = new byte[8192]; int n;
            while ((n = input.read(chunk)) != -1) {
                if (out.size() + n > 1048576) return false;
                out.write(chunk, 0, n);
            }
            JSONObject bank = new JSONObject(new String(out.toByteArray(), StandardCharsets.UTF_8));
            JSONObject candidate = bank.getJSONObject("clips");
            if (bank.getInt("version") != 1 || !"mp3".equals(bank.getString("codec")) ||
                candidate.length() != PHRASES.size()) return false;
            for (String phrase : PHRASES) {
                String encoded = candidate.optString(phrase, "");
                if (encoded.length() < 1000 || encoded.length() > 80000) return false;
            }
            clips = candidate;
            return true;
        } catch (Exception failure) { return false; }
    }
    private static final class ClipData extends MediaDataSource {
        private final byte[] data;
        ClipData(byte[] data) { this.data = data; }
        @Override public int readAt(long position, byte[] buffer, int offset, int size) {
            if (position < 0 || position >= data.length) return -1;
            if (size == 0) return 0;
            int count = Math.min(size, data.length - (int)position);
            System.arraycopy(data, (int)position, buffer, offset, count);
            return count;
        }
        @Override public long getSize() { return data.length; }
        @Override public void close() { }
    }

    private void play(PluginCall call) {
        if (!active()) { call.resolve(result("cancelled", false)); return; }
        String phrase = call.getString("phrase");
        Double volume = call.getDouble("volume");
        if (!PHRASES.contains(phrase) || volume == null || !Double.isFinite(volume) ||
                volume <= 0 || volume > 1) {
            call.resolve(result("invalid-phrase-or-volume", false)); return;
        }
        stopVoice("superseded");
        if (!prepareBank()) { call.resolve(result("bundled-voice-unavailable", false)); return; }
        try {
            byte[] bytes = Base64.decode(clips.getString(phrase), Base64.DEFAULT);
            if (bytes.length < 1000 || bytes.length > 60000) {
                call.resolve(result("bundled-voice-unavailable", false)); return;
            }
            MediaPlayer candidate = new MediaPlayer();
            player = candidate; pending = call;
            candidate.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_GAME)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            candidate.setDataSource(new ClipData(bytes));
            candidate.setOnPreparedListener(mp -> {
                if (player != mp) return;
                if (!active()) { stopVoice("cancelled"); return; }
                try {
                    mp.setVolume(volume.floatValue(), volume.floatValue());
                    mp.start();
                    resolvePending("playing-bundled-voice", true);
                } catch (RuntimeException failure) { stopVoice("bundled-voice-error"); }
            });
            candidate.setOnCompletionListener(mp -> {
                if (player == mp) stopVoice("completed");
            });
            candidate.setOnErrorListener((mp, what, extra) -> {
                if (player == mp) stopVoice("bundled-voice-error");
                return true;
            });
            candidate.prepareAsync();
            main.postDelayed(() -> {
                if (player == candidate && pending == call) stopVoice("bundled-voice-timeout");
            }, 3500);
        } catch (Exception error) {
            if (pending == call) stopVoice("bundled-voice-error");
            else call.resolve(result("bundled-voice-error", false));
        }
    }
    @PluginMethod public void prepareVoice(PluginCall call) {
        onMain(() -> { boolean ready = prepareBank(); call.resolve(result(ready ? "bundled-ready" : "bundled-voice-unavailable", ready)); });
    }
    @PluginMethod public void speak(PluginCall call) { onMain(() -> play(call)); }
    @PluginMethod public void cancelVoice(PluginCall call) {
        onMain(() -> { stopVoice("cancelled"); call.resolve(result("cancelled", true)); });
    }
    @PluginMethod public void getStatus(PluginCall call) {
        onMain(() -> {
            boolean ready = clips != null;
            JSObject status = result(ready ? "bundled-ready" : "not-prepared", ready);
            Boolean hardware = vibratorPresent();
            if (hardware != null) status.put("hapticsAvailable", hardware);
            call.resolve(status);
        });
    }
    private Boolean vibratorPresent() {
        try {
            Vibrator motor;
            if (Build.VERSION.SDK_INT >= 31) {
                VibratorManager mgr = (VibratorManager)getContext().getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                motor = mgr == null ? null : mgr.getDefaultVibrator();
            } else {
                motor = (Vibrator)getContext().getSystemService(Context.VIBRATOR_SERVICE);
            }
            return motor != null && motor.hasVibrator();
        } catch (RuntimeException error) { return null; } // Unknown: preserve system feedback behavior.
    }
    @PluginMethod public void haptic(PluginCall call) {
        onMain(() -> {
            if (!active()) { call.resolve(result("unavailable", false)); return; }
            if (Boolean.FALSE.equals(vibratorPresent())) { call.resolve(result("no-vibration-hardware", false)); return; }
            String kind = call.getString("kind");
            int feedback;
            if ("strong".equals(kind)) feedback = Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.LONG_PRESS;
            else if ("reject".equals(kind)) feedback = Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.REJECT : HapticFeedbackConstants.LONG_PRESS;
            else if ("tap".equals(kind)) feedback = HapticFeedbackConstants.KEYBOARD_TAP;
            else { call.resolve(result("invalid-kind", false)); return; }
            View view = getActivity().getWindow().getDecorView();
            // Respect system settings; no bypass or VIBRATE permission.
            boolean delivered = view.performHapticFeedback(feedback);
            call.resolve(result(delivered ? "system-accepted" : "system-disabled-or-unavailable", delivered));
        });
    }
    @Override protected void handleOnResume() { onMain(() -> resumed = true); }
    @Override protected void handleOnPause() { onMain(() -> { resumed = false; stopVoice("cancelled"); }); }
    @Override protected void handleOnDestroy() { onMain(() -> { destroyed = true; resumed = false; stopVoice("cancelled"); clips = null; }); }
}
