package io.github.ellamachine.brickdrop;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BrickRewardAdsPlugin.class);
        registerPlugin(BrickFeedbackPlugin.class);
        super.onCreate(savedInstanceState);
        configureSystemBars();
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            private boolean pending;
            private int serial;
            @Override public void handleOnBackPressed() {
                if (pending) return;
                if (getBridge() == null || getBridge().getWebView() == null) {
                    moveTaskToBack(true); return;
                }
                pending = true;
                final int token = ++serial;
                getBridge().getWebView().postDelayed(() -> {
                    if (pending && token == serial) { pending = false; if (!isFinishing() && !isDestroyed()) moveTaskToBack(true); }
                }, 700);
                // Fixed local navigation hook; no user input is interpolated into JS.
                getBridge().getWebView().evaluateJavascript(
                    "(function(){return typeof window.BrickNavigationBack==='function' && window.BrickNavigationBack()===true;})()",
                    handled -> {
                        if (!pending || token != serial) return;
                        pending = false;
                        if (!"true".equals(handled) && !isFinishing() && !isDestroyed()) moveTaskToBack(true);
                    });
            }
        });
    }

    /**
     * Native dark bands keep the actual Android status/navigation controls readable
     * regardless of the device's light/dark theme or the current game artwork.
     * API 35+ enforces edge-to-edge; the decor padding handles all system/cutout insets.
     * Capacitor's competing inset handler is disabled in capacitor.config.json.
     */
    private void configureSystemBars() {
        final Window window = getWindow();
        // Use the Activity 1.8+ API present in the project's resolved dependencies.
        EdgeToEdge.enable(this,
            SystemBarStyle.dark(SystemBarPolicy.BACKGROUND_ARGB),
            SystemBarStyle.dark(SystemBarPolicy.BACKGROUND_ARGB));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            // We draw opaque contrast protection ourselves; avoid Android tinting the
            // three-button navigation band on top of our dark background.
            window.setNavigationBarContrastEnforced(false);
            window.setStatusBarContrastEnforced(false);
        }
        final View decor = window.getDecorView();
        decor.setBackgroundColor(SystemBarPolicy.BACKGROUND_ARGB);
        ViewCompat.setOnApplyWindowInsetsListener(decor, (view, insets) -> {
            final int barTypes = WindowInsetsCompat.Type.systemBars()
                | WindowInsetsCompat.Type.displayCutout();
            final Insets bars = insets.getInsets(barTypes);
            final Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            final boolean keyboardResizes = insets.isVisible(WindowInsetsCompat.Type.ime())
                && (window.getAttributes().softInputMode & WindowManager.LayoutParams.SOFT_INPUT_MASK_ADJUST)
                != WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING;
            final int[] padding = SystemBarPolicy.safePadding(
                bars.left, bars.top, bars.right, bars.bottom, ime.bottom, keyboardResizes);
            view.setPadding(padding[0], padding[1], padding[2], padding[3]);

            // Only zero the already-handled layout insets to avoid double-padding the
            // WebView (including viewport-fit=cover on newer Chromium). Do not consume
            // the entire inset object or touch/gesture/system-navigation input.
            return new WindowInsetsCompat.Builder(insets)
                .setInsets(barTypes, Insets.NONE)
                .build();
        });
        refreshSystemBarAppearance();
        ViewCompat.requestApplyInsets(decor);
    }

    private void refreshSystemBarAppearance() {
        final Window window = getWindow();
        final View decor = window.getDecorView();
        decor.setBackgroundColor(SystemBarPolicy.BACKGROUND_ARGB);
        final WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
        controller.setAppearanceLightStatusBars(SystemBarPolicy.USE_DARK_GLYPHS);
        controller.setAppearanceLightNavigationBars(SystemBarPolicy.USE_DARK_GLYPHS);
        // Never immersive: keep Android's real buttons and gesture handle visible.
        controller.show(WindowInsetsCompat.Type.systemBars());
    }

    @Override
    public void onResume() {
        super.onResume();
        refreshSystemBarAppearance();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) refreshSystemBarAppearance();
    }
}
