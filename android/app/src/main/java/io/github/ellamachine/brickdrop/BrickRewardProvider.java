package io.github.ellamachine.brickdrop;

import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;

/** Provider contract. No Google SDK imports in common or disabled sources. */
interface BrickRewardProvider {
    void getStatus(PluginCall call);
    void openPrivacySettings(PluginCall call);
    default void chooseAudience(PluginCall call) { getStatus(call); }
    default void prepareOptionalReward(PluginCall call) { getStatus(call); }
    void requestLife(PluginCall call);
    void cancelAttempt(PluginCall call);
    default void onResume() {}
    default void onPause() {}
    default void onDestroy() {}

    static JSObject status(boolean setupAvailable, boolean enabled, boolean adult, boolean consentReady) {
        JSObject value = new JSObject();
        value.put("testOnly", true);
        value.put("setupAvailable", setupAvailable);
        value.put("enabled", enabled);
        value.put("audienceApproved", adult);
        value.put("consentReady", consentReady);
        return value;
    }

    static void resolveAttempt(PluginCall call, String attemptId, String status, boolean earned) {
        JSObject result = new JSObject();
        result.put("attemptId", attemptId);
        result.put("status", status);
        result.put("earned", earned);
        call.resolve(result);
    }
}
