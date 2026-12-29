package io.github.ellamachine.brickdrop;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BrickRewardAdsPlugin.class);
        registerPlugin(BrickFeedbackPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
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
}
